begin;
create table public.account_items (
 id uuid primary key,
 author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 sender text not null default lower(public.auth_user_email()),
 kind text not null check(kind in ('chat','file','note')),
 title text not null default '',
 body text not null default '',
 audience text[] not null default '{}',
 editable boolean not null default false,
 folder text not null default '',
 starred boolean not null default false,
 trashed boolean not null default false,
 bytes integer not null default 0 check(bytes between 0 and 5242880),
 payload text check(length(payload)<=7000000),
 series uuid,
 revision uuid not null,
 updated_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
create index account_owners on public.account_items(author_id,kind);
create index account_shares on public.account_items using gin(audience);
alter table public.account_items enable row level security;
revoke all on public.account_items from anon, authenticated;
grant select,insert,delete,update(title,body,folder,starred,trashed,audience,editable,updated_at,revision) on public.account_items to authenticated;
create policy account_read on public.account_items for select to authenticated
using (author_id=auth.uid() or (not trashed and lower(public.auth_user_email())=any(audience)));
create policy account_add on public.account_items for insert to authenticated
with check (author_id=auth.uid() and sender=lower(public.auth_user_email()));
create policy account_edit on public.account_items for update to authenticated
using (author_id=auth.uid()) with check (author_id=auth.uid());
create policy account_remove on public.account_items for delete to authenticated
using (author_id=auth.uid());
-- Invited editors may change note content only. Ownership and sharing stay with the author.
create function public.edit_account_note(note_id uuid, expected uuid, new_title text, new_body text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.account_items set title=new_title,body=new_body,revision=gen_random_uuid(),updated_at=now()
  where id=note_id and kind='note' and revision=expected and editable and not trashed
    and lower(public.auth_user_email())=any(audience);
  return found;
end;
$$;
revoke all on function public.edit_account_note(uuid,uuid,text,text) from public;
grant execute on function public.edit_account_note(uuid,uuid,text,text) to authenticated;
commit;
