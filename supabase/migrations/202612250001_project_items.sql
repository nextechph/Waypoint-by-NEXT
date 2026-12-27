-- Run after the Waypoint base schema. Existing project data is unchanged.
create table public.project_items (
  id uuid primary key,
  board_id text not null references public.boards(id) on delete cascade,
  kind text not null check (kind in ('chat','note','file')),
  author_id uuid not null default auth.uid(),
  author text not null,
  title text not null,
  body text not null default '',
  folder text not null default '',
  bytes integer not null default 0 check (bytes between 0 and 5242880),
  payload text check (length(payload) <= 7000000),
  revision uuid not null,
  updated_at timestamptz not null default now()
);
create index project_items_feed on public.project_items(board_id, kind, updated_at desc);
alter table public.project_items enable row level security;
revoke all on public.project_items from anon, authenticated;
grant select, insert, delete, update(title,body,folder,updated_at,revision) on public.project_items to authenticated;
create policy read_project_items on public.project_items for select to authenticated
  using (public.is_board_collaborator(board_id));
create policy create_project_items on public.project_items for insert to authenticated
  with check (author_id = auth.uid() and public.get_board_role(board_id) in ('owner','admin','member'));
create policy edit_project_items on public.project_items for update to authenticated
  using (kind <> 'chat' and public.get_board_role(board_id) in ('owner','admin','member'));
create policy delete_project_items on public.project_items for delete to authenticated
  using (public.get_board_role(board_id) in ('owner','admin')
    or (author_id = auth.uid() and public.get_board_role(board_id) = 'member'));
