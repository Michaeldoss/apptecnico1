-- Opening and quoting keep their existing grants. All later status changes use a single transaction.
alter table public.ordens_servico
  add column versao_etapa integer not null default 0,
  add column aceite_final_em timestamptz;

create table public.etapas_ordem_servico (
  ordem_id uuid not null references public.ordens_servico(id) on delete cascade,
  versao integer not null,
  situacao text not null,
  autor_id uuid not null,
  autor_tipo text not null check (autor_tipo in ('cliente','tecnico')),
  relato text,
  registrado_em timestamptz not null default now(),
  primary key (ordem_id, versao)
);
alter table public.etapas_ordem_servico enable row level security;
revoke all on public.etapas_ordem_servico from public, anon, authenticated;
grant select on public.etapas_ordem_servico to authenticated;
create policy "Participants read order history" on public.etapas_ordem_servico
  for select to authenticated using (exists (
    select 1 from public.ordens_servico o where o.id=ordem_id
      and ((select auth.uid())=o.cliente_id or (select auth.uid())=o.tecnico_id)
  ));

revoke update(status,data_agendada) on public.ordens_servico from authenticated;
-- Keep the existing visit trigger, including for other privileged writers.
create or replace function public.validate_visit_change() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status is distinct from old.status then
    if not coalesce(case old.status
      when 'aberta' then new.status in ('agendada','em_deslocamento','em_diagnostico','em_andamento','cancelada')
      when 'agendada' then new.status in ('em_deslocamento','em_diagnostico','em_andamento','cancelada')
      when 'em_deslocamento' then new.status in ('em_diagnostico','cancelada')
      when 'em_diagnostico' then new.status in ('em_andamento','cancelada')
      when 'em_andamento' then new.status in ('aguardando_aceite','cancelada')
      when 'aguardando_aceite' then new.status in ('contestada','concluida')
      when 'contestada' then new.status='aguardando_aceite'
      else false end,false) then raise exception 'Esta etapa está indisponível para a situação atual.'; end if;
    if new.status in ('em_andamento','aguardando_aceite') and not exists(
      select 1 from public.orcamentos q where q.ordem_servico_id=old.id and q.tecnico_id=old.tecnico_id
        and q.cliente_id=old.cliente_id and q.status='aprovado' and q.data_aprovacao is not null
    ) then raise exception 'A manutenção exige um orçamento aprovado pelo cliente.'; end if;
    if new.status in ('concluida','contestada') and
      (auth.uid() is null or auth.uid() is distinct from old.cliente_id or old.tecnico_id=auth.uid()) then
      raise exception 'Somente o cliente pode decidir sobre a entrega.';
    end if;
    if new.status='concluida' then new.data_conclusao:=now(); new.aceite_final_em:=now(); end if;
  end if;
  if new.data_agendada is distinct from old.data_agendada and
     (new.status is distinct from 'agendada' or new.data_agendada is null or not isfinite(new.data_agendada)
      or new.data_agendada<=now()) then raise exception 'Escolha uma data e hora futuras para a visita.'; end if;
  return new;
end $$;
create unique index os_horario_visita_ativa on public.ordens_servico
  (tecnico_id,date_trunc('minute',data_agendada at time zone 'UTC'))
  where data_agendada is not null and status in ('agendada','em_deslocamento','em_diagnostico','em_andamento');


create function instalei_private.registrar_etapa_os(
  p_ordem uuid,p_versao integer,p_etapa text,p_relato text,p_visita timestamptz
) returns integer language plpgsql security definer set search_path='' as $$
declare
  o public.ordens_servico%rowtype;
  ator uuid := auth.uid();
  papel text;
  relato text := nullif(btrim(p_relato),'');
  visita timestamptz;
begin
  if ator is null then raise exception 'Entre para atualizar o chamado.'; end if;
  select * into o from public.ordens_servico where id=p_ordem and (cliente_id=ator or tecnico_id=ator) for update;
  if not found then raise exception 'Chamado indisponível para esta conta.'; end if;
  if p_versao is distinct from o.versao_etapa then
    raise exception using errcode='40001', message='O chamado foi atualizado. Confira a etapa atual antes de continuar.';
  end if;
  if p_etapa is null then raise exception 'Selecione uma etapa.'; end if;
  if p_etapa in ('concluida','contestada') then
    if o.cliente_id is distinct from ator or o.tecnico_id=ator or o.status is distinct from 'aguardando_aceite' then
      raise exception 'Somente o cliente pode decidir sobre uma entrega que aguarda aceite.';
    end if;
    papel := 'cliente';
  else
    if o.tecnico_id is distinct from ator or o.cliente_id=ator then
      raise exception 'Apenas o técnico responsável pode registrar esta etapa.';
    end if;
    papel := 'tecnico';
    if p_etapa=o.status and p_etapa<>'agendada' then raise exception 'O chamado já está nesta etapa.'; end if;
  end if;
  if p_etapa in ('contestada','aguardando_aceite') and coalesce(length(relato),0)<10 then
    raise exception 'Descreva o que aconteceu em pelo menos 10 caracteres.';
  end if;
  if length(relato)>2000 then raise exception 'Use até 2.000 caracteres no relato.'; end if;
  visita := o.data_agendada;
  if p_etapa='agendada' then
    if p_visita is null or not isfinite(p_visita) or p_visita<=now() then raise exception 'Escolha uma data e hora futuras.'; end if;
    visita := date_trunc('minute',p_visita);
    if o.status='agendada' and visita=o.data_agendada then return o.versao_etapa; end if;
  elsif p_visita is not null then raise exception 'A data da visita só pode ser alterada no agendamento.'; end if;
  update public.ordens_servico set status=p_etapa,data_agendada=visita,versao_etapa=o.versao_etapa+1
    where id=o.id;
  insert into public.etapas_ordem_servico(ordem_id,versao,situacao,autor_id,autor_tipo,relato)
    values(o.id,o.versao_etapa+1,p_etapa,ator,papel,relato);
  return o.versao_etapa+1;
end $$;
revoke all on function instalei_private.registrar_etapa_os(uuid,integer,text,text,timestamptz) from public,anon,authenticated;
grant usage on schema instalei_private to authenticated;
grant execute on function instalei_private.registrar_etapa_os(uuid,integer,text,text,timestamptz) to authenticated;

create function public.registrar_etapa_os(
  p_ordem uuid,p_versao integer,p_etapa text,p_relato text default null,p_visita timestamptz default null
) returns integer language sql security invoker set search_path='' as $$
  select instalei_private.registrar_etapa_os(p_ordem,p_versao,p_etapa,p_relato,p_visita)
$$;
revoke all on function public.registrar_etapa_os(uuid,integer,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.registrar_etapa_os(uuid,integer,text,text,timestamptz) to authenticated;

create or replace function public.get_technician_customers(tech_id uuid) returns setof uuid
language sql stable security invoker set search_path='' as $$
  select distinct o.cliente_id from public.ordens_servico o where o.tecnico_id=tech_id and tech_id=(select auth.uid())
    and o.status in ('aberta','agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_aceite','contestada','concluida')
$$;
create or replace function instalei_private.assigned_contacts() returns table(cliente_id uuid,nome text,telefone text)
language sql stable security definer set search_path='' as $$
  select c.id,c.nome,c.telefone from public.clientes c where exists (
    select 1 from public.ordens_servico o where o.tecnico_id=(select auth.uid()) and o.cliente_id=c.id
      and o.status in ('aberta','agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_aceite','contestada','concluida'))
$$;

-- A future settlement worker may record a release only from an already reconciled, retained payment.
-- This guard performs no bank transfer and does not enable the checkout or payout functions.
create function instalei_private.validar_repasse_os() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status is distinct from 'liberado' then return new; end if;
  if tg_op='UPDATE' then
    if old.status='liberado' and new is not distinct from old then return new; end if;
    if old.status='retido' and old.data_pagamento is not null
       and coalesce(old.mercadopago_payment_id,'') ~ '^[0-9]{1,24}$'
       and (new.servico_id,new.cliente_id,new.tecnico_id,new.valor_total,new.mercadopago_payment_id,new.data_pagamento)
         is not distinct from (old.servico_id,old.cliente_id,old.tecnico_id,old.valor_total,old.mercadopago_payment_id,old.data_pagamento)
       and exists(select 1 from public.ordens_servico o where o.id=new.servico_id and o.status='concluida'
         and o.aceite_final_em is not null and o.cliente_id=new.cliente_id and o.tecnico_id=new.tecnico_id
         and o.valor_total=new.valor_total) then return new; end if;
  end if;
  raise exception 'O repasse exige o aceite final e um pagamento retido e identificado para esta OS.';
end $$;
revoke all on function instalei_private.validar_repasse_os() from public,anon,authenticated;
create trigger validar_repasse_os before insert or update of status on public.transacoes
for each row execute function instalei_private.validar_repasse_os();
