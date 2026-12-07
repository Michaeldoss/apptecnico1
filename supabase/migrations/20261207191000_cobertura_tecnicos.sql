create table public.cobertura_tecnicos (
  tecnico_id uuid primary key references public.tecnicos(id) on delete cascade,
  cobertura_modo text not null check (cobertura_modo in ('cidade','estados','brasil','raio')),
  cobertura_estados text[] not null default '{}' check (
    array_position(cobertura_estados,null) is null and cobertura_estados <@
    array['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']::text[]
    and cardinality(cobertura_estados) <= 27),
  cobertura_raio_km integer check (cobertura_raio_km between 1 and 6000),
  deslocamento_modo text not null check (deslocamento_modo in ('orcamento','gratis','raio')),
  deslocamento_gratis_km integer check (deslocamento_gratis_km between 1 and 6000),
  check ((cobertura_modo='estados') = (cardinality(cobertura_estados)>0)),
  check ((cobertura_modo='raio') = (cobertura_raio_km is not null)),
  check ((deslocamento_modo='raio') = (deslocamento_gratis_km is not null)),
  check (deslocamento_gratis_km <= cobertura_raio_km)
);
alter table public.cobertura_tecnicos enable row level security;
revoke all on public.cobertura_tecnicos from public,anon,authenticated;
grant select on public.cobertura_tecnicos to anon,authenticated;
grant insert,update on public.cobertura_tecnicos to authenticated;
create policy "Cobertura publicada" on public.cobertura_tecnicos for select to anon,authenticated
  using (tecnico_id in (select id from public.tecnicos_public));
create policy "Consultar minha cobertura" on public.cobertura_tecnicos for select to authenticated
  using (tecnico_id=(select auth.uid()));
create policy "Criar minha cobertura" on public.cobertura_tecnicos for insert to authenticated
  with check (tecnico_id=(select auth.uid()));
create policy "Editar minha cobertura" on public.cobertura_tecnicos for update to authenticated
  using (tecnico_id=(select auth.uid())) with check (tecnico_id=(select auth.uid()));

create function instalei_private.conferir_base_cobertura() returns trigger
language plpgsql set search_path='' as $$
begin
  perform 1 from public.tecnicos t where t.id=new.tecnico_id and
    t.latitude between -90 and 90 and t.longitude between -180 and 180
    and (t.latitude<>0 or t.longitude<>0) for share;
  if not found then raise exception 'Publique a base de atendimento antes de definir um raio.'; end if;
  return new;
end $$;
revoke all on function instalei_private.conferir_base_cobertura() from public,anon,authenticated;
create trigger conferir_base before insert or update on public.cobertura_tecnicos for each row
  when (new.cobertura_modo='raio' or new.deslocamento_modo='raio')
  execute function instalei_private.conferir_base_cobertura();
create function instalei_private.manter_base_cobertura() returns trigger
language plpgsql set search_path='' as $$
begin
  if exists(select 1 from public.cobertura_tecnicos where tecnico_id=new.id
    and (cobertura_modo='raio' or deslocamento_modo='raio')) then
    raise exception 'Altere as regras de raio antes de remover a base.';
  end if;
  return new;
end $$;
revoke all on function instalei_private.manter_base_cobertura() from public,anon,authenticated;
create trigger manter_base before update of latitude,longitude on public.tecnicos for each row
  when (new.latitude is null or new.longitude is null or new.latitude not between -90 and 90
    or new.longitude not between -180 and 180 or (new.latitude=0 and new.longitude=0))
  execute function instalei_private.manter_base_cobertura();

create function instalei_private.sinalizar_cobertura() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.mapa_tecnicos_revisao set revisao=revisao+1 where id=1;
  return null;
end $$;
revoke all on function instalei_private.sinalizar_cobertura() from public,anon,authenticated;
create trigger alteracao_cobertura after insert or update or delete on public.cobertura_tecnicos
  for each statement execute function instalei_private.sinalizar_cobertura();

create or replace view public.tecnicos_reputacao with(security_invoker=true) as
  select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count,
    c.cobertura_modo,c.cobertura_estados,c.cobertura_raio_km,c.deslocamento_modo,c.deslocamento_gratis_km
  from public.tecnicos_public t
  left join instalei_private.directory_scores() s on s.subject=t.id
  left join public.cobertura_tecnicos c on c.tecnico_id=t.id;
