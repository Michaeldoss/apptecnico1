-- Financial ledgers are written by server operations. The authenticated reader still uses RLS.
revoke all privileges on public.transacoes, public.pagamentos_assinatura, public.planos_contratados,
  public.tecnico_pagamento_config from public, anon, authenticated;
grant select on public.transacoes, public.pagamentos_assinatura, public.planos_contratados to authenticated;
grant select (id,tecnico_id,conta_verificada,taxa_plataforma,created_at,updated_at)
  on public.tecnico_pagamento_config to authenticated;
drop policy if exists "Sistema pode atualizar transações" on public.transacoes;
drop policy if exists "Sistema pode inserir transações" on public.transacoes;
drop policy if exists "Sistema pode criar pagamentos" on public.pagamentos_assinatura;
drop policy if exists "Sistema pode atualizar pagamentos" on public.pagamentos_assinatura;
drop policy if exists "Sistema pode criar carteira" on public.carteira_cliente;
drop policy if exists "Sistema pode atualizar carteira" on public.carteira_cliente;
drop policy if exists "Sistema pode criar movimentações" on public.carteira_movimentacoes;
drop policy if exists "Sistema pode atualizar movimentações" on public.carteira_movimentacoes;
drop policy if exists "Sistema pode inserir vendas" on public.affiliate_sales;
drop policy if exists "Sistema pode atualizar vendas" on public.affiliate_sales;
drop policy if exists "Sistema pode inserir config" on public.tecnico_pagamento_config;

create or replace function public.get_technician_service_orders(tech_id uuid) returns setof uuid
language sql stable security invoker set search_path='' as $$
  select o.id from public.ordens_servico o where o.tecnico_id=tech_id and tech_id=(select auth.uid())
$$;
create or replace function public.get_technician_customers(tech_id uuid) returns setof uuid
language sql stable security invoker set search_path='' as $$
  select distinct o.cliente_id from public.ordens_servico o where o.tecnico_id=tech_id
  and tech_id=(select auth.uid()) and o.status in ('aberta','em_andamento','agendada','concluida')
$$;
revoke all on function public.get_technician_customers(uuid),public.get_technician_service_orders(uuid) from public, anon;
grant execute on function public.get_technician_customers(uuid),public.get_technician_service_orders(uuid) to authenticated;

-- Start a request with its description only. Only the assigned technician can schedule it.
revoke all on public.ordens_servico from public, anon, authenticated;
grant select on public.ordens_servico to authenticated;
grant insert(id,cliente_id,tecnico_id,titulo,descricao,categoria,prioridade,endereco_servico,status)
  on public.ordens_servico to authenticated;
grant update(status,data_agendada) on public.ordens_servico to authenticated;
drop policy "Customers manage their orders" on public.ordens_servico;
create policy "Client reads own requests" on public.ordens_servico for select to authenticated using(cliente_id=(select auth.uid()));
create policy "Client opens own request" on public.ordens_servico for insert to authenticated
with check(cliente_id=(select auth.uid()) and status='aberta' and public.instalei_account_role()='cliente'
 and (tecnico_id is null or exists(select 1 from public.tecnicos_public t where t.id=tecnico_id and t.ativo)));
create unique index os_one_active_visit_per_minute on public.ordens_servico
  (tecnico_id, date_trunc('minute',data_agendada at time zone 'UTC'))
  where data_agendada is not null and status in ('agendada','em_andamento');
create function public.validate_visit_change() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status is distinct from old.status and not (
    (old.status='aberta' and new.status in ('agendada','em_andamento','cancelada')) or
    (old.status='agendada' and new.status in ('em_andamento','cancelada')) or
    (old.status='em_andamento' and new.status in ('concluida','cancelada'))
  ) then raise exception 'Mudança de situação indisponível.'; end if;
  if old.status in ('concluida','cancelada') and new.data_agendada is distinct from old.data_agendada then
    raise exception 'O atendimento já foi encerrado.'; end if;
  if (new.status='agendada' and (new.data_agendada is null or
      ((old.status is distinct from new.status or old.data_agendada is distinct from new.data_agendada) and new.data_agendada <= now())))
    or (new.data_agendada is distinct from old.data_agendada and new.data_agendada is not null and new.data_agendada<=now())
    then raise exception 'Escolha uma data e uma hora futuras.'; end if;
  if new.status='concluida' and old.status is distinct from new.status then new.data_conclusao:=now(); end if;
  return new;
end $$;
create trigger os_check_visit before update of status,data_agendada on public.ordens_servico for each row execute function public.validate_visit_change();
revoke all on function public.validate_visit_change() from public,anon,authenticated;

-- Freeze a submitted quote. The receiving customer can decide only its status.
create function public.check_quote_decision() returns trigger language plpgsql set search_path='' as $$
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
      or (to_jsonb(new)-array['status','updated_at']) is distinct from (to_jsonb(old)-array['status','updated_at'])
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
create trigger check_quote_decision before insert or update or delete on public.orcamentos
for each row execute function public.check_quote_decision();
revoke all on function public.check_quote_decision() from public,anon,authenticated;
revoke all on public.orcamentos from public,anon,authenticated;
grant select,insert,update,delete on public.orcamentos to authenticated;

alter table public.pagamentos_assinatura add column plano_ofertado_id uuid references public.planos(id),
  add column evento_em timestamptz, add column checkout_url text;
create unique index assinatura_pagamento_provedor on public.pagamentos_assinatura(mercadopago_payment_id)
  where mercadopago_payment_id is not null;
create table public.revisao_pagamento_instalei (
  pagamento_id text primary key, motivo text not null, criado_em timestamptz not null default now()
);
alter table public.revisao_pagamento_instalei enable row level security;
revoke all on public.revisao_pagamento_instalei from public,anon,authenticated;
grant select,insert on public.revisao_pagamento_instalei to service_role;
create function public.conciliar_plano_instalei(p_compra uuid,p_pagamento text,p_valor numeric,p_situacao text,p_evento timestamptz,p_aprovado timestamptz)
returns void language plpgsql set search_path='' as $$
declare c public.pagamentos_assinatura%rowtype; contrato uuid; inicio timestamptz;
begin
  if p_pagamento is null or p_pagamento !~ '^[0-9]{1,24}$' or p_evento is null or p_situacao not in ('aprovado','reembolsado') then raise exception 'Evento inválido'; end if;
  select * into strict c from public.pagamentos_assinatura where id=p_compra for update;
  if c.plano_ofertado_id is null or c.valor is distinct from p_valor or
    (c.mercadopago_payment_id is not null and c.mercadopago_payment_id<>p_pagamento) then
    insert into public.revisao_pagamento_instalei values(p_pagamento,'Conferir referência ou valor',now()) on conflict do nothing; return; end if;
  if c.evento_em>=p_evento or c.status='reembolsado' then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(c.usuario_id::text, 0));
  contrato:=c.plano_contratado_id;
  if p_situacao='aprovado' and contrato is null then
    if p_aprovado is null then raise exception 'Data ausente'; end if;
    inicio:=p_aprovado;
    if exists(select 1 from public.planos_contratados where usuario_id=c.usuario_id and status='ativo' and data_inicio>=inicio) then
      insert into public.revisao_pagamento_instalei values(p_pagamento,'Conferir sobreposição de vigência',now()) on conflict do nothing; return; end if;
    update public.planos_contratados set status='cancelado' where usuario_id=c.usuario_id and status='ativo';
    insert into public.planos_contratados(plano_id,usuario_id,usuario_tipo,data_inicio,data_fim,status,valor_pago,forma_pagamento)
      values(c.plano_ofertado_id,c.usuario_id,'tecnico',inicio,inicio+interval '30 days',
        case when inicio+interval '30 days'>now() then 'ativo' else 'cancelado' end,c.valor,c.meio_pagamento) returning id into contrato;
  elsif p_situacao='reembolsado' and contrato is not null then
    update public.planos_contratados set status='cancelado' where id=contrato;
  end if;
  update public.pagamentos_assinatura set status=p_situacao,plano_contratado_id=contrato,mercadopago_payment_id=p_pagamento,
    evento_em=p_evento,data_pagamento=coalesce(data_pagamento,p_aprovado),updated_at=now() where id=c.id;
end $$;
revoke all on function public.conciliar_plano_instalei(uuid,text,numeric,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.conciliar_plano_instalei(uuid,text,numeric,text,timestamptz,timestamptz) to service_role;

-- Technicians see only the contact fields needed for assigned visits.
drop policy if exists "Technicians view their customers" on public.clientes;
create function instalei_private.assigned_contacts()
returns table(cliente_id uuid,nome text,telefone text)
language sql stable security definer set search_path='' as $$
  select c.id,c.nome,c.telefone from public.clientes c
  where exists(select 1 from public.ordens_servico o where o.tecnico_id=(select auth.uid()) and o.cliente_id=c.id
    and o.status in ('aberta','agendada','em_andamento','concluida'))
$$;
revoke all on function instalei_private.assigned_contacts() from public, anon;
grant execute on function instalei_private.assigned_contacts() to authenticated;
create view public.contatos_dos_atendimentos with (security_invoker=true,security_barrier=true) as
select cliente_id,nome,telefone from instalei_private.assigned_contacts();
revoke all on public.contatos_dos_atendimentos from public,anon,authenticated;
grant select on public.contatos_dos_atendimentos to authenticated;

revoke update on public.clientes,public.admins from authenticated;
grant update(nome,empresa,cpf_cnpj,telefone,contato_local,canal_preferido,cep,endereco,numero,complemento,bairro,cidade,estado,referencia_endereco,horario_atendimento)
on public.clientes to authenticated;
grant update(nome,telefone,foto_perfil_url) on public.admins to authenticated;
revoke delete on public.clientes,public.tecnicos,public.lojas,public.admins from public,anon,authenticated;
-- Sign-up uses Supabase Auth and the scoped profile provisioning function.
revoke execute on function public.secure_user_registration(text,text,text,jsonb) from public,anon,authenticated;
create unique index orcamento_vigente_da_ordem on public.orcamentos(ordem_servico_id)
  where ordem_servico_id is not null and status in ('enviado','aprovado');
create function instalei_private.record_accepted_quote() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='aprovado' and old.status='enviado' then
    update public.ordens_servico set valor_total=new.valor_total,valor_pecas=coalesce(new.valor_total_pecas,0),
      valor_servico=new.valor_total-coalesce(new.valor_total_pecas,0) where id=new.ordem_servico_id
      and cliente_id=new.cliente_id and tecnico_id=new.tecnico_id and status not in ('concluida','cancelada');
    if not found then raise exception 'O atendimento já foi encerrado.'; end if;
  end if;
  return new;
end $$;
revoke all on function instalei_private.record_accepted_quote() from public,anon,authenticated;
create trigger record_accepted_quote after update of status on public.orcamentos for each row
  execute function instalei_private.record_accepted_quote();
