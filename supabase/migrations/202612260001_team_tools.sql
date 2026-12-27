begin;
alter table public.project_items
  add column recipient text,
  add column sender text,
  add column series uuid,
  add constraint recipient_chat_only check (recipient is null or kind='chat'),
  add constraint series_file_only check (series is null or kind='file');
alter table public.project_items alter column sender set default lower(public.auth_user_email());
-- Existing records are public within their project. Never infer a DM from a channel name.
create policy private_conversations on public.project_items as restrictive for all to authenticated
  using (recipient is null or author_id=auth.uid() or recipient=lower(public.auth_user_email()))
  with check (recipient is null or (author_id=auth.uid() and sender=lower(public.auth_user_email())
    and exists(select 1 from public.board_members m where m.board_id=project_items.board_id and lower(m.email)=recipient)));
create policy verified_sender on public.project_items as restrictive for insert to authenticated
  with check (sender=lower(public.auth_user_email()));

create table public.project_presence (
  board_id text references public.boards(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  email text not null default lower(public.auth_user_email()),
  seen_at timestamptz not null default now(),
  primary key (board_id,user_id)
);
alter table public.project_presence enable row level security;
revoke all on public.project_presence from anon,authenticated;
grant select,insert,update on public.project_presence to authenticated;
create policy members_read_presence on public.project_presence for select to authenticated
  using (public.is_board_collaborator(board_id));
create policy own_presence on public.project_presence for insert to authenticated
  with check (user_id=auth.uid() and email=lower(public.auth_user_email()) and public.is_board_collaborator(board_id));
create policy refresh_presence on public.project_presence for update to authenticated
  using (user_id=auth.uid() and public.is_board_collaborator(board_id))
  with check (user_id=auth.uid() and email=lower(public.auth_user_email()) and public.is_board_collaborator(board_id));
-- Invoker permissions keep the same membership and DM restrictions as the feed.
create function public.search_project_items(term text)
returns table (id uuid,board_id text,kind text,author_id uuid,author text,title text,
  body text,folder text,bytes integer,recipient text,sender text,series uuid,revision uuid,updated_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select p.id,p.board_id,p.kind,p.author_id,p.author,p.title,p.body,p.folder,p.bytes,
    p.recipient,p.sender,p.series,p.revision,p.updated_at
  from public.project_items p
  where length(trim(term))>0 and strpos(lower(concat_ws(' ',p.title,p.body,p.folder,p.author)),lower(term))>0
  order by p.updated_at desc limit 40
$$;
revoke all on function public.search_project_items(text) from public;
grant execute on function public.search_project_items(text) to authenticated;
commit;
