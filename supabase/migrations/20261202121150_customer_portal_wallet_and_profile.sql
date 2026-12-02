alter table public.clientes
  add column empresa varchar(160),
  add column contato_local varchar(120),
  add column canal_preferido text check (canal_preferido in ('WhatsApp','Telefone','E-mail')),
  add column horario_atendimento varchar(120),
  add column referencia_endereco varchar(240);

create unique index carteira_cliente_por_titular on public.carteira_cliente(cliente_id);
alter table public.carteira_movimentacoes
  add column checkout_url text,
  add column valor_creditado numeric(14,2) not null default 0,
  add column provedor_atualizado_em timestamptz;

-- Only the payment service may change balances or record a payment.
revoke all on public.carteira_cliente, public.carteira_movimentacoes from public, anon, authenticated;
grant select on public.carteira_cliente, public.carteira_movimentacoes to authenticated;

create function public.conciliar_deposito_instalei(
  movimento uuid, pagamento text, bruto numeric, liquido numeric, atualizado timestamptz
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  m public.carteira_movimentacoes%rowtype;
  saldo_final numeric;
  diferenca numeric;
begin
  select * into strict m from public.carteira_movimentacoes where id=movimento and tipo='deposito'
    and referencia_tipo='checkout_instalei' for update;
  if bruto is distinct from m.valor or liquido is null or liquido < 0 or liquido > bruto
     or atualizado is null or nullif(pagamento,'') is null then raise exception 'Pagamento incompatível'; end if;
  if m.mercadopago_payment_id is not null and m.mercadopago_payment_id <> pagamento then
    raise exception 'Depósito já vinculado a outro pagamento';
  end if;
  if atualizado <= m.provedor_atualizado_em then return; end if;
  diferenca := liquido - m.valor_creditado;
  update public.carteira_cliente set saldo=saldo+diferenca where id=m.carteira_id returning saldo into strict saldo_final;
  update public.carteira_movimentacoes set mercadopago_payment_id=pagamento, valor_creditado=liquido,
    saldo_anterior=case when provedor_atualizado_em is null then saldo_final-diferenca else saldo_anterior end,
    saldo_posterior=saldo_final, provedor_atualizado_em=atualizado,
    status=case when liquido=0 then 'cancelado' else 'aprovado' end
    where id=m.id;
end $$;
revoke all on function public.conciliar_deposito_instalei(uuid,text,numeric,numeric,timestamptz) from public,anon,authenticated;
grant execute on function public.conciliar_deposito_instalei(uuid,text,numeric,numeric,timestamptz) to service_role;

-- Public pages accept a referral code. Earnings and withdrawal status are server-managed.
revoke all on public.affiliate_profiles, public.affiliate_sales, public.affiliate_withdrawals from public,anon,authenticated;
grant select on public.affiliate_profiles,public.affiliate_sales,public.affiliate_withdrawals to authenticated;
grant insert(user_id,affiliate_slug,is_active) on public.affiliate_profiles to authenticated;
grant insert(affiliate_id,amount,payment_method,payment_details) on public.affiliate_withdrawals to authenticated;

create function instalei_private.validar_pedido_saque() returns trigger
language plpgsql security invoker set search_path='' as $$
declare disponivel numeric; reservado numeric;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.affiliate_id::text,0));
  select coalesce(commission_pending,0) into strict disponivel from public.affiliate_profiles
    where id=new.affiliate_id and is_active;
  select coalesce(sum(amount),0) into reservado from public.affiliate_withdrawals
    where affiliate_id=new.affiliate_id and status in ('solicitado','processando');
  if new.amount < 50 or new.amount > disponivel-reservado or new.payment_method <> 'pix'
    or nullif(trim(new.payment_details->>'pixKey'),'') is null then
    raise exception 'Confira o valor disponível, o mínimo de R$ 50 e a chave Pix.';
  end if;
  return new;
end $$;
create trigger validar_pedido_saque before insert on public.affiliate_withdrawals
for each row execute function instalei_private.validar_pedido_saque();
