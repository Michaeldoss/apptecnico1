-- Stale directory clients can still select their old columns, but receive no travel policy.
create or replace view public.tecnicos_reputacao with(security_invoker=true) as
  select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count,
    c.cobertura_modo,c.cobertura_estados,c.cobertura_raio_km,
    null::text as deslocamento_modo,null::integer as deslocamento_gratis_km
  from public.tecnicos_public t
  left join instalei_private.directory_scores() s on s.subject=t.id
  left join public.cobertura_tecnicos c on c.tecnico_id=t.id;

-- Preserve legacy settings in storage. Only geographic fields participate in profile reads and writes.
alter table public.cobertura_tecnicos alter column deslocamento_modo set default 'orcamento',
  drop constraint cobertura_tecnicos_check3;
revoke all on public.cobertura_tecnicos from public,anon,authenticated;
grant select(tecnico_id,cobertura_modo,cobertura_estados,cobertura_raio_km)
  on public.cobertura_tecnicos to anon,authenticated;
grant insert(tecnico_id,cobertura_modo,cobertura_estados,cobertura_raio_km),
      update(tecnico_id,cobertura_modo,cobertura_estados,cobertura_raio_km)
  on public.cobertura_tecnicos to authenticated;

drop trigger conferir_base on public.cobertura_tecnicos;
create trigger conferir_base before insert or update on public.cobertura_tecnicos for each row
  when (new.cobertura_modo='raio') execute function instalei_private.conferir_base_cobertura();
create or replace function instalei_private.manter_base_cobertura() returns trigger
language plpgsql set search_path='' as $$
begin
  if exists(select 1 from public.cobertura_tecnicos where tecnico_id=new.id and cobertura_modo='raio') then
    raise exception 'Altere o raio de atendimento antes de remover a base.';
  end if;
  return new;
end $$;

-- NULL preserves a historical quote whose zero amount did not express an explicit waiver.
alter table public.orcamentos add column deslocamento_gratuito boolean,
  add constraint deslocamento_coerente_no_orcamento check (
    deslocamento_gratuito is null or
    (valor_deslocamento is not null and
      ((deslocamento_gratuito and valor_deslocamento=0 and coalesce(pct_entrada_deslocamento,0)=0)
        or (not deslocamento_gratuito and valor_deslocamento>0)))
  );
create function instalei_private.exigir_deslocamento_orcado() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and old.status='enviado' then return new; end if;
  if new.deslocamento_gratuito is null then
    if new.valor_deslocamento>0 then new.deslocamento_gratuito:=false;
    else raise exception 'Escolha se deseja cobrar ou oferecer deslocamento gratuito neste orçamento.';
    end if;
  end if;
  return new;
end $$;
revoke all on function instalei_private.exigir_deslocamento_orcado() from public,anon,authenticated;
create trigger exigir_deslocamento_orcado before insert or update of status on public.orcamentos for each row
  when (new.ordem_servico_id is not null and new.status='enviado')
  execute function instalei_private.exigir_deslocamento_orcado();
