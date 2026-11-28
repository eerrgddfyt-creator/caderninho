-- Brasa 0.5.0 · Chat da Kick (leitura). Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema).
-- Quem grava aqui é só o Worker (com a Secret key). O navegador só consegue LER.
create table if not exists public.kick_chat(
  id bigint generated always as identity primary key,
  msg_id text not null unique,
  room text not null check (room ~ '^[a-z0-9_-]{2,25}$'),
  sender text not null,
  color text,
  badges text,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists kick_chat_room_id on public.kick_chat(room, id desc);
create table if not exists public.kick_subs(
  room text primary key,
  broadcaster_id bigint not null,
  subscription_id text,
  last_active timestamptz not null default now()
);
alter table public.kick_chat enable row level security;
alter table public.kick_subs enable row level security;
drop policy if exists kick_chat_read on public.kick_chat;
create policy kick_chat_read on public.kick_chat for select using (true);
revoke all on public.kick_chat from anon, authenticated;
grant select on public.kick_chat to anon, authenticated;
revoke all on public.kick_subs from anon, authenticated;
grant all on public.kick_chat, public.kick_subs to service_role;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'kick_chat') then
    alter publication supabase_realtime add table public.kick_chat;
  end if;
end $$;
