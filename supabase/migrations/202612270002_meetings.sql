begin;
alter table public.account_items drop constraint account_items_kind_check;
alter table public.account_items add constraint account_items_kind_check check(kind in ('chat','file','note','meeting','task'));
alter table public.account_items add column starts_at timestamptz;
alter table public.account_items add constraint scheduled_meeting check(kind <> 'meeting' or starts_at is not null);
alter table public.account_items add column done boolean not null default false;
grant update(done,starts_at) on public.account_items to authenticated;
commit;
