-- Brasa 0.4.2 · Reparo. Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema).
-- 1) Permissões explícitas: projetos novos do Supabase podem não liberar as tabelas por padrão.
grant usage on schema public to anon, authenticated;
grant select on public.items, public.profiles, public.chat_messages to anon, authenticated;
grant select on public.inventory to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant insert on public.chat_messages to authenticated;
grant execute on function public.equip(text, text) to authenticated;

-- 2) Função que o app chama sozinha quando a conta existe mas o perfil não.
create or replace function public.ensure_profile() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); u text;
begin
  if uid is null then raise exception 'não autenticado'; end if;
  if not exists (select 1 from public.profiles where id = uid) then
    select lower(coalesce(raw_user_meta_data->>'username', '')) into u from auth.users where id = uid;
    u := coalesce(u, '');
    if u !~ '^[a-z0-9_]{3,20}$' or u in ('admin','brasa','kick','staff','suporte') or exists (select 1 from public.profiles where username = u) then
      u := 'user_' || substr(replace(uid::text, '-', ''), 1, 10);
    end if;
    insert into public.profiles(id, username, display_name, eq_color, eq_font, eq_tag, eq_frame)
    values (uid, u, u, 'c_branco', 'f_padrao', 't_novato', 'fr_liso');
  end if;
  insert into public.inventory(user_id, item_id) select uid, id from public.items where starter and active on conflict do nothing;
end $$;
revoke all on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;

-- 3) Recria o gatilho de cadastro.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- 4) Conserta contas que já existem sem perfil.
do $$
declare r record; u text;
begin
  for r in select x.id, lower(coalesce(x.raw_user_meta_data->>'username', '')) as m from auth.users x where not exists (select 1 from public.profiles p where p.id = x.id) loop
    u := r.m;
    if u !~ '^[a-z0-9_]{3,20}$' or u in ('admin','brasa','kick','staff','suporte') or exists (select 1 from public.profiles where username = u) then
      u := 'user_' || substr(replace(r.id::text, '-', ''), 1, 10);
    end if;
    insert into public.profiles(id, username, display_name, eq_color, eq_font, eq_tag, eq_frame) values (r.id, u, u, 'c_branco', 'f_padrao', 't_novato', 'fr_liso');
  end loop;
  insert into public.inventory(user_id, item_id) select p.id, i.id from public.profiles p cross join public.items i where i.starter and i.active on conflict do nothing;
end $$;

-- Conferência (opcional): deve listar SELECT para anon e authenticated.
--   select grantee, privilege_type from information_schema.role_table_grants where table_name = 'profiles' and grantee in ('anon','authenticated');
