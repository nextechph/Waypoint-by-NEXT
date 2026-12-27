alter table public.boards
  add column background text not null default 'default'
  check (background in ('default','slate','ocean','forest','dusk','summit'));
