-- Separate opt-in for a single charge already included in the service total.
create table public.taxas_visita_os (
  id uuid primary key default gen_random_uuid(),
  ordem_id uuid not null references public.ordens_servico on delete cascade,
  tecnico_id uuid not null, cliente_id uuid not null,
  tipo text not null check(tipo in ('visita','diagnostico')),
  valor numeric(10,2) not null check(valor>0 and valor<'Infinity'::numeric),
  descricao text not null, proposta_em timestamptz not null default clock_timestamp(),
  decisao text not null default 'pendente' check(decisao in ('pendente','aprovada','recusada')),
  decidida_em timestamptz, realizada_em timestamptz, comprovacao text
);
create unique index taxa_vigente_por_os on public.taxas_visita_os(ordem_id) where decisao in ('pendente','aprovada');
alter table public.taxas_visita_os enable row level security;
revoke all on public.taxas_visita_os from public,anon,authenticated;
grant select on public.taxas_visita_os to authenticated;
create policy "Participantes consultam a taxa da OS" on public.taxas_visita_os for select to authenticated
using ((select auth.uid()) in (cliente_id,tecnico_id) and exists(select from public.ordens_servico o
  where o.id=ordem_id and o.tecnico_id=taxas_visita_os.tecnico_id and o.cliente_id=taxas_visita_os.cliente_id));

create function instalei_private.taxa_avulsa_os(p_ordem uuid,p_acao text,p_taxa uuid,p_tipo text,p_valor numeric,p_descricao text)
returns void language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; f public.taxas_visita_os%rowtype; u uuid:=auth.uid();
  nota text:=nullif(btrim(p_descricao),''); chegada timestamptz;
begin
  select * into o from public.ordens_servico where id=p_ordem and u in(tecnico_id,cliente_id) for update;
  if not found or o.cliente_id is null or o.tecnico_id is null or o.cliente_id=o.tecnico_id then raise exception 'Chamado indisponível.'; end if;
  if o.status in ('cancelada','concluida','encerrada_sem_pecas','aguardando_aceite') then raise exception 'Esta etapa não permite alterar a taxa.'; end if;
  if p_acao='propor' then
    if u<>o.tecnico_id or p_tipo is null or p_tipo not in ('visita','diagnostico') or p_valor is null or
      p_valor not between 0.01 and 99999999.99 or p_valor<>round(p_valor,2) or coalesce(length(nota),0) not between 10 and 500 then
      raise exception 'Confira o tipo, o valor e a descrição da taxa.'; end if;
    if exists(select from public.orcamentos q where q.ordem_servico_id=o.id and q.status='aprovado' and q.valor_total<p_valor) then
      raise exception 'A taxa precisa caber no total do orçamento aprovado.'; end if;
    if exists(select from public.taxas_visita_os where ordem_id=o.id and decisao<>'recusada') then raise exception 'Já existe uma taxa em aberto ou aprovada neste chamado.'; end if;
    insert into public.taxas_visita_os(ordem_id,tecnico_id,cliente_id,tipo,valor,descricao) values(o.id,o.tecnico_id,o.cliente_id,p_tipo,p_valor,nota);
    return;
  end if;
  select * into f from public.taxas_visita_os where id=p_taxa and ordem_id=o.id;
  if not found then raise exception 'Esta proposta não está disponível.'; end if;
  select max(registrado_em) into chegada from public.etapas_ordem_servico where ordem_id=o.id and situacao='em_diagnostico' and autor_id=o.tecnico_id;
  if p_acao in ('aprovar','recusar') then
    if u<>o.cliente_id or f.decisao<>'pendente' then raise exception 'Somente o cliente pode decidir sobre uma taxa pendente.'; end if;
    if p_acao='aprovar' and exists(select from public.orcamentos q where q.ordem_servico_id=o.id and q.status='aprovado' and q.valor_total<f.valor)
      then raise exception 'A taxa excede o orçamento aprovado.'; end if;
    update public.taxas_visita_os set decisao=case when p_acao='aprovar' then 'aprovada' else 'recusada' end,decidida_em=clock_timestamp() where id=f.id;
    if p_acao='aprovar' and f.tipo='visita' and chegada is not null then
      update public.taxas_visita_os set realizada_em=chegada,comprovacao='Chegada registrada no chamado.' where id=f.id;
    end if;
  elsif p_acao='registrar' then
    if u<>o.tecnico_id or chegada is null or f.decisao<>'aprovada' or f.realizada_em is not null or coalesce(length(nota),0) not between 10 and 500 then
      raise exception 'Registre a chegada, confira o aceite da taxa e descreva a execução.'; end if;
    update public.taxas_visita_os set realizada_em=clock_timestamp(),comprovacao=nota where id=f.id;
  else raise exception 'Ação indisponível.'; end if;
end $$;
revoke all on function instalei_private.taxa_avulsa_os(uuid,text,uuid,text,numeric,text) from public,anon,authenticated;
grant execute on function instalei_private.taxa_avulsa_os(uuid,text,uuid,text,numeric,text) to authenticated;
create function public.taxa_avulsa_os(p_ordem uuid,p_acao text,p_taxa uuid default null,p_tipo text default null,p_valor numeric default null,p_descricao text default null)
returns void language sql security invoker set search_path='' as $$select instalei_private.taxa_avulsa_os(p_ordem,p_acao,p_taxa,p_tipo,p_valor,p_descricao)$$;
revoke all on function public.taxa_avulsa_os(uuid,text,uuid,text,numeric,text) from public,anon,authenticated;
grant execute on function public.taxa_avulsa_os(uuid,text,uuid,text,numeric,text) to authenticated;

create function instalei_private.comprovar_visita_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.taxas_visita_os set realizada_em=new.registrado_em,comprovacao='Chegada registrada no chamado.'
    where ordem_id=new.ordem_id and tecnico_id=new.autor_id and tipo='visita' and decisao='aprovada' and realizada_em is null;
  return new;
end $$;
revoke all on function instalei_private.comprovar_visita_os() from public,anon,authenticated;
create trigger registrar_taxa_na_chegada after insert on public.etapas_ordem_servico for each row
  when(new.situacao='em_diagnostico') execute function instalei_private.comprovar_visita_os();

create function instalei_private.conferir_taxa_no_orcamento() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform id from public.ordens_servico where id=new.ordem_servico_id for update;
  if exists(select from public.taxas_visita_os where ordem_id=new.ordem_servico_id and decisao='aprovada' and valor>new.valor_total)
    then raise exception 'O total deve incluir a taxa já aprovada pelo cliente.'; end if;
  return new;
end $$;
revoke all on function instalei_private.conferir_taxa_no_orcamento() from public,anon,authenticated;
create trigger conferir_taxa_no_orcamento before insert or update of status on public.orcamentos for each row
  when (new.status in ('enviado','aprovado')) execute function instalei_private.conferir_taxa_no_orcamento();

create function instalei_private.avisar_taxa_os() returns trigger language plpgsql security definer set search_path='' as $$
declare evento text; titulo text; papel text;
begin
  if tg_op='INSERT' then evento:='taxa_proposta';titulo:='Taxa de visita ou diagnóstico para sua aprovação';papel:='cliente';
  elsif new.decisao is distinct from old.decisao then evento:='taxa_'||new.decisao;
    titulo:=case new.decisao when 'aprovada' then 'O cliente aprovou a taxa separadamente' else 'O cliente recusou a taxa' end;papel:='tecnico';
  elsif old.realizada_em is null and new.realizada_em is not null then evento:='taxa_realizada';titulo:='Execução da visita ou diagnóstico registrada';papel:='cliente';
  else return new; end if;
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo)
    values(case when papel='cliente' then new.cliente_id else new.tecnico_id end,papel,new.ordem_id,evento,evento||':'||new.id,titulo)
    on conflict on constraint aviso_os_evento_unico do nothing;
  return new;
end $$;
revoke all on function instalei_private.avisar_taxa_os() from public,anon,authenticated;
create trigger avisar_taxa_os after insert or update on public.taxas_visita_os for each row execute function instalei_private.avisar_taxa_os();

alter table public.instrucoes_liquidacao_os drop constraint instrucoes_liquidacao_os_destino_check,
  add constraint instrucoes_liquidacao_os_destino_check check(destino in ('repasse','devolucao','devolucao_com_taxa','revisao')),
  add column valor_tecnico numeric(12,2),add column valor_cliente numeric(12,2),add column taxa_id uuid references public.taxas_visita_os;
update public.instrucoes_liquidacao_os set valor_tecnico=case destino when 'repasse' then total else 0 end,
  valor_cliente=case destino when 'devolucao' then total else 0 end where destino<>'revisao';
alter table public.instrucoes_liquidacao_os add constraint divisao_da_os check (
  (destino='revisao' and valor_tecnico is null and valor_cliente is null) or
  (destino<>'revisao' and valor_tecnico is not null and valor_cliente is not null and valor_tecnico>=0 and valor_cliente>=0 and valor_tecnico+valor_cliente=total));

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
    if not disputado and t.data_pagamento is not null and coalesce(t.mercadopago_payment_id,'')~'^[0-9]{1,24}$' then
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
alter table public.transacoes add column repasse_provedor_id text,add column repasse_confirmado_em timestamptz;
alter table public.transacoes drop constraint transacoes_status_check,add constraint transacoes_status_check
  check(status in ('retido','pago','pendente','liberado','falhado','cancelado','estornado','liquidado_com_taxa'));
create unique index os_repasse_externo_unico on public.transacoes(repasse_provedor_id) where repasse_provedor_id is not null;
create or replace function instalei_private.validar_destino_os() returns trigger language plpgsql set search_path='' as $$
declare i public.instrucoes_liquidacao_os%rowtype; esperado text;
begin
  if tg_op='UPDATE' and old.status in ('liberado','estornado','liquidado_com_taxa') then
    if (to_jsonb(new)-'updated_at') is distinct from (to_jsonb(old)-'updated_at')
      then raise exception 'A liquidação confirmada faz parte do histórico.'; end if;
    return new;
  end if;
  if new.status not in ('liberado','estornado','liquidado_com_taxa') then return new; end if;
  if tg_op='INSERT' then raise exception 'A liquidação exige pagamento retido.'; end if;
  esperado:=case new.status when 'liberado' then 'repasse' when 'estornado' then 'devolucao' else 'devolucao_com_taxa' end;
  select f.* into i from public.instrucoes_liquidacao_os f join public.ordens_servico o on o.id=f.ordem_id
    where f.transacao_id=new.id and f.ordem_id=new.servico_id and f.total=new.valor_total and f.versao=o.versao_etapa
      and o.cliente_id=new.cliente_id and o.tecnico_id=new.tecnico_id;
  if i.destino is distinct from esperado or old.status<>'retido' or
    (new.servico_id,new.cliente_id,new.tecnico_id,new.valor_total,new.mercadopago_payment_id,new.data_pagamento) is distinct from
    (old.servico_id,old.cliente_id,old.tecnico_id,old.valor_total,old.mercadopago_payment_id,old.data_pagamento)
    then raise exception 'Esta liquidação exige uma decisão financeira correspondente ao chamado.'; end if;
  if i.valor_cliente>0 and (nullif(btrim(new.estorno_provedor_id),'') is null or new.estorno_confirmado_em is null) then
    raise exception 'A devolução exige confirmação do provedor.'; end if;
  if i.valor_tecnico>0 and (nullif(btrim(new.repasse_provedor_id),'') is null or new.repasse_confirmado_em is null) then
    raise exception 'O repasse exige confirmação do provedor.'; end if;
  return new;
end $$;
select instalei_private.preparar_destino_os(o.id) from public.ordens_servico o where o.status in ('concluida','cancelada','encerrada_sem_pecas')
  and exists(select from public.transacoes t where t.servico_id=o.id and t.status='retido');
create or replace view public.rastreio_os with(security_invoker=true,security_barrier=true) as
select o.id,o.titulo,o.descricao,o.status,o.data_agendada,o.endereco_servico,o.valor_total,o.created_at,o.categoria,o.avaliacao,
       o.cliente_id,o.tecnico_id,o.versao_etapa,o.aceite_final_em,o.updated_at,o.data_conclusao,o.valor_servico,
       case when o.status='em_espera' then (select e.situacao from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao<>'em_espera' order by e.versao desc limit 1) end etapa_anterior,
       case when q.status='enviado' and q.data_validade<=now() then 'expirado' else q.status end cotacao,
       coalesce(f.situacao,'sem_pagamento') financeiro, f.valor_retido,f.valor_tecnico,f.valor_cliente,
       (select v.decisao from public.taxas_visita_os v where v.ordem_id=o.id and v.cliente_id=o.cliente_id and v.tecnico_id=o.tecnico_id order by v.proposta_em desc limit 1) taxa_decisao,
       exists(select from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao='em_diagnostico' and e.autor_id=o.tecnico_id) houve_chegada
from public.ordens_servico o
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
where q.status in ('enviado','aprovado','rejeitado')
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
