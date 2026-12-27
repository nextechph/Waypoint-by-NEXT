-- Private reminders for the dated personal tasks shown in Today and Calendar.
alter table public.email_notification_preferences
  add column notify_on_planner boolean not null default false;

alter table public.email_notification_jobs
  add column planner_task_id uuid references public.account_items(id) on delete cascade,
  drop constraint email_notification_jobs_kind_check,
  add constraint email_notification_jobs_kind_check
    check (kind in ('assignment', 'status', 'mention', 'due_soon', 'overdue', 'test', 'planner_due'));

create index email_notification_planner_due on public.account_items (starts_at)
  where kind = 'task' and not done and not trashed and starts_at is not null;
create index email_notification_planner_job on public.email_notification_jobs (planner_task_id)
  where planner_task_id is not null;

create or replace function public.claim_waypoint_emails()
returns table (id uuid, lease uuid, email text, subject text, body text, attempts integer)
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.email_notification_jobs (event_key, recipient_id, kind, card_id, due_at, subject, body)
  select distinct timing.kind || ':' || c.id || ':' || extract(epoch from c.due_date)::text,
         u.id, timing.kind, c.id, c.due_date, left(timing.heading || ' · ' || c.title, 200),
         left('"' || c.title || '" on "' || b.name || '". Due ' ||
              to_char(c.due_date at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.', 1000)
  from public.cards c
  join public.boards b on b.id = c.board_id
  join public.board_members m on m.board_id = c.board_id
  join auth.users u on lower(u.email) = lower(trim(m.email)) and u.email_confirmed_at is not null
  join public.email_notification_preferences p on p.user_id = u.id and p.enabled and p.notify_on_due
  cross join lateral (
    select case when c.due_date <= now() then 'overdue' else 'due_soon' end as kind,
           case when c.due_date <= now() then 'Task overdue' else 'Task due soon' end as heading
  ) timing
  where not c.completed and c.due_date between now() - interval '1 day' and now() + interval '1 day'
    and (
      not exists (select 1 from public.card_assignees a where a.card_id = c.id)
      or exists (
        select 1 from public.card_assignees a where a.card_id = c.id
          and (a.member_id = m.id or lower(trim(a.member_id)) = lower(trim(m.email)))
      )
    )
  on conflict do nothing;

  insert into public.email_notification_jobs (event_key, recipient_id, kind, planner_task_id, due_at, subject, body)
  select 'planner_due:' || t.id || ':' || extract(epoch from t.starts_at)::text,
         t.author_id, 'planner_due', t.id, t.starts_at, left('Planner reminder · ' || t.title, 200),
         left('"' || t.title || '" in your Waypoint planner is due within 24 hours.', 1000)
  from public.account_items t
  join public.email_notification_preferences p on p.user_id = t.author_id and p.enabled and p.notify_on_planner
  join auth.users u on u.id = t.author_id and u.email_confirmed_at is not null and u.email is not null
  where t.kind = 'task' and not t.done and not t.trashed
    and t.starts_at > now() and t.starts_at <= now() + interval '24 hours'
  on conflict do nothing;

  return query
  with eligible as (
    select j.id, u.email
    from public.email_notification_jobs j
    join auth.users u on u.id = j.recipient_id and u.email_confirmed_at is not null and u.email is not null
    left join public.email_notification_preferences p on p.user_id = j.recipient_id
    left join public.cards c on c.id = j.card_id
    left join public.account_items t on t.id = j.planner_task_id
    where j.sent_at is null and j.attempts < 5 and j.available_at <= now()
      and j.created_at > now() - interval '2 days'
      and (j.kind = 'test' or (
        j.kind = 'planner_due' and p.enabled and p.notify_on_planner
        and t.author_id = j.recipient_id and t.kind = 'task' and not t.done and not t.trashed
        and t.starts_at = j.due_at and t.starts_at > now()
      ) or (
        p.enabled
        and exists (
          select 1 from public.board_members m
          where m.board_id = c.board_id and lower(trim(m.email)) = lower(u.email)
            and (
              j.kind in ('status', 'mention')
              or exists (
                select 1 from public.card_assignees a where a.card_id = c.id
                  and (a.member_id = m.id or lower(trim(a.member_id)) = lower(trim(m.email)))
              )
              or (j.kind in ('due_soon', 'overdue') and not exists (
                select 1 from public.card_assignees a where a.card_id = c.id
              ))
            )
        )
        and case j.kind
          when 'assignment' then p.notify_on_assign
          when 'status' then p.notify_on_status_change
          when 'mention' then p.notify_on_mention
          when 'due_soon' then p.notify_on_due and not c.completed and c.due_date = j.due_at and c.due_date > now()
          when 'overdue' then p.notify_on_due and not c.completed and c.due_date = j.due_at
          else false end
      ))
    order by j.available_at, j.created_at
    limit 5 for update of j skip locked
  )
  update public.email_notification_jobs j
  set attempts = j.attempts + 1, lease = gen_random_uuid(), available_at = now() + interval '5 minutes'
  from eligible e
  where j.id = e.id
  returning j.id, j.lease, e.email::text, j.subject, j.body, j.attempts;
end;
$$;
revoke all on function public.claim_waypoint_emails() from public, anon, authenticated;
grant execute on function public.claim_waypoint_emails() to service_role;
