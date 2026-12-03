-- An approved quote creates one contract. Opening a contract never charges the customer.
create table public.contratacoes_os (
  id uuid primary key default gen_random_uuid(),
  ordem_id uuid not null unique references public.ordens_servico,
  orcamento_id uuid not null unique references public.orcamentos,
  cliente_id uuid not null, tecnico_id uuid not null check (cliente_id <> tecnico_id),
  valor numeric(10,2) not null check (valor between 0.01 and 99999999.99),
  protecao_solicitada_em timestamptz, aprovada_em timestamptz not null
);
alter table public.contratacoes_os enable row level security;
revoke all on public.contratacoes_os from public, anon, authenticated;
grant select on public.contratacoes_os to authenticated;
create policy "Participantes consultam a contratação" on public.contratacoes_os for select to authenticated
using ((select auth.uid()) in (cliente_id,tecnico_id));

create function instalei_private.contratar_orcamento_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.status='aprovado' then return new; end if;
  insert into public.contratacoes_os(ordem_id,orcamento_id,cliente_id,tecnico_id,valor,aprovada_em)
    select o.id,new.id,o.cliente_id,o.tecnico_id,new.valor_total,new.data_aprovacao from public.ordens_servico o
    where o.id=new.ordem_servico_id and o.tecnico_id=new.tecnico_id and o.cliente_id=new.cliente_id;
  if not found then raise exception 'A proposta precisa corresponder aos participantes do chamado.'; end if;
  return new;
end $$;
revoke all on function instalei_private.contratar_orcamento_os() from public,anon,authenticated;
create trigger contratar_orcamento after insert or update of status on public.orcamentos for each row
  when (new.status='aprovado' and new.ordem_servico_id is not null) execute function instalei_private.contratar_orcamento_os();
insert into public.contratacoes_os(ordem_id,orcamento_id,cliente_id,tecnico_id,valor,aprovada_em)
  select o.id,q.id,o.cliente_id,o.tecnico_id,q.valor_total,q.data_aprovacao from public.ordens_servico o
  join public.orcamentos q on q.ordem_servico_id=o.id and q.tecnico_id=o.tecnico_id and q.cliente_id=o.cliente_id
  where q.status='aprovado' and q.data_aprovacao is not null and q.valor_total between 0.01 and 99999999.99;

-- Expire the former offer under the same order lock as issuing its replacement.
create function instalei_private.substituir_vencido_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.ordens_servico where id=new.ordem_servico_id for update;
  update public.orcamentos set status='expirado' where ordem_servico_id=new.ordem_servico_id and id<>new.id
    and status='enviado' and data_validade<=now();
  return new;
end $$;
revoke all on function instalei_private.substituir_vencido_os() from public,anon,authenticated;
create trigger substituir_vencido before insert or update of status on public.orcamentos for each row
  when (new.status='enviado' and new.ordem_servico_id is not null) execute function instalei_private.substituir_vencido_os();

-- A server integration enrolls a verified recipient, then binds each contract to that recipient before checkout.
-- Only a verified provider callback/reconciliation may report funds held or a completed settlement.
create table instalei_private.recebedores_os (
  tecnico_id uuid primary key, provedor text not null check (length(provedor) between 1 and 60),
  conta text not null check (length(conta) between 1 and 160), unique(provedor,conta)
);
create table instalei_private.cobrancas_protegidas_os (
  contrato_id uuid primary key references public.contratacoes_os,
  provedor text not null, conta text not null, pagamento text,
  constraint referencia_externa_os unique(provedor,pagamento)
);
revoke all on instalei_private.recebedores_os,instalei_private.cobrancas_protegidas_os from public,anon,authenticated;

create function public.preparar_cobranca_protegida_os(p_ordem uuid,p_cliente uuid)
returns table(chave uuid,valor numeric,provedor text,conta text)
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; c public.contratacoes_os%rowtype;
begin
  select * into strict o from public.ordens_servico where id=p_ordem and cliente_id=p_cliente for update;
  if o.status in ('concluida','cancelada','encerrada_sem_pecas','aguardando_aceite','contestada') then raise exception 'Esta etapa não permite abrir cobrança.'; end if;
  if exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='em_andamento') then
    raise exception 'O serviço já iniciou a manutenção.'; end if;
  select * into strict c from public.contratacoes_os k where k.ordem_id=o.id and k.cliente_id=o.cliente_id and k.tecnico_id=o.tecnico_id and k.valor=o.valor_total;
  if exists(select from public.transacoes where servico_id=o.id and status not in ('cancelado','falhado')) then
    raise exception 'Já existe pagamento para conciliar neste chamado.'; end if;
  insert into instalei_private.cobrancas_protegidas_os(contrato_id,provedor,conta)
    select c.id,r.provedor,r.conta from instalei_private.recebedores_os r where r.tecnico_id=c.tecnico_id
    on conflict(contrato_id) do nothing;
  update public.contratacoes_os set protecao_solicitada_em=clock_timestamp() where id=c.id and protecao_solicitada_em is null;
  return query select c.id,c.valor,b.provedor,b.conta from instalei_private.cobrancas_protegidas_os b
    where b.contrato_id=c.id;
  if not found then raise exception 'Recebimento protegido ainda não habilitado para este técnico.'; end if;
end $$;

create function public.conciliar_custodia_os(p_chave uuid,p_provedor text,p_conta text,p_pagamento text,p_valor numeric,p_moeda text,p_meio text,p_recebido_em timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare c public.contratacoes_os%rowtype; b instalei_private.cobrancas_protegidas_os%rowtype;
begin
  if coalesce(length(btrim(p_pagamento)),0) not between 1 and 160 or p_moeda is distinct from 'BRL' or p_meio is null or
     p_meio not in ('pix','cartao_credito','boleto','cartao_debito') or p_recebido_em is null or not isfinite(p_recebido_em) then
    raise exception 'Comprovante do provedor incompleto.'; end if;
  select * into strict c from public.contratacoes_os where id=p_chave;
  perform 1 from public.ordens_servico where id=c.ordem_id for update;
  select * into strict b from instalei_private.cobrancas_protegidas_os where contrato_id=c.id for update;
  if (b.provedor,b.conta,c.valor) is distinct from (p_provedor,p_conta,p_valor) or p_recebido_em<c.aprovada_em
    then raise exception 'A retenção confirmada diverge da contratação.'; end if;
  if b.pagamento=p_pagamento then return; end if;
  if b.pagamento is not null then raise exception 'Cobrança duplicada. Conciliação necessária.'; end if;
  update instalei_private.cobrancas_protegidas_os set pagamento=p_pagamento where contrato_id=c.id;
  insert into public.transacoes(id,servico_id,cliente_id,tecnico_id,valor_total,status,meio_pagamento,data_pagamento)
    values(c.id,c.ordem_id,c.cliente_id,c.tecnico_id,c.valor,'retido',p_meio,p_recebido_em);
end $$;
revoke all on function public.preparar_cobranca_protegida_os(uuid,uuid),public.conciliar_custodia_os(uuid,text,text,text,numeric,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.preparar_cobranca_protegida_os(uuid,uuid),public.conciliar_custodia_os(uuid,text,text,text,numeric,text,text,timestamptz) to service_role;

create function instalei_private.custodia_identificada_os(p_id uuid,p_legado text) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(p_legado,'') ~ '^[0-9]{1,24}$' or exists(select from instalei_private.cobrancas_protegidas_os where contrato_id=p_id and pagamento is not null)
$$;
revoke all on function instalei_private.custodia_identificada_os(uuid,text) from public,anon,authenticated;
grant execute on function instalei_private.custodia_identificada_os(uuid,text) to service_role;
create or replace function instalei_private.validar_repasse_os() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status is distinct from 'liberado' then return new; end if;
  if tg_op='UPDATE' then
    if old.status='liberado' and new is not distinct from old then return new; end if;
    if old.status='retido' and old.data_pagamento is not null
       and instalei_private.custodia_identificada_os(old.id,old.mercadopago_payment_id)
       and (new.servico_id,new.cliente_id,new.tecnico_id,new.valor_total,new.mercadopago_payment_id,new.data_pagamento)
         is not distinct from (old.servico_id,old.cliente_id,old.tecnico_id,old.valor_total,old.mercadopago_payment_id,old.data_pagamento)
       and exists(select 1 from public.ordens_servico o where o.id=new.servico_id and o.status='concluida'
         and o.aceite_final_em is not null and o.cliente_id=new.cliente_id and o.tecnico_id=new.tecnico_id
         and o.valor_total=new.valor_total) then return new; end if;
  end if;
  raise exception 'O repasse exige o aceite final e um pagamento retido e identificado para esta OS.';
end $$;
create or replace function instalei_private.preparar_destino_os(p_ordem uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; t public.transacoes%rowtype; taxa public.taxas_visita_os%rowtype;
  destino text; repasse numeric; disputado boolean;
begin
  select * into o from public.ordens_servico where id=p_ordem for update;
  if not found or o.status not in ('concluida','cancelada','encerrada_sem_pecas') then return; end if;
  select * into taxa from public.taxas_visita_os f where f.ordem_id=o.id and f.cliente_id=o.cliente_id and f.tecnico_id=o.tecnico_id
    and f.decisao='aprovada' and f.decidida_em is not null and f.realizada_em is not null;
  select count(*)>1 into disputado from public.transacoes where servico_id=o.id and status in ('retido','pago','liberado','estornado','liquidado_com_taxa');
  for t in select * from public.transacoes where servico_id=o.id and cliente_id=o.cliente_id and tecnico_id=o.tecnico_id
    and status='retido' and valor_total>0 and valor_total<'Infinity'::numeric loop
    destino:='revisao'; repasse:=null;
    if not disputado and t.data_pagamento is not null and instalei_private.custodia_identificada_os(t.id,t.mercadopago_payment_id) then
      if o.status='concluida' and o.aceite_final_em is not null and t.valor_total=o.valor_total
        and exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='aguardando_aceite' and autor_id=o.tecnico_id)
        and exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='concluida' and autor_id=o.cliente_id)
      then destino:='repasse';repasse:=t.valor_total;
      elsif o.status='encerrada_sem_pecas' and coalesce(taxa.valor,0)<=t.valor_total then
        repasse:=coalesce(taxa.valor,0);destino:=case when repasse>0 then 'devolucao_com_taxa' else 'devolucao' end;
      elsif o.status='cancelada' and not exists(select from public.etapas_ordem_servico
        where ordem_id=o.id and situacao in ('em_diagnostico','em_andamento','aguardando_aceite')) then
        destino:='devolucao';repasse:=0;
      end if;
    end if;
    insert into public.instrucoes_liquidacao_os(transacao_id,ordem_id,versao,destino,total,valor_tecnico,valor_cliente,taxa_id)
      values(t.id,o.id,o.versao_etapa,destino,t.valor_total,repasse,t.valor_total-repasse,case when destino='devolucao_com_taxa' then taxa.id end)
      on conflict(transacao_id) do update set versao=excluded.versao,destino=excluded.destino,total=excluded.total,valor_tecnico=excluded.valor_tecnico,
        valor_cliente=excluded.valor_cliente,taxa_id=excluded.taxa_id;
  end loop;
end $$;

-- The adapter uses contrato_id + operacao as its external idempotency key. Each leg has its own receipt.
create table instalei_private.comprovantes_liquidacao_os (
  contrato_id uuid not null references instalei_private.cobrancas_protegidas_os,
  operacao text not null check (operacao in ('repasse','devolucao')), provedor text not null,
  comprovante text not null, valor numeric(10,2) not null check(valor>0), confirmado_em timestamptz not null,
  primary key(contrato_id,operacao), unique(provedor,operacao,comprovante)
);
revoke all on instalei_private.comprovantes_liquidacao_os from public,anon,authenticated;
create function public.liquidacoes_pendentes_os(p_limite integer default 50)
returns table(chave uuid,provedor text,conta text,pagamento text,operacao text,valor numeric)
language sql stable security definer set search_path='' as $$
 select b.contrato_id,b.provedor,b.conta,b.pagamento,perna.operacao,perna.valor
 from instalei_private.cobrancas_protegidas_os b
 join public.transacoes t on t.id=b.contrato_id and t.status='retido'
 join public.instrucoes_liquidacao_os i on i.transacao_id=t.id and i.destino<>'revisao'
 join public.ordens_servico o on o.id=i.ordem_id and o.versao_etapa=i.versao
 cross join lateral (values('repasse',i.valor_tecnico),('devolucao',i.valor_cliente)) as perna(operacao,valor)
 where b.pagamento is not null and perna.valor>0 and not exists(select from instalei_private.comprovantes_liquidacao_os r
   where r.contrato_id=b.contrato_id and r.operacao=perna.operacao)
 order by i.registrado_em,b.contrato_id,perna.operacao limit greatest(0,least(coalesce(p_limite,50),200))
$$;
create function public.confirmar_liquidacao_os(p_chave uuid,p_provedor text,p_conta text,p_pagamento text,p_operacao text,p_valor numeric,p_moeda text,p_comprovante text,p_confirmado_em timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare b instalei_private.cobrancas_protegidas_os%rowtype; i public.instrucoes_liquidacao_os%rowtype;
 r instalei_private.comprovantes_liquidacao_os%rowtype; repasse instalei_private.comprovantes_liquidacao_os%rowtype; devolucao instalei_private.comprovantes_liquidacao_os%rowtype;
begin
  if p_operacao is null or p_operacao not in ('repasse','devolucao') or p_moeda is distinct from 'BRL' or p_valor is null or p_valor<=0
    or coalesce(length(btrim(p_comprovante)),0) not between 1 and 160 or p_confirmado_em is null or not isfinite(p_confirmado_em)
    then raise exception 'Comprovante de liquidação incompleto.'; end if;
  perform 1 from public.ordens_servico o join public.contratacoes_os c on c.ordem_id=o.id where c.id=p_chave for update of o;
  select * into strict b from instalei_private.cobrancas_protegidas_os where contrato_id=p_chave for update;
  if b.pagamento is null or (b.provedor,b.conta,b.pagamento) is distinct from (p_provedor,p_conta,p_pagamento)
    then raise exception 'A referência recebida diverge da cobrança.'; end if;
  select * into r from instalei_private.comprovantes_liquidacao_os where contrato_id=p_chave and operacao=p_operacao;
  if found then
    if (r.valor,r.comprovante) is distinct from (p_valor,p_comprovante) then raise exception 'Concilie a divergência do comprovante.'; end if;
    return;
  end if;
  select f.* into strict i from public.instrucoes_liquidacao_os f join public.ordens_servico o on o.id=f.ordem_id and o.versao_etapa=f.versao
    join public.transacoes t on t.id=f.transacao_id and t.status='retido' and t.data_pagamento<=p_confirmado_em
    where f.transacao_id=p_chave and f.destino<>'revisao';
  if p_valor is distinct from (case when p_operacao='repasse' then i.valor_tecnico else i.valor_cliente end)
    then raise exception 'Valor diferente do autorizado para esta operação.'; end if;
  insert into instalei_private.comprovantes_liquidacao_os values(p_chave,p_operacao,p_provedor,p_comprovante,p_valor,p_confirmado_em);
  select * into repasse from instalei_private.comprovantes_liquidacao_os where contrato_id=p_chave and operacao='repasse';
  select * into devolucao from instalei_private.comprovantes_liquidacao_os where contrato_id=p_chave and operacao='devolucao';
  if (i.valor_tecnico=0 or repasse.contrato_id is not null) and (i.valor_cliente=0 or devolucao.contrato_id is not null) then
    update public.transacoes set status=case i.destino when 'repasse' then 'liberado' when 'devolucao' then 'estornado' else 'liquidado_com_taxa' end,
      data_liberacao=repasse.confirmado_em,repasse_provedor_id=case when repasse.contrato_id is not null then p_provedor||':'||repasse.comprovante end,
      repasse_confirmado_em=repasse.confirmado_em,estorno_provedor_id=case when devolucao.contrato_id is not null then p_provedor||':'||devolucao.comprovante end,
      estorno_confirmado_em=devolucao.confirmado_em where id=p_chave;
  end if;
end $$;
revoke all on function public.liquidacoes_pendentes_os(integer), public.confirmar_liquidacao_os(uuid,text,text,text,text,numeric,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.liquidacoes_pendentes_os(integer), public.confirmar_liquidacao_os(uuid,text,text,text,text,numeric,text,text,timestamptz) to service_role;

create function public.vincular_recebedor_protegido_os(p_tecnico uuid,p_provedor text,p_conta text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.tecnicos where id=p_tecnico and ativo) then raise exception 'Técnico indisponível.'; end if;
  insert into instalei_private.recebedores_os(tecnico_id,provedor,conta) values(p_tecnico,p_provedor,p_conta)
    on conflict(tecnico_id) do update set provedor=excluded.provedor,conta=excluded.conta;
end $$;
revoke all on function public.vincular_recebedor_protegido_os(uuid,text,text) from public,anon,authenticated;
grant execute on function public.vincular_recebedor_protegido_os(uuid,text,text) to service_role;

-- The provider may collect only on a prepared contract. Once selected, protection applies on every client.
create function instalei_private.exigir_custodia_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.contratacoes_os c where c.ordem_id=new.id and c.protecao_solicitada_em is not null
    and not exists(select from public.transacoes t where t.id=c.id and t.servico_id=c.ordem_id and t.status='retido' and t.valor_total=c.valor
      and t.cliente_id=c.cliente_id and t.tecnico_id=c.tecnico_id and t.data_pagamento is not null))
    then raise exception 'Aguarde a confirmação do pagamento protegido antes de iniciar a manutenção.'; end if;
  return new;
end $$;
revoke all on function instalei_private.exigir_custodia_os() from public,anon,authenticated;
create trigger exigir_custodia_contratada before update of status on public.ordens_servico for each row
  when(new.status in ('em_andamento','aguardando_aceite') and new.status is distinct from old.status)
  execute function instalei_private.exigir_custodia_os();
create or replace view public.rastreio_os with(security_invoker=true,security_barrier=true) as
select o.id,o.titulo,o.descricao,o.status,o.data_agendada,o.endereco_servico,o.valor_total,o.created_at,o.categoria,o.avaliacao,
       o.cliente_id,o.tecnico_id,o.versao_etapa,o.aceite_final_em,o.updated_at,o.data_conclusao,o.valor_servico,
       case when o.status='em_espera' then (select e.situacao from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao<>'em_espera' order by e.versao desc limit 1) end etapa_anterior,
       case when q.status='enviado' and q.data_validade<=now() then 'expirado' else q.status end cotacao,
       coalesce(f.situacao,case when c.protecao_solicitada_em is not null and o.status not in ('concluida','cancelada','encerrada_sem_pecas') then 'aguardando_custodia' else 'sem_pagamento' end) financeiro, f.valor_retido,f.valor_tecnico,f.valor_cliente,
       (select v.decisao from public.taxas_visita_os v where v.ordem_id=o.id and v.cliente_id=o.cliente_id and v.tecnico_id=o.tecnico_id order by v.proposta_em desc limit 1) taxa_decisao,
       exists(select from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao='em_diagnostico' and e.autor_id=o.tecnico_id) houve_chegada
from public.ordens_servico o
left join public.contratacoes_os c on c.ordem_id=o.id
left join lateral(select q.status,q.data_validade from public.orcamentos q where q.ordem_servico_id=o.id
  and q.cliente_id=o.cliente_id and q.tecnico_id=o.tecnico_id and q.status in ('aprovado','enviado','rejeitado')
  order by (q.status='aprovado') desc,q.created_at desc,q.id desc limit 1) q on true
left join lateral(select case when count(*) filter(where t.status in ('retido','pago','liberado','estornado','liquidado_com_taxa'))>1 then 'revisao'
  else (array_agg(case when t.status='retido' then coalesce(i.destino,'retido') else t.status end
    order by (t.status in ('retido','pago','liberado','estornado','liquidado_com_taxa')) desc,t.created_at desc,t.id))[1] end situacao,
  sum(t.valor_total) filter(where t.status='retido') valor_retido,case when count(i.transacao_id)=1 then max(i.valor_tecnico) end valor_tecnico,
       case when count(i.transacao_id)=1 then max(i.valor_cliente) end valor_cliente
  from public.transacoes t left join public.instrucoes_liquidacao_os i on i.transacao_id=t.id
  where t.servico_id=o.id and t.cliente_id=o.cliente_id and t.tecnico_id=o.tecnico_id) f on true;

create or replace view public.rastreio_eventos_os with(security_invoker=true,security_barrier=true) as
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
where q.status in ('enviado','aprovado','rejeitado','expirado')
union all
select q.ordem_servico_id,'orcamento_'||q.status,'cliente',null,coalesce(q.decidida_em,q.data_aprovacao),
       coalesce(q.decidida_em,q.data_aprovacao,q.updated_at,q.created_at),null,'3-'||q.id
from public.orcamentos q join public.ordens_servico o on o.id=q.ordem_servico_id and o.tecnico_id=q.tecnico_id and o.cliente_id=q.cliente_id
where q.status in ('aprovado','rejeitado')
union all
select f.ordem_id,'taxa_proposta','tecnico',f.descricao,f.proposta_em,f.proposta_em,null,'4-'||f.id from public.taxas_visita_os f
union all
select f.ordem_id,'taxa_'||f.decisao,'cliente',null,f.decidida_em,f.decidida_em,null,'5-'||f.id from public.taxas_visita_os f where f.decidida_em is not null
union all
select f.ordem_id,'taxa_realizada','tecnico',f.comprovacao,f.realizada_em,f.realizada_em,null,'6-'||f.id from public.taxas_visita_os f where f.realizada_em is not null
union all
select i.ordem_id,'financeiro_'||i.destino,'sistema',null,i.registrado_em,i.registrado_em,null,'7-'||i.transacao_id from public.instrucoes_liquidacao_os i
union all
select i.ordem_id,'financeiro_'||t.status,'sistema',null, greatest(t.repasse_confirmado_em,t.estorno_confirmado_em),
  greatest(t.repasse_confirmado_em,t.estorno_confirmado_em),null,'8-'||i.transacao_id from public.instrucoes_liquidacao_os i join public.transacoes t on t.id=i.transacao_id
where t.status in ('liberado','estornado','liquidado_com_taxa');
