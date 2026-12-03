-- NULL options identify historical quotes, whose deposit terms are unknown.
alter table public.orcamentos
  add column formas_propostas integer[],
  add column pct_entrada_deslocamento smallint,
  add column pct_entrada_mao_obra smallint,
  add column pct_entrada_pecas smallint,
  add column entrada_proposta numeric(10,2) generated always as (
    round(valor_deslocamento * pct_entrada_deslocamento / 100,2) +
    round(valor_total_mao_obra * pct_entrada_mao_obra / 100,2) +
    round(valor_total_pecas * pct_entrada_pecas / 100,2)
  ) stored,
  add constraint composicao_proposta_os check (case when formas_propostas is null then
    num_nonnulls(pct_entrada_deslocamento,pct_entrada_mao_obra,pct_entrada_pecas)=0
  else coalesce(
    ordem_servico_id is not null and array_ndims(formas_propostas)=1 and cardinality(formas_propostas) between 1 and 13
    and array_position(formas_propostas,null) is null
    and formas_propostas <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12]
    and pct_entrada_deslocamento between 0 and 100 and pct_entrada_mao_obra between 0 and 100
    and pct_entrada_pecas between 0 and 100 and valor_deslocamento>=0 and valor_total_mao_obra>=0 and valor_total_pecas>=0
    and valor_total between 0.01 and 99999999.99 and valor_total=valor_deslocamento+valor_total_mao_obra+valor_total_pecas
    and (case when valor_total>entrada_proposta then valor_total-entrada_proposta else valor_total end)*100 >= all(formas_propostas),false)
  end);

-- 0 = Pix. A positive value is the exact number of card installments on the selected charge.
-- For split deposits, entrance is paid with Pix and the choice is applied to the remaining balance.
create table public.aceites_pagamento_os (
  orcamento_id uuid primary key references public.orcamentos,
  cliente_id uuid not null, tecnico_id uuid not null,
  forma integer not null check(forma between 0 and 12),
  entrada numeric(10,2) not null check(entrada>=0), saldo numeric(10,2) not null check(saldo>=0),
  registrado_em timestamptz not null default clock_timestamp()
);
alter table public.aceites_pagamento_os enable row level security;
revoke all on public.aceites_pagamento_os from public,anon,authenticated;
grant select on public.aceites_pagamento_os to authenticated;
create policy participantes_consultam_condicao on public.aceites_pagamento_os for select to authenticated
  using ((select auth.uid()) in (cliente_id,tecnico_id));

create function public.aceitar_condicoes_os(p_orcamento uuid,p_forma integer) returns void
language plpgsql security definer set search_path='' as $$
declare q public.orcamentos%rowtype;
begin
  select * into strict q from public.orcamentos where id=p_orcamento and cliente_id=(select auth.uid()) for update;
  if q.status='aprovado' and exists(select from public.aceites_pagamento_os where orcamento_id=q.id and forma=p_forma) then return; end if;
  if q.status is distinct from 'enviado' or q.formas_propostas is null or q.cliente_id=q.tecnico_id
    or p_forma is null or not(p_forma=any(q.formas_propostas)) or q.data_validade<=now() then
    raise exception 'Confira a validade e selecione uma das condições oferecidas.'; end if;
  insert into public.aceites_pagamento_os(orcamento_id,cliente_id,tecnico_id,forma,entrada,saldo)
    values(q.id,q.cliente_id,q.tecnico_id,p_forma,q.entrada_proposta,q.valor_total-q.entrada_proposta);
  update public.orcamentos set status='aprovado',data_aprovacao=now() where id=q.id;
end $$;
revoke all on function public.aceitar_condicoes_os(uuid,integer) from public,anon,authenticated;
grant execute on function public.aceitar_condicoes_os(uuid,integer) to authenticated;

create function instalei_private.verificar_aceite_condicoes_os() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.aceites_pagamento_os a where a.orcamento_id=new.id and a.forma=any(new.formas_propostas)) then
    raise exception 'Escolha e confirme a forma de pagamento antes de contratar.'; end if;
  return new;
end $$;
revoke all on function instalei_private.verificar_aceite_condicoes_os() from public,anon,authenticated;
create trigger verificar_aceite_condicoes before insert or update of status on public.orcamentos for each row
  when(new.status='aprovado' and new.formas_propostas is not null) execute function instalei_private.verificar_aceite_condicoes_os();

-- The historic contrato_id is also the stable external charge key. New stages get independent keys.
alter table instalei_private.cobrancas_protegidas_os drop constraint cobrancas_protegidas_os_contrato_id_fkey,
  add column contratacao_id uuid references public.contratacoes_os,
  add column contrato_vinculado uuid generated always as (coalesce(contratacao_id,contrato_id)) stored references public.contratacoes_os,
  add column etapa text, add column valor_etapa numeric(10,2), add column forma integer,
  add constraint etapa_cobranca_os check (
    (contratacao_id is null and etapa is null and valor_etapa is null and forma is null)
    or (contratacao_id is not null and etapa is not null and etapa in ('entrada','saldo')
      and valor_etapa is not null and valor_etapa>0 and forma is not null and forma between 0 and 12)),
  add constraint uma_cobranca_por_etapa unique(contratacao_id,etapa);

alter table public.transacoes add column etapa_contratada text check(etapa_contratada in ('entrada','saldo'));
create unique index transacao_da_etapa_os on public.transacoes(servico_id,etapa_contratada) where etapa_contratada is not null;

-- Preserve legacy referential integrity after splitting a contract into multiple external charge keys.
create function instalei_private.verificar_chave_cobranca_os() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.contratacao_id is null and not exists(select from public.contratacoes_os c
    where c.id=new.contrato_id and not exists(select from public.aceites_pagamento_os where orcamento_id=c.orcamento_id))
    then raise exception 'Esta contratação exige o checkout por etapas e pela forma aprovada.'; end if;
  return new;
end $$;
revoke all on function instalei_private.verificar_chave_cobranca_os() from public,anon,authenticated;
create trigger exigir_checkout_negociado before insert on instalei_private.cobrancas_protegidas_os for each row
  execute function instalei_private.verificar_chave_cobranca_os();

create function public.preparar_etapa_pagamento_os(p_ordem uuid,p_cliente uuid,p_etapa text)
returns table(chave uuid, valor numeric, forma integer, provedor text, conta text)
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; c public.contratacoes_os%rowtype; a public.aceites_pagamento_os%rowtype;
  montante numeric; modalidade integer;
begin
  select * into strict o from public.ordens_servico where id=p_ordem and cliente_id=p_cliente for update;
  select * into strict c from public.contratacoes_os where ordem_id=o.id and cliente_id=o.cliente_id and tecnico_id=o.tecnico_id;
  select * into strict a from public.aceites_pagamento_os where orcamento_id=c.orcamento_id;
  if p_etapa='entrada' and o.status not in ('cancelada','encerrada_sem_pecas','concluida','aguardando_aceite','contestada') then
    montante:=a.entrada;modalidade:=case when a.saldo>0 then 0 else a.forma end;
  elsif p_etapa='saldo' and o.status='concluida' and o.aceite_final_em is not null then
    if a.entrada>0 and not exists(select from instalei_private.cobrancas_protegidas_os b join public.transacoes t on t.id=b.contrato_id
      where b.contratacao_id=c.id and b.etapa='entrada' and t.status='retido' and b.pagamento is not null) and
      not exists(select from instalei_private.cobrancas_protegidas_os b where b.contratacao_id=c.id and b.etapa='saldo' and b.pagamento is not null) then
      raise exception 'A entrada contratada precisa estar confirmada.'; end if;
    montante:=a.saldo;modalidade:=a.forma;
  else raise exception 'A etapa de cobrança ainda não está disponível.'; end if;
  if montante<=0 then raise exception 'Não há valor previsto para esta etapa.'; end if;
  if exists(select from public.transacoes t where t.servico_id=o.id and t.status not in ('falhado','cancelado')
    and not exists(select from instalei_private.cobrancas_protegidas_os b where b.contrato_id=t.id and b.contratacao_id=c.id))
    then raise exception 'Há outro pagamento para conciliar neste chamado.'; end if;
  insert into instalei_private.cobrancas_protegidas_os(contrato_id,contratacao_id,etapa,valor_etapa,forma,provedor,conta)
    select gen_random_uuid(),c.id,p_etapa,montante,modalidade,r.provedor,r.conta from instalei_private.recebedores_os r where r.tecnico_id=c.tecnico_id
      and not exists(select from instalei_private.cobrancas_protegidas_os b where b.contratacao_id=c.id and (b.provedor,b.conta)<>(r.provedor,r.conta))
    on conflict on constraint uma_cobranca_por_etapa do nothing;
  return query select b.contrato_id,b.valor_etapa,b.forma,b.provedor,b.conta from instalei_private.cobrancas_protegidas_os b
    where b.contratacao_id=c.id and b.etapa=p_etapa;
  if not found then raise exception 'Recebedor protegido indisponível para esta contratação.'; end if;
  update public.contratacoes_os set protecao_solicitada_em=coalesce(protecao_solicitada_em,clock_timestamp()) where id=c.id;
end $$;
revoke all on function public.preparar_etapa_pagamento_os(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.preparar_etapa_pagamento_os(uuid,uuid,text) to service_role;

create function public.conciliar_etapa_pagamento_os(p_chave uuid,p_provedor text,p_conta text,p_pagamento text,p_valor numeric,
  p_moeda text,p_meio text,p_parcelas integer,p_recebido_em timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare b instalei_private.cobrancas_protegidas_os%rowtype; c public.contratacoes_os%rowtype;
begin
  select k.* into strict c from public.contratacoes_os k join instalei_private.cobrancas_protegidas_os stage
    on stage.contratacao_id=k.id where stage.contrato_id=p_chave;
  perform 1 from public.ordens_servico where id=c.ordem_id for update;
  select * into strict b from instalei_private.cobrancas_protegidas_os where contrato_id=p_chave for update;
  if (p_provedor,p_conta,p_valor,p_moeda,p_meio,p_parcelas) is distinct from
    (b.provedor,b.conta,b.valor_etapa,'BRL'::text,case when b.forma=0 then 'pix' else 'cartao_credito' end,greatest(1,b.forma))
    or coalesce(length(btrim(p_pagamento)),0) not between 1 and 160 or p_recebido_em is null
    or not isfinite(p_recebido_em) or p_recebido_em<c.aprovada_em then raise exception 'O comprovante diverge da etapa contratada.'; end if;
  if b.pagamento=p_pagamento then return; end if;
  if b.pagamento is not null then raise exception 'Já existe um recebimento para esta etapa.'; end if;
  update instalei_private.cobrancas_protegidas_os set pagamento=p_pagamento where contrato_id=p_chave;
  insert into public.transacoes(id,servico_id,cliente_id,tecnico_id,valor_total,status,meio_pagamento,data_pagamento,etapa_contratada)
    values(p_chave,c.ordem_id,c.cliente_id,c.tecnico_id,p_valor,'retido',p_meio,p_recebido_em,b.etapa);
end $$;
revoke all on function public.conciliar_etapa_pagamento_os(uuid,text,text,text,numeric,text,text,integer,timestamptz) from public,anon,authenticated;
grant execute on function public.conciliar_etapa_pagamento_os(uuid,text,text,text,numeric,text,text,integer,timestamptz) to service_role;

alter table public.taxas_visita_os add column confirmada_cliente_em timestamptz;
create function public.confirmar_execucao_taxa_os(p_taxa uuid) returns void
language plpgsql security definer set search_path='' as $$
declare f public.taxas_visita_os%rowtype;
begin
  select * into strict f from public.taxas_visita_os where id=p_taxa and cliente_id=(select auth.uid());
  perform 1 from public.ordens_servico where id=f.ordem_id for update;
  if f.decisao<>'aprovada' or f.realizada_em is null or f.cliente_id=f.tecnico_id then raise exception 'A execução precisa estar registrada.'; end if;
  if exists(select from public.faltas_tecnicas_os where ordem_id=f.ordem_id and situacao<>'improcedente')
    then raise exception 'O comparecimento já está em análise.'; end if;
  update public.taxas_visita_os set confirmada_cliente_em=clock_timestamp() where id=f.id and confirmada_cliente_em is null;
  if found then perform instalei_private.preparar_destino_os(f.ordem_id); end if;
end $$;
revoke all on function public.confirmar_execucao_taxa_os(uuid) from public,anon,authenticated;
grant execute on function public.confirmar_execucao_taxa_os(uuid) to authenticated;

create table public.faltas_tecnicas_os (
  ordem_id uuid primary key references public.ordens_servico,
  cliente_id uuid not null, tecnico_id uuid not null, relato text not null,
  situacao text not null check(situacao in ('em_analise','confirmada','improcedente')),
  registrada_em timestamptz not null default clock_timestamp(), decisao text, decidida_em timestamptz, revisor_id uuid
);
alter table public.faltas_tecnicas_os enable row level security;
revoke all on public.faltas_tecnicas_os from public,anon,authenticated;
grant select on public.faltas_tecnicas_os to authenticated;
create policy participantes_consultam_falta on public.faltas_tecnicas_os for select to authenticated using ((select auth.uid()) in(cliente_id,tecnico_id));

create function public.informar_ausencia_os(p_ordem uuid,p_relato text) returns void
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; contradicao boolean; motivo text:=btrim(p_relato);
begin
  select * into strict o from public.ordens_servico where id=p_ordem and cliente_id=(select auth.uid()) and tecnico_id<>cliente_id for update;
  if exists(select from public.faltas_tecnicas_os where ordem_id=o.id) then return; end if;
  if coalesce(length(motivo),0) not between 10 and 1500 or o.status='concluida' or o.aceite_final_em is not null
    or not exists(select from public.contratacoes_os where ordem_id=o.id)
    or exists(select from public.transacoes where servico_id=o.id and status in ('liberado','liquidado_com_taxa','estornado'))
    or exists(select from instalei_private.comprovantes_liquidacao_os r join instalei_private.cobrancas_protegidas_os b on b.contrato_id=r.contrato_id join public.contratacoes_os c on c.id=coalesce(b.contratacao_id,b.contrato_id) where c.ordem_id=o.id)
    then raise exception 'Esta ocorrência exige um chamado contratado, sem liquidação, e um relato de 10 a 1.500 caracteres.'; end if;
  select exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao in ('em_diagnostico','em_andamento','aguardando_aceite')) into contradicao;
  if not contradicao and (o.data_agendada is null or o.data_agendada>now()) then
    raise exception 'Aguarde o horário combinado ou use o cancelamento antes da visita.'; end if;
  insert into public.faltas_tecnicas_os(ordem_id,cliente_id,tecnico_id,relato,situacao,decisao,decidida_em)
    values(o.id,o.cliente_id,o.tecnico_id,motivo,case when contradicao then 'em_analise' else 'confirmada' end,
      case when not contradicao then 'Horário da visita passou sem registro de atendimento.' end,case when not contradicao then now() end);
  if o.status='aguardando_aceite' then
    o.versao_etapa:=instalei_private.registrar_etapa_os(o.id,o.versao_etapa,'contestada',motivo,null); end if;
  if o.status not in ('cancelada','encerrada_sem_pecas') then
    perform instalei_private.registrar_etapa_os(o.id,o.versao_etapa,'cancelada',motivo,null); end if;
  perform instalei_private.preparar_destino_os(o.id);
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo)
    values(o.tecnico_id,'tecnico',o.id,'ausencia_informada','ausencia:'||o.id,'O cliente informou que o técnico não compareceu');
end $$;
revoke all on function public.informar_ausencia_os(uuid,text) from public,anon,authenticated;
grant execute on function public.informar_ausencia_os(uuid,text) to authenticated;

-- A reviewer may resolve contradictory attendance evidence. Neither party can adjudicate their own claim.
create function public.revisar_ausencia_os(p_ordem uuid,p_confirmada boolean,p_parecer text) returns void
language plpgsql security definer set search_path='' as $$
declare f public.faltas_tecnicas_os%rowtype;
begin
  perform 1 from public.ordens_servico where id=p_ordem for update;
  select * into strict f from public.faltas_tecnicas_os where ordem_id=p_ordem for update;
  if f.situacao<>'em_analise' or p_confirmada is null or coalesce(length(btrim(p_parecer)),0) not between 10 and 1500 then
    raise exception 'Confira a ocorrência aberta e registre a justificativa.'; end if;
  update public.faltas_tecnicas_os set situacao=case when p_confirmada then 'confirmada' else 'improcedente' end,
    decisao=btrim(p_parecer),decidida_em=clock_timestamp(),revisor_id=auth.uid() where ordem_id=p_ordem;
  perform instalei_private.preparar_destino_os(p_ordem);
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo)
    values(f.cliente_id,'cliente',f.ordem_id,'ausencia_revisada','revisao-ausencia:'||f.ordem_id,'A análise de comparecimento foi concluída'),
          (f.tecnico_id,'tecnico',f.ordem_id,'ausencia_revisada','revisao-ausencia:'||f.ordem_id,'A análise de comparecimento foi concluída');
end $$;
revoke all on function public.revisar_ausencia_os(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.revisar_ausencia_os(uuid,boolean,text) to service_role;

create or replace function instalei_private.preparar_destino_os(p_ordem uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; t public.transacoes%rowtype; taxa public.taxas_visita_os%rowtype;
  destino text; repasse numeric; disputado boolean; falta text; total_recebido numeric;
begin
  select * into o from public.ordens_servico where id=p_ordem for update;
  if not found or o.status not in ('concluida','cancelada','encerrada_sem_pecas') then return; end if;
  select * into taxa from public.taxas_visita_os f where f.ordem_id=o.id and f.cliente_id=o.cliente_id and f.tecnico_id=o.tecnico_id
    and f.decisao='aprovada' and f.decidida_em is not null and f.realizada_em is not null;
  select situacao into falta from public.faltas_tecnicas_os where ordem_id=o.id;
  select count(*)>1 and not bool_and(exists(select from instalei_private.cobrancas_protegidas_os b join public.contratacoes_os c
    on c.id=b.contratacao_id where c.ordem_id=o.id and b.contrato_id=tx.id and b.valor_etapa=tx.valor_total and b.pagamento is not null)),
    coalesce(sum(tx.valor_total),0) into disputado,total_recebido from public.transacoes tx
    where tx.servico_id=o.id and tx.status in ('retido','pago','liberado','estornado','liquidado_com_taxa');
  for t in select * from public.transacoes where servico_id=o.id and cliente_id=o.cliente_id and tecnico_id=o.tecnico_id
    and status='retido' and valor_total>0 and valor_total<'Infinity'::numeric loop
    if o.status='concluida' and t.etapa_contratada='entrada' and total_recebido<o.valor_total and not disputado then
      continue;
    end if;
    destino:='revisao'; repasse:=null;
    if not disputado and t.data_pagamento is not null and instalei_private.custodia_identificada_os(t.id,t.mercadopago_payment_id) then
      if falta='em_analise' then
        destino:='revisao';
      elsif falta='confirmada' then
        destino:='devolucao';repasse:=0;
      elsif o.status='concluida' and o.aceite_final_em is not null and total_recebido=o.valor_total
        and exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='aguardando_aceite' and autor_id=o.tecnico_id)
        and exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='concluida' and autor_id=o.cliente_id)
      then destino:='repasse';repasse:=t.valor_total;
      elsif (o.status='encerrada_sem_pecas' or (o.status='cancelada' and falta='improcedente'))
        and (taxa.id is null or taxa.confirmada_cliente_em is not null) then
        repasse:=least(coalesce(taxa.valor,0),t.valor_total);destino:=case when repasse>0 then 'devolucao_com_taxa' else 'devolucao' end;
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


create or replace function public.check_quote_decision() returns trigger language plpgsql set search_path='' as $$
begin
  if current_user not in ('authenticated','anon') then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if tg_op='DELETE' then
    if old.status <> 'rascunho' then raise exception 'A proposta enviada faz parte do histórico.'; end if;
    return old;
  end if;
  if new.ordem_servico_id is not null and not exists(select 1 from public.ordens_servico o
    where o.id=new.ordem_servico_id and o.cliente_id=new.cliente_id and o.tecnico_id=new.tecnico_id)
    then raise exception 'O orçamento precisa corresponder ao atendimento.'; end if;
  if tg_op='UPDATE' and old.status='enviado' and auth.uid()=old.cliente_id then
    if new.status not in ('aprovado','rejeitado') or (old.data_validade is not null and old.data_validade<=now())
      or (to_jsonb(new)-array['status','updated_at','entrada_proposta']) is distinct from (to_jsonb(old)-array['status','updated_at','entrada_proposta'])
      then raise exception 'Esta proposta não está disponível para decisão.'; end if;
    new.data_aprovacao:=case when new.status='aprovado' then now() else null end;
    return new;
  end if;
  if tg_op='UPDATE' and (old.status<>'rascunho' or old.tecnico_id is distinct from new.tecnico_id)
    then raise exception 'A proposta enviada está fechada para edição.'; end if;
  if auth.uid() is distinct from new.tecnico_id or new.status not in ('rascunho','enviado') or new.data_aprovacao is not null
    or (new.status='enviado' and (new.ordem_servico_id is null or new.cliente_id is null or new.cliente_id=new.tecnico_id
      or new.valor_total is null or new.valor_total<=0 or new.valor_total='NaN'::numeric))
    then raise exception 'Confira o destinatário e o valor do orçamento.'; end if;
  return new;
end $$;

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
         and (o.valor_total=new.valor_total or exists(select from instalei_private.cobrancas_protegidas_os b join public.contratacoes_os c on c.id=b.contratacao_id
           where b.contrato_id=new.id and c.ordem_id=o.id and b.valor_etapa=new.valor_total))) then return new; end if;
  end if;
  raise exception 'O repasse exige o aceite final e um pagamento retido e identificado para esta OS.';
end $$;

create or replace function public.confirmar_liquidacao_os(p_chave uuid,p_provedor text,p_conta text,p_pagamento text,p_operacao text,p_valor numeric,p_moeda text,p_comprovante text,p_confirmado_em timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare b instalei_private.cobrancas_protegidas_os%rowtype; i public.instrucoes_liquidacao_os%rowtype;
 r instalei_private.comprovantes_liquidacao_os%rowtype; repasse instalei_private.comprovantes_liquidacao_os%rowtype; devolucao instalei_private.comprovantes_liquidacao_os%rowtype;
begin
  if p_operacao is null or p_operacao not in ('repasse','devolucao') or p_moeda is distinct from 'BRL' or p_valor is null or p_valor<=0
    or coalesce(length(btrim(p_comprovante)),0) not between 1 and 160 or p_confirmado_em is null or not isfinite(p_confirmado_em)
    then raise exception 'Comprovante de liquidação incompleto.'; end if;
  perform 1 from public.ordens_servico o join public.contratacoes_os c on c.ordem_id=o.id join instalei_private.cobrancas_protegidas_os k on c.id=coalesce(k.contratacao_id,k.contrato_id) where k.contrato_id=p_chave for update of o;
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

create or replace function instalei_private.exigir_custodia_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.contratacoes_os c where c.ordem_id=new.id and c.protecao_solicitada_em is not null
    and not exists(select from public.aceites_pagamento_os a where a.orcamento_id=c.orcamento_id and (a.entrada=0 or exists(
      select from instalei_private.cobrancas_protegidas_os b join public.transacoes t on t.id=b.contrato_id where b.contratacao_id=c.id
        and b.etapa='entrada' and b.pagamento is not null and t.status='retido' and t.valor_total=a.entrada)))
    and not exists(select from public.transacoes t where t.id=c.id and t.servico_id=c.ordem_id and t.status='retido' and t.valor_total=c.valor
      and t.cliente_id=c.cliente_id and t.tecnico_id=c.tecnico_id and t.data_pagamento is not null))
    then raise exception 'Aguarde a confirmação do pagamento protegido antes de iniciar a manutenção.'; end if;
  return new;
end $$;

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


create function public.analisar_comparecimento_os(p_ordem uuid,p_confirmada boolean,p_parecer text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if (select public.instalei_account_role()) is distinct from 'admin' or not exists(select from public.faltas_tecnicas_os
    where ordem_id=p_ordem and (select auth.uid()) not in (cliente_id,tecnico_id)) then raise exception 'Revisão restrita à equipe independente.'; end if;
  perform public.revisar_ausencia_os(p_ordem,p_confirmada,p_parecer);
end $$;
revoke all on function public.analisar_comparecimento_os(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.analisar_comparecimento_os(uuid,boolean,text) to authenticated;

create function public.ocorrencias_comparecimento_os() returns table(ordem_id uuid,titulo text,relato text,registrada_em timestamptz,
  agendamento timestamptz,historico jsonb)
language sql stable security definer set search_path='' as $$
  select f.ordem_id,o.titulo,f.relato,f.registrada_em,o.data_agendada,
    coalesce((select jsonb_agg(jsonb_build_object('etapa',e.situacao,'papel',e.autor_tipo,'em',e.registrado_em,'relato',e.relato) order by e.versao)
      from public.etapas_ordem_servico e where e.ordem_id=o.id),'[]'::jsonb)
  from public.faltas_tecnicas_os f join public.ordens_servico o on o.id=f.ordem_id
  where (select public.instalei_account_role())='admin' and (select auth.uid()) not in(f.cliente_id,f.tecnico_id)
    and f.situacao='em_analise' order by f.registrada_em
$$;
revoke all on function public.ocorrencias_comparecimento_os() from public,anon,authenticated;
grant execute on function public.ocorrencias_comparecimento_os() to authenticated;

-- A customer may record a negotiated price for the professional to quote. It cannot create a contract.
create table public.sugestoes_orcamento_os (
  id uuid primary key default gen_random_uuid(), ordem_id uuid not null references public.ordens_servico,
  cliente_id uuid not null, tecnico_id uuid not null, orcamento_anterior uuid references public.orcamentos,
  valor numeric(10,2) not null check(valor between 0.01 and 99999999.99), observacao text not null,
  criada_em timestamptz not null default clock_timestamp()
);
create index sugestao_recente_os on public.sugestoes_orcamento_os(ordem_id,criada_em desc);
alter table public.sugestoes_orcamento_os enable row level security;
revoke all on public.sugestoes_orcamento_os from public,anon,authenticated;
grant select on public.sugestoes_orcamento_os to authenticated;
create policy participantes_consultam_sugestao on public.sugestoes_orcamento_os for select to authenticated
  using ((select auth.uid()) in (cliente_id,tecnico_id));
create function public.sugerir_valor_os(p_ordem uuid,p_orcamento uuid,p_valor numeric,p_observacao text) returns void
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; q public.orcamentos%rowtype; anterior public.sugestoes_orcamento_os%rowtype; chave uuid;
begin
  select * into strict o from public.ordens_servico where id=p_ordem and cliente_id=(select auth.uid()) and tecnico_id<>cliente_id for update;
  if exists(select from public.contratacoes_os where ordem_id=o.id) or o.status in ('aguardando_aceite','concluida','contestada','cancelada','encerrada_sem_pecas')
    or p_valor is null or p_valor not between 0.01 and 99999999.99 or p_valor<>round(p_valor,2) or coalesce(length(btrim(p_observacao)),0)>500
    then raise exception 'O valor só pode ser proposto antes da contratação.'; end if;
  select * into q from public.orcamentos where ordem_servico_id=o.id and cliente_id=o.cliente_id and tecnico_id=o.tecnico_id
    and status='enviado' and (data_validade is null or data_validade>now()) for update;
  select * into anterior from public.sugestoes_orcamento_os where ordem_id=o.id and tecnico_id=o.tecnico_id order by criada_em desc limit 1;
  if q.id is null and anterior.id is not null and anterior.orcamento_anterior is not distinct from p_orcamento
    and anterior.valor=p_valor and anterior.observacao=coalesce(btrim(p_observacao),'') then return; end if;
  if q.id is distinct from p_orcamento then raise exception 'O orçamento mudou. Confira a proposta atual.'; end if;
  if q.id is not null then update public.orcamentos set status='rejeitado' where id=q.id; end if;
  insert into public.sugestoes_orcamento_os(ordem_id,cliente_id,tecnico_id,orcamento_anterior,valor,observacao)
    values(o.id,o.cliente_id,o.tecnico_id,q.id,p_valor,coalesce(btrim(p_observacao),'')) returning id into chave;
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo)
    values(o.tecnico_id,'tecnico',o.id,'valor_sugerido','sugestao:'||chave,'O cliente informou um valor para o orçamento');
end $$;
revoke all on function public.sugerir_valor_os(uuid,uuid,numeric,text) from public,anon,authenticated;
grant execute on function public.sugerir_valor_os(uuid,uuid,numeric,text) to authenticated;
