alter table public.etapas_ordem_servico add column visita_em timestamptz;

-- The visit date belongs to the individual event, including when a return is rescheduled.
create unique index os_reserva_visita_e_retorno on public.ordens_servico
  (tecnico_id,date_trunc('minute',data_agendada at time zone 'UTC'))
  where data_agendada is not null and status in
    ('agendada','retorno_agendado','em_deslocamento','em_diagnostico','em_andamento');
drop index public.os_horario_visita_ativa;
drop index public.os_one_active_visit_per_minute;

create or replace function public.validate_visit_change() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status is distinct from old.status then
    if not coalesce(case old.status
      when 'aberta' then new.status in ('agendada','em_espera','em_deslocamento','em_diagnostico','em_andamento','cancelada')
      when 'em_negociacao' then new.status in ('agendada','em_espera','em_diagnostico','cancelada')
      when 'agendada' then new.status in ('em_espera','em_deslocamento','em_diagnostico','em_andamento','cancelada')
      when 'em_deslocamento' then new.status in ('em_diagnostico','nao_concluido','em_espera','cancelada')
      when 'em_diagnostico' then new.status in ('em_andamento','aguardando_pecas','nao_concluido','em_espera','encerrada_sem_pecas','cancelada')
      when 'em_andamento' then new.status in ('aguardando_aceite','nao_concluido','aguardando_pecas','em_espera','encerrada_sem_pecas','cancelada')
      when 'em_espera' then new.status in ('agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_pecas','nao_concluido','cancelada')
      when 'aguardando_pecas' then new.status in ('retorno_agendado','em_andamento','encerrada_sem_pecas','cancelada')
      when 'nao_concluido' then new.status in ('retorno_agendado','em_andamento','aguardando_pecas','encerrada_sem_pecas','cancelada')
      when 'retorno_agendado' then new.status in ('em_deslocamento','em_diagnostico','em_espera','aguardando_pecas','nao_concluido','cancelada')
      when 'aguardando_aceite' then new.status in ('contestada','concluida')
      when 'contestada' then new.status in ('retorno_agendado','em_andamento','aguardando_aceite','aguardando_pecas','nao_concluido','encerrada_sem_pecas','cancelada')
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
     (new.status not in ('agendada','retorno_agendado') or new.data_agendada is null or not isfinite(new.data_agendada)
      or new.data_agendada<=now()) then raise exception 'Escolha uma data e hora futuras para a visita.'; end if;
  return new;
end $$;
create or replace function instalei_private.registrar_etapa_os(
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
  if o.status in ('concluida','cancelada','encerrada_sem_pecas') then raise exception 'Este chamado já foi encerrado.'; end if;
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
    if o.status=p_etapa and visita=o.data_agendada then return o.versao_etapa; end if;
  elsif p_visita is not null then raise exception 'A data da visita só pode ser alterada no agendamento.'; end if;
  update public.ordens_servico set status=p_etapa,data_agendada=visita,versao_etapa=o.versao_etapa+1
    where id=o.id;
  insert into public.etapas_ordem_servico(ordem_id,versao,situacao,autor_id,autor_tipo,relato,visita_em)
    values(o.id,o.versao_etapa+1,p_etapa,ator,papel,relato,case when p_etapa in ('agendada','retorno_agendado') then visita end);
  return o.versao_etapa+1;
end $$;
create or replace function instalei_private.gerar_aviso_os() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  os uuid; ator uuid; evento text; origem text; titulo text; msg uuid; cliente uuid; tecnico uuid;
begin
  if tg_table_name='orcamentos' then
    if new.ordem_servico_id is null or new.status is null or new.status not in ('enviado','aprovado','rejeitado') then return new; end if;
    if tg_op='UPDATE' and new.status is not distinct from old.status then return new; end if;
    os:=new.ordem_servico_id;
    ator:=case when new.status='enviado' then new.tecnico_id else new.cliente_id end;
    evento:='orcamento_'||new.status;
    origem:=evento||':'||new.id;
    titulo:=case new.status when 'enviado' then 'Orçamento disponível para aprovação'
      when 'aprovado' then 'O cliente aprovou o orçamento' else 'O cliente recusou o orçamento' end;
  elsif tg_table_name='mensagens_os' then
    os:=new.ordem_id; ator:=new.autor_id; msg:=new.id; evento:='mensagem';
    origem:='mensagem:'||msg; titulo:='Nova mensagem no atendimento';
  else
    os:=new.ordem_id; ator:=new.autor_id; evento:=new.situacao;
    origem:='etapa:'||new.versao;
    titulo:=case evento
      when 'tecnico_atribuido' then 'Novo chamado para você atender'
      when 'agendada' then 'O técnico atualizou o agendamento'
      when 'em_deslocamento' then 'O técnico está a caminho'
      when 'em_diagnostico' then 'O técnico registrou a chegada para diagnóstico'
      when 'em_espera' then 'O atendimento está em espera'
      when 'aguardando_pecas' then 'O atendimento aguarda peças'
      when 'nao_concluido' then 'O técnico informou que o serviço não foi concluído'
      when 'retorno_agendado' then 'O técnico agendou uma visita de retorno'
      when 'encerrada_sem_pecas' then 'O atendimento foi encerrado por falta de peças'
      when 'em_andamento' then 'A manutenção começou'
      when 'aguardando_aceite' then 'O técnico pediu sua confirmação de conclusão'
      when 'contestada' then 'O cliente solicitou uma revisão do serviço'
      when 'concluida' then 'O cliente confirmou a conclusão'
      when 'cancelada' then 'O chamado foi cancelado' end;
  end if;
  select o.cliente_id,o.tecnico_id into cliente,tecnico from public.ordens_servico o where o.id=os;
  if cliente is null or tecnico is null or ator is null or cliente=tecnico or ator not in (cliente,tecnico)
     or titulo is null then return new; end if;
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo,mensagem_id)
  values(case when ator=cliente then tecnico else cliente end,case when ator=cliente then 'tecnico' else 'cliente' end,
    os,evento,origem,titulo,msg) on conflict on constraint aviso_os_evento_unico do nothing;
  return new;
end $$;

-- Preserve actual sending/decision times for new quotes. Historical approvals already have data_aprovacao.
alter table public.orcamentos add column enviada_em timestamptz, add column decidida_em timestamptz;
create function instalei_private.datas_orcamento_os() returns trigger language plpgsql security definer set search_path='' as $$
declare etapa text;
begin
  if tg_op='INSERT' then new.enviada_em:=null; new.decidida_em:=null;
  else new.enviada_em:=old.enviada_em; new.decidida_em:=old.decidida_em; end if;
  if new.ordem_servico_id is null or (tg_op='UPDATE' and new.status is not distinct from old.status) then return new; end if;
  if new.status in ('enviado','aprovado','rejeitado') then
    select status into etapa from public.ordens_servico where id=new.ordem_servico_id for update;
    if etapa in ('aguardando_aceite','concluida','cancelada','encerrada_sem_pecas','contestada')
      then raise exception 'A proposta não está disponível nesta etapa.'; end if;
    if new.status='enviado' then new.enviada_em:=now(); else new.decidida_em:=now(); end if;
  end if;
  return new;
end $$;
revoke all on function instalei_private.datas_orcamento_os() from public,anon,authenticated;
create trigger zz_datas_orcamento_os before insert or update on public.orcamentos for each row execute function instalei_private.datas_orcamento_os();

create view public.rastreio_eventos_os with(security_invoker=true,security_barrier=true) as
select o.id ordem_id,'abertura'::text evento,'cliente'::text autor,null::text relato,
       o.created_at registrado_em,o.created_at ordenacao,null::timestamptz visita_em,'0'::text chave
from public.ordens_servico o
union all
select e.ordem_id,e.situacao,e.autor_tipo,e.relato,e.registrado_em,e.registrado_em,e.visita_em,'1-'||e.versao
from public.etapas_ordem_servico e
union all
select q.ordem_servico_id,'orcamento_enviado','tecnico',null,q.enviada_em,
       coalesce(q.enviada_em,q.created_at),null,'2-'||q.id
from public.orcamentos q join public.ordens_servico o on o.id=q.ordem_servico_id and o.tecnico_id=q.tecnico_id and o.cliente_id=q.cliente_id
where q.status in ('enviado','aprovado','rejeitado')
union all
select q.ordem_servico_id,'orcamento_'||q.status,'cliente',null,coalesce(q.decidida_em,q.data_aprovacao),
       coalesce(q.decidida_em,q.data_aprovacao,q.updated_at,q.created_at),null,'3-'||q.id
from public.orcamentos q join public.ordens_servico o on o.id=q.ordem_servico_id and o.tecnico_id=q.tecnico_id and o.cliente_id=q.cliente_id
where q.status in ('aprovado','rejeitado');
revoke all on public.rastreio_eventos_os from public,anon,authenticated;
grant select on public.rastreio_eventos_os to authenticated;

-- Keep contacts accessible in an interrupted visit or return, without distributing private numbers.
create or replace function public.get_technician_customers(tech_id uuid) returns setof uuid
language sql stable security invoker set search_path='' as $$
  select distinct cliente_id from public.ordens_servico where tecnico_id=tech_id and tech_id=(select auth.uid())
    and cliente_id is not null and status in ('aberta','agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_aceite','contestada','concluida','em_espera','aguardando_pecas','nao_concluido','retorno_agendado','encerrada_sem_pecas')
$$;
create or replace function instalei_private.assigned_contacts() returns table(cliente_id uuid,nome text,telefone text)
language sql stable security definer set search_path='' as $$
  select c.id,c.nome,null::text from public.clientes c where exists (select 1 from public.ordens_servico o
    where o.cliente_id=c.id and o.tecnico_id=(select auth.uid()) and o.status in ('aberta','agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_aceite','contestada','concluida','em_espera','aguardando_pecas','nao_concluido','retorno_agendado','encerrada_sem_pecas'))
$$;

-- The tracking decision is server-owned. Bank settlement and provider confirmation remain separate.
create table public.instrucoes_liquidacao_os (
  transacao_id uuid primary key references public.transacoes on delete restrict,
  ordem_id uuid not null references public.ordens_servico on delete restrict,
  versao integer not null,
  destino text not null check(destino in ('repasse','devolucao','revisao')),
  total numeric(12,2) not null check(total>0),
  registrado_em timestamptz not null default now()
);
create index instrucoes_liquidacao_ordem on public.instrucoes_liquidacao_os(ordem_id);
alter table public.instrucoes_liquidacao_os enable row level security;
revoke all on public.instrucoes_liquidacao_os from public,anon,authenticated;
grant select on public.instrucoes_liquidacao_os to authenticated;
create policy "Participantes consultam destino financeiro" on public.instrucoes_liquidacao_os
  for select to authenticated using(exists(select from public.ordens_servico o where o.id=ordem_id
    and (select auth.uid()) in(o.cliente_id,o.tecnico_id)));
create unique index os_pagamento_externo_unico on public.transacoes(mercadopago_payment_id)
  where mercadopago_payment_id ~ '^[0-9]{1,24}$';

create function instalei_private.preparar_destino_os(p_ordem uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype;
begin
  select * into o from public.ordens_servico where id=p_ordem for update;
  if not found or o.status not in ('concluida','cancelada','encerrada_sem_pecas') then return; end if;
  insert into public.instrucoes_liquidacao_os(transacao_id,ordem_id,versao,destino,total)
  select t.id,o.id,o.versao_etapa,case
    when t.data_pagamento is null or coalesce(t.mercadopago_payment_id,'') !~ '^[0-9]{1,24}$' then 'revisao'
    when exists(select from public.transacoes outra where outra.servico_id=o.id and outra.id<>t.id
      and outra.status in ('pago','retido','liberado','estornado')) then 'revisao'
    when o.status='concluida' and o.aceite_final_em is not null and t.valor_total=o.valor_total
      and exists(select from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao='aguardando_aceite' and e.autor_id=o.tecnico_id)
      and exists(select from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao='concluida' and e.autor_id=o.cliente_id)
      then 'repasse'
    when o.status in ('cancelada','encerrada_sem_pecas') and not exists(select from public.etapas_ordem_servico e
      where e.ordem_id=o.id and e.situacao in ('em_diagnostico','em_andamento','aguardando_aceite')) then 'devolucao'
    else 'revisao' end,t.valor_total
  from public.transacoes t where t.servico_id=o.id and t.status='retido' and t.valor_total>0
    and t.cliente_id=o.cliente_id and t.tecnico_id=o.tecnico_id
  on conflict(transacao_id) do update set destino=excluded.destino,versao=excluded.versao,total=excluded.total
    where (instrucoes_liquidacao_os.destino,instrucoes_liquidacao_os.versao,instrucoes_liquidacao_os.total)
      is distinct from (excluded.destino,excluded.versao,excluded.total);
end $$;
revoke all on function instalei_private.preparar_destino_os(uuid) from public,anon,authenticated;

create function instalei_private.atualizar_destino_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='transacoes' then perform instalei_private.preparar_destino_os(new.servico_id);
  else perform instalei_private.preparar_destino_os(new.ordem_id); end if;
  return new;
end $$;
revoke all on function instalei_private.atualizar_destino_os() from public,anon,authenticated;
create trigger destino_ao_encerrar after insert on public.etapas_ordem_servico for each row
  when(new.situacao in ('concluida','cancelada','encerrada_sem_pecas')) execute function instalei_private.atualizar_destino_os();
create trigger destino_ao_reconciliar after insert or update of status,data_pagamento,mercadopago_payment_id on public.transacoes for each row
  when(new.status in ('pago','retido')) execute function instalei_private.atualizar_destino_os();

alter table public.transacoes add column estorno_provedor_id text, add column estorno_confirmado_em timestamptz;
alter table public.transacoes drop constraint transacoes_status_check,
 add constraint transacoes_status_check check (status in ('pendente','pago','retido','liberado','cancelado','falhado','estornado'));
create unique index os_estorno_externo_unico on public.transacoes(estorno_provedor_id) where estorno_provedor_id is not null;
create function instalei_private.validar_destino_os() returns trigger language plpgsql set search_path='' as $$
declare destino text;
begin
  if tg_op='UPDATE' and old.status in ('liberado','estornado') then
    if (new.status,new.servico_id,new.cliente_id,new.tecnico_id,new.valor_total,new.mercadopago_payment_id,new.data_pagamento,new.estorno_provedor_id,new.estorno_confirmado_em)
      is distinct from (old.status,old.servico_id,old.cliente_id,old.tecnico_id,old.valor_total,old.mercadopago_payment_id,old.data_pagamento,old.estorno_provedor_id,old.estorno_confirmado_em)
      then raise exception 'A liquidação confirmada faz parte do histórico.'; end if;
    return new;
  end if;
  if new.status not in ('liberado','estornado') then return new; end if;
  if tg_op='INSERT' then raise exception 'A liquidação exige pagamento retido.'; end if;
  select i.destino into destino from public.instrucoes_liquidacao_os i join public.ordens_servico o on o.id=i.ordem_id
    where i.transacao_id=new.id and i.ordem_id=new.servico_id and i.total=new.valor_total and i.versao=o.versao_etapa
      and o.cliente_id=new.cliente_id and o.tecnico_id=new.tecnico_id;
  if old.status<>'retido' or (new.servico_id,new.cliente_id,new.tecnico_id,new.valor_total,new.mercadopago_payment_id,new.data_pagamento)
    is distinct from (old.servico_id,old.cliente_id,old.tecnico_id,old.valor_total,old.mercadopago_payment_id,old.data_pagamento)
    or destino is distinct from (case when new.status='liberado' then 'repasse' else 'devolucao' end)
    then raise exception 'A decisão financeira do rastreamento não autoriza esta liquidação.'; end if;
  if new.status='estornado' and (nullif(btrim(new.estorno_provedor_id),'') is null or new.estorno_confirmado_em is null)
    then raise exception 'A devolução exige confirmação do provedor.'; end if;
  return new;
end $$;
revoke all on function instalei_private.validar_destino_os() from public,anon,authenticated;
create trigger conferir_destino before insert or update on public.transacoes for each row execute function instalei_private.validar_destino_os();

select instalei_private.preparar_destino_os(o.id) from public.ordens_servico o where
  o.status in ('concluida','cancelada','encerrada_sem_pecas') and exists(select from public.transacoes t where t.servico_id=o.id and t.status='retido');

create view public.rastreio_os with(security_invoker=true,security_barrier=true) as
select o.id,o.titulo,o.descricao,o.status,o.data_agendada,o.endereco_servico,o.valor_total,o.created_at,o.categoria,o.avaliacao,
       o.cliente_id,o.tecnico_id,o.versao_etapa,o.aceite_final_em,o.updated_at,o.data_conclusao,o.valor_servico,
       case when o.status='em_espera' then (select e.situacao from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao<>'em_espera' order by e.versao desc limit 1) end etapa_anterior,
       case when q.status='enviado' and q.data_validade<=now() then 'expirado' else q.status end cotacao,
       coalesce(f.situacao,'sem_pagamento') financeiro, f.valor_retido
from public.ordens_servico o
left join lateral(select q.status,q.data_validade from public.orcamentos q where q.ordem_servico_id=o.id
  and q.cliente_id=o.cliente_id and q.tecnico_id=o.tecnico_id and q.status in ('aprovado','enviado','rejeitado')
  order by (q.status='aprovado') desc,q.created_at desc,q.id desc limit 1) q on true
left join lateral(select case when count(*) filter(where t.status in ('retido','pago','liberado','estornado'))>1 then 'revisao'
  else (array_agg(case when t.status='retido' then coalesce(i.destino,'retido') else t.status end
    order by (t.status in ('retido','pago','liberado','estornado')) desc,t.created_at desc,t.id))[1] end situacao,
  sum(t.valor_total) filter(where t.status='retido') valor_retido
  from public.transacoes t left join public.instrucoes_liquidacao_os i on i.transacao_id=t.id
  where t.servico_id=o.id and t.cliente_id=o.cliente_id and t.tecnico_id=o.tecnico_id) f on true;
revoke all on public.rastreio_os from public,anon,authenticated;
grant select on public.rastreio_os to authenticated;
