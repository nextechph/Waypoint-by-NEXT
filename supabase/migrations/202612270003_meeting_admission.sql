begin;

create table public.meeting_rooms (
  id text primary key check (id ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  access text not null check (access in ('waiting_room','invited')),
  guests text[] not null default '{}',
  expires_at timestamptz not null,
  closed boolean not null default false
);

create table public.meeting_admissions (
  room_id text not null references public.meeting_rooms(id) on delete cascade,
  guest_id uuid not null references auth.users(id) on delete cascade,
  guest_name text not null,
  guest_email text not null,
  status text not null default 'pending' check (status in ('pending','admitted','declined')),
  requested_at timestamptz not null default now(),
  primary key (room_id,guest_id)
);

alter table public.meeting_rooms enable row level security;
alter table public.meeting_admissions enable row level security;
revoke all on public.meeting_rooms, public.meeting_admissions from anon, authenticated;
grant select, insert, update, delete on public.meeting_rooms, public.meeting_admissions to service_role;

commit;
