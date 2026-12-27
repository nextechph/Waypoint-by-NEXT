-- Opt-in email preferences and a server-owned delivery queue.
create table public.email_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  enabled boolean not null default false,
  notify_on_assign boolean not null default true,
  notify_on_due boolean not null default true,
  notify_on_status_change boolean not null default true,
  notify_on_mention boolean not null default true
);
alter table public.email_notification_preferences enable row level security;
revoke all on public.email_notification_preferences from public, anon, authenticated;
grant select, insert, update on public.email_notification_preferences to authenticated;
create policy own_email_preferences on public.email_notification_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.email_notification_jobs (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('assignment', 'status', 'mention', 'due_soon', 'overdue', 'test')),
  card_id text references public.cards(id) on delete cascade,
  due_at timestamptz,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  lease uuid,
  attempts integer not null default 0,
  sent_at timestamptz,
  unique (recipient_id, event_key)
);
alter table public.email_notification_jobs enable row level security;
revoke all on public.email_notification_jobs from public, anon, authenticated;
grant select, update on public.email_notification_jobs to service_role;
create index email_notification_pending on public.email_notification_jobs (available_at, created_at)
  where sent_at is null and attempts < 5;
create index email_notification_due_cards on public.cards (due_date)
  where not completed and due_date is not null;

create function public.enqueue_card_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  task public.cards;
  event_kind text;
  event_key text;
  heading text;
  assignment_member text;
  comment_text text;
begin
  case tg_table_name
    when 'card_assignees' then
      select * into task from public.cards where id = new.card_id;
      event_kind := 'assignment';
      event_key := 'assignment:' || new.id;
      heading := 'Task assigned';
      assignment_member := new.member_id;
    when 'cards' then
      if new.completed is not distinct from old.completed then return new; end if;
      task := new;
      event_kind := 'status';
      event_key := 'status:' || gen_random_uuid()::text;
      heading := case when new.completed then 'Task completed' else 'Task reopened' end;
    when 'comments' then
      if strpos(new.text, '@') = 0 then return new; end if;
      select * into task from public.cards where id = new.card_id;
      event_kind := 'mention';
      event_key := 'mention:' || new.id;
      heading := 'You were mentioned';
      comment_text := lower(new.text);
  end case;

  insert into public.email_notification_jobs (event_key, recipient_id, kind, card_id, subject, body)
  select distinct event_key, u.id, event_kind, task.id, left(heading || ' · ' || task.title, 200),
         left(heading || ' on "' || task.title || '" in "' || b.name || '".', 1000)
  from public.boards b
  join public.board_members m on m.board_id = b.id
  join auth.users u on lower(u.email) = lower(trim(m.email)) and u.email_confirmed_at is not null
  join public.email_notification_preferences p on p.user_id = u.id and p.enabled
  where b.id = task.board_id
    and (event_kind = 'assignment' or u.id is distinct from auth.uid())
    and case event_kind
      when 'assignment' then p.notify_on_assign and (m.id = assignment_member or lower(trim(m.email)) = lower(trim(assignment_member)))
      when 'status' then p.notify_on_status_change and exists (
        select 1 from public.card_assignees a where a.card_id = task.id
          and (a.member_id = m.id or lower(trim(a.member_id)) = lower(trim(m.email)))
      )
      when 'mention' then p.notify_on_mention and (
        strpos(comment_text, '@' || lower(trim(m.email))) > 0
        or (trim(m.name) <> '' and strpos(comment_text, '@' || lower(trim(m.name))) > 0)
      )
      else false end
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.enqueue_card_email() from public, anon, authenticated;
create trigger queue_assignment_email after insert on public.card_assignees
  for each row execute function public.enqueue_card_email();
create trigger queue_status_email after update of completed on public.cards
  for each row execute function public.enqueue_card_email();
create trigger queue_mention_email after insert on public.comments
  for each row execute function public.enqueue_card_email();

create function public.queue_waypoint_test_email() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid := auth.uid();
begin
  if recipient is null or not exists (
    select 1 from auth.users where id = recipient and email is not null and email_confirmed_at is not null
  ) then raise exception 'A verified account email is required'; end if;

  perform pg_advisory_xact_lock(hashtextextended('waypoint-email-test:' || recipient::text, 0));
  if exists (
    select 1 from public.email_notification_jobs
    where recipient_id = recipient and kind = 'test' and created_at > now() - interval '10 minutes'
  ) then return false; end if;

  insert into public.email_notification_jobs (event_key, recipient_id, kind, subject, body)
  values ('test:' || gen_random_uuid()::text, recipient, 'test', 'Waypoint email test',
          'Your Waypoint notification queue delivered this test email.');
  return true;
end;
$$;
revoke all on function public.queue_waypoint_test_email() from public, anon, authenticated;
grant execute on function public.queue_waypoint_test_email() to authenticated;

create function public.claim_waypoint_emails()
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

  return query
  with eligible as (
    select j.id, u.email
    from public.email_notification_jobs j
    join auth.users u on u.id = j.recipient_id and u.email_confirmed_at is not null and u.email is not null
    left join public.email_notification_preferences p on p.user_id = j.recipient_id
    left join public.cards c on c.id = j.card_id
    where j.sent_at is null and j.attempts < 5 and j.available_at <= now()
      and j.created_at > now() - interval '2 days'
      and (j.kind = 'test' or (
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
