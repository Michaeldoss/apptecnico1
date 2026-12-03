-- Customers can forward their own open, unassigned order once, without gaining general UPDATE permission.
create function instalei_private.atribuir_tecnico_os(p_ordem uuid, p_tecnico uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  cliente uuid := auth.uid();
  ordem public.ordens_servico%rowtype;
  nome_tecnico text;
begin
  if cliente is null then raise exception 'Entre para encaminhar o chamado.'; end if;
  select * into ordem from public.ordens_servico where id=p_ordem and cliente_id=cliente for update;
  if not found then raise exception 'Chamado indisponível para esta conta.'; end if;
  if p_tecnico is null or p_tecnico=cliente then raise exception 'Escolha outro profissional.'; end if;
  if ordem.tecnico_id=p_tecnico then return; end if;
  if ordem.status is distinct from 'aberta' or ordem.tecnico_id is not null then
    raise exception 'Este chamado já não está disponível para escolher um técnico.';
  end if;
  select nome into nome_tecnico from public.tecnicos where id=p_tecnico and ativo is true for share;
  if not found then raise exception 'Esse técnico está indisponível. Escolha outro profissional.'; end if;
  update public.ordens_servico set tecnico_id=p_tecnico, versao_etapa=ordem.versao_etapa+1 where id=ordem.id;
  insert into public.etapas_ordem_servico(ordem_id,versao,situacao,autor_id,autor_tipo,relato)
    values(ordem.id,ordem.versao_etapa+1,'tecnico_atribuido',cliente,'cliente',nome_tecnico);
end $$;
revoke all on function instalei_private.atribuir_tecnico_os(uuid,uuid) from public,anon,authenticated;
grant execute on function instalei_private.atribuir_tecnico_os(uuid,uuid) to authenticated;

create function public.atribuir_tecnico_os(p_ordem uuid,p_tecnico uuid) returns void
language sql security invoker set search_path='' as $$
  select instalei_private.atribuir_tecnico_os(p_ordem,p_tecnico);
$$;
revoke all on function public.atribuir_tecnico_os(uuid,uuid) from public,anon,authenticated;
grant execute on function public.atribuir_tecnico_os(uuid,uuid) to authenticated;

create policy "Customer chooses a different professional" on public.ordens_servico as restrictive
for insert to authenticated with check (tecnico_id is distinct from cliente_id);

-- When the customer chooses on the initial form the assignment is already part of version zero.
create function instalei_private.registrar_tecnico_inicial_os() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.etapas_ordem_servico(ordem_id,versao,situacao,autor_id,autor_tipo,relato)
    select new.id,new.versao_etapa,'tecnico_atribuido',new.cliente_id,'cliente',t.nome
    from public.tecnicos t where t.id=new.tecnico_id;
  return new;
end $$;
revoke all on function instalei_private.registrar_tecnico_inicial_os() from public,anon,authenticated;
create trigger registrar_tecnico_inicial_os after insert on public.ordens_servico for each row
  when (new.tecnico_id is not null and new.cliente_id=auth.uid())
  execute function instalei_private.registrar_tecnico_inicial_os();
