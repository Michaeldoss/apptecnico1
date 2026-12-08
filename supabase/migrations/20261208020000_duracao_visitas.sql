-- Existing visits retain their start time. One hour is the editable initial duration.
alter table public.ordens_servico add column duracao_visita_minutos integer not null default 60
  check (duracao_visita_minutos > 0);

-- Serialize reservations for each professional, including the unassigned company calendar.
-- A real row update also detects stale REPEATABLE READ snapshots on competing reservations.
create table instalei_private.travas_agenda (
  tecnico_id uuid not null, integrante text not null, primary key(tecnico_id, integrante)
);
alter table instalei_private.travas_agenda enable row level security;
revoke all on instalei_private.travas_agenda from public,anon,authenticated;

create function instalei_private.validar_periodo_visita() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  ativos constant text[] := array['agendada','retorno_agendado','em_deslocamento','em_diagnostico','em_andamento'];
begin
  if new.tecnico_id is null or new.data_agendada is null or not(new.status=any(ativos)) then return new; end if;
  -- Permit existing appointments, including historical overlaps, to progress without moving them.
  if tg_op='UPDATE' and old.status=any(ativos) and old.tecnico_id is not distinct from new.tecnico_id
    and old.integrante_id is not distinct from new.integrante_id and old.data_agendada=new.data_agendada
    and old.duracao_visita_minutos=new.duracao_visita_minutos then return new; end if;

  insert into instalei_private.travas_agenda(tecnico_id,integrante) values(new.tecnico_id,coalesce(new.integrante_id::text,''))
    on conflict(tecnico_id,integrante) do update set integrante=excluded.integrante;
  if exists (
    select from public.ordens_servico o where o.id<>new.id and o.tecnico_id=new.tecnico_id
      and o.integrante_id is not distinct from new.integrante_id and o.status=any(ativos)
      and o.data_agendada < new.data_agendada + make_interval(mins=>new.duracao_visita_minutos)
      and new.data_agendada < o.data_agendada + make_interval(mins=>o.duracao_visita_minutos)
  ) then
    raise exception using errcode='23P01',message='Este período se sobrepõe a outra visita. Altere o horário ou a duração.';
  end if;
  return new;
end $$;
revoke all on function instalei_private.validar_periodo_visita() from public,anon,authenticated;
create trigger reservar_periodo_visita before insert or update of status,data_agendada,duracao_visita_minutos,tecnico_id,integrante_id
  on public.ordens_servico for each row execute function instalei_private.validar_periodo_visita();

create or replace function instalei_private.registrar_etapa_os(
  p_ordem uuid,p_versao integer,p_etapa text,p_relato text,p_visita timestamptz,p_duracao integer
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
  if o.status in ('concluida','cancelada','encerrada_sem_pecas') then raise exception 'Este chamado já foi encerrado.'; end if;
  if p_duracao is not null and (p_duracao<1 or p_etapa not in ('agendada','retorno_agendado')) then
    raise exception 'Informe uma duração positiva ao agendar uma visita.';
  end if;
  if p_etapa is null then raise exception 'Selecione uma etapa.'; end if;
  if p_etapa in ('concluida','contestada') then
    if o.cliente_id is distinct from ator or o.tecnico_id=ator or o.status is distinct from 'aguardando_aceite' then
      raise exception 'Somente o cliente pode decidir sobre uma entrega que aguarda aceite.';
    end if;
    papel := 'cliente';
  elsif p_etapa='cancelada' and ator=o.cliente_id and ator is distinct from o.tecnico_id then
    papel:='cliente';
  else
    if o.tecnico_id is distinct from ator or o.cliente_id=ator then
      raise exception 'Apenas o técnico responsável pode registrar esta etapa.';
    end if;
    papel := 'tecnico';
    if p_etapa=o.status and p_etapa not in ('agendada','retorno_agendado') then raise exception 'O chamado já está nesta etapa.'; end if;
  end if;
  if p_etapa in ('contestada','aguardando_aceite','em_espera','aguardando_pecas','encerrada_sem_pecas','cancelada','nao_concluido') and coalesce(length(relato),0)<10 then
    raise exception 'Descreva o que aconteceu em pelo menos 10 caracteres.';
  end if;
  if length(relato)>2000 then raise exception 'Use até 2.000 caracteres no relato.'; end if;
  visita := o.data_agendada;
  if p_etapa in ('agendada','retorno_agendado') then
    if p_visita is null or not isfinite(p_visita) or p_visita<=now() then raise exception 'Escolha uma data e hora futuras.'; end if;
    visita := date_trunc('minute',p_visita);
    if o.status=p_etapa and visita=o.data_agendada and coalesce(p_duracao,o.duracao_visita_minutos)=o.duracao_visita_minutos then return o.versao_etapa; end if;
  elsif p_visita is not null then raise exception 'A data da visita só pode ser alterada no agendamento.'; end if;
  update public.ordens_servico set status=p_etapa,data_agendada=visita,
    duracao_visita_minutos=coalesce(p_duracao,o.duracao_visita_minutos),versao_etapa=o.versao_etapa+1
    where id=o.id;
  insert into public.etapas_ordem_servico(ordem_id,versao,situacao,autor_id,autor_tipo,relato,visita_em)
    values(o.id,o.versao_etapa+1,p_etapa,ator,papel,relato,case when p_etapa in ('agendada','retorno_agendado') then visita end);
  return o.versao_etapa+1;
end $$;
revoke all on function instalei_private.registrar_etapa_os(uuid,integer,text,text,timestamptz,integer) from public,anon,authenticated;
grant execute on function instalei_private.registrar_etapa_os(uuid,integer,text,text,timestamptz,integer) to authenticated;

-- Older callers keep their original signature and preserve their current visit duration.
create or replace function instalei_private.registrar_etapa_os(
  p_ordem uuid,p_versao integer,p_etapa text,p_relato text,p_visita timestamptz
) returns integer language sql set search_path='' as $$
  select instalei_private.registrar_etapa_os(p_ordem,p_versao,p_etapa,p_relato,p_visita,null)
$$;

-- Expose the additional signature without optional overlapping argument names.
create function public.agendar_visita_os(p_ordem uuid,p_versao integer,p_etapa text,p_visita timestamptz,p_duracao integer)
returns integer language plpgsql security invoker set search_path='' as $$
begin
  if p_etapa not in ('agendada','retorno_agendado') or p_duracao is null then raise exception 'Informe o período da visita.'; end if;
  return instalei_private.registrar_etapa_os(p_ordem,p_versao,p_etapa,null,p_visita,p_duracao);
end $$;
revoke all on function public.agendar_visita_os(uuid,integer,text,timestamptz,integer) from public,anon,authenticated;
grant execute on function public.agendar_visita_os(uuid,integer,text,timestamptz,integer) to authenticated;

create or replace view public.rastreio_os with(security_invoker=true,security_barrier=true) as
select o.id,o.titulo,o.descricao,o.status,o.data_agendada,o.endereco_servico,o.valor_total,o.created_at,o.categoria,o.avaliacao,
       o.cliente_id,o.tecnico_id,o.versao_etapa,o.aceite_final_em,o.updated_at,o.data_conclusao,o.valor_servico,
       case when o.status='em_espera' then (select e.situacao from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao<>'em_espera' order by e.versao desc limit 1) end etapa_anterior,
       case when q.status='enviado' and q.data_validade<=now() then 'expirado' else q.status end cotacao,
       case when disputa.id is not null and not disputa.pos_envio then 'em_mediacao' else coalesce(f.situacao,case when c.protecao_solicitada_em is not null and o.status not in ('concluida','cancelada','encerrada_sem_pecas') then 'aguardando_custodia' else 'sem_pagamento' end) end financeiro, f.valor_retido,case when disputa.id is null or disputa.pos_envio then f.valor_tecnico end valor_tecnico,case when disputa.id is null or disputa.pos_envio then f.valor_cliente end valor_cliente,
       (select v.decisao from public.taxas_visita_os v where v.ordem_id=o.id and v.cliente_id=o.cliente_id and v.tecnico_id=o.tecnico_id order by v.proposta_em desc limit 1) taxa_decisao,
       exists(select from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao='em_diagnostico' and e.autor_id=o.tecnico_id) houve_chegada, disputa.id as mediacao_ativa, o.duracao_visita_minutos
from public.ordens_servico o
left join public.mediacoes_os disputa on disputa.ordem_id=o.id and disputa.estado in ('aberta','segunda_revisao')
left join public.contratacoes_os c on c.ordem_id=o.id
left join lateral(select q.status,q.data_validade from public.orcamentos q where q.ordem_servico_id=o.id
  and q.cliente_id=o.cliente_id and q.tecnico_id=o.tecnico_id and q.status in ('aprovado','enviado','rejeitado')
  order by (q.status='aprovado') desc,q.created_at desc,q.id desc limit 1) q on true
left join lateral(select case
    when count(*) filter(where t.status in ('retido','pago','liberado','estornado','liquidado_com_taxa'))>1 and
      not bool_and(t.etapa_contratada is not null) filter(where t.status in ('retido','pago','liberado','estornado','liquidado_com_taxa')) then 'revisao'
    when o.status='concluida' and bool_or(t.etapa_contratada='entrada') and sum(t.valor_total) filter(where t.status in ('retido','liberado'))<o.valor_total then 'aguardando_saldo'
    else (array_agg(case when t.status='retido' then coalesce(i.destino,'retido') else t.status end
      order by (t.status='retido') desc,(t.status in ('pago','liberado','estornado','liquidado_com_taxa')) desc,t.created_at desc,t.id))[1] end situacao,
    sum(t.valor_total) filter(where t.status='retido') valor_retido,
    case when count(i.transacao_id)>0 and bool_and(i.valor_tecnico is not null) then sum(i.valor_tecnico) end valor_tecnico,
    case when count(i.transacao_id)>0 and bool_and(i.valor_cliente is not null) then sum(i.valor_cliente) end valor_cliente
  from public.transacoes t left join public.instrucoes_liquidacao_os i on i.transacao_id=t.id
  where t.servico_id=o.id and t.cliente_id=o.cliente_id and t.tecnico_id=o.tecnico_id) f on true;
