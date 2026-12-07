-- A single public revision signals subscribers to reread the public directory.
create table public.mapa_tecnicos_revisao (
  id smallint primary key check (id = 1),
  revisao bigint not null default 0
);
alter table public.mapa_tecnicos_revisao enable row level security;
revoke all on public.mapa_tecnicos_revisao from public, anon, authenticated;
grant select on public.mapa_tecnicos_revisao to anon, authenticated;
create policy "Consultar revisão do mapa" on public.mapa_tecnicos_revisao
  for select to anon, authenticated using (true);
insert into public.mapa_tecnicos_revisao (id) values (1);

create function instalei_private.sinalizar_mapa_tecnicos()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.ativo is not true then return null; end if;
  elsif tg_op = 'DELETE' then
    if old.ativo is not true then return null; end if;
  elsif old.ativo is not true and new.ativo is not true then
    return null;
  end if;
  update public.mapa_tecnicos_revisao set revisao = revisao + 1 where id = 1;
  return null;
end;
$$;
revoke all on function instalei_private.sinalizar_mapa_tecnicos() from public, anon, authenticated;
create trigger tecnico_altera_mapa after insert or delete or update of
  ativo, nome, cidade, estado, latitude, longitude, especialidades, foto_perfil_url, verificado
  on public.tecnicos for each row execute function instalei_private.sinalizar_mapa_tecnicos();
alter publication supabase_realtime add table public.mapa_tecnicos_revisao;
