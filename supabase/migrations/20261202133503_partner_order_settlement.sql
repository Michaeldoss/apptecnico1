alter table public.product_affiliate_settings add column invite_only boolean not null default false;
alter table instalei_partners.partner_shops add column reserve numeric(14,2) not null default 0,
  add column integration_hash text;
create table instalei_partners.invites(shop_id uuid not null, product_id uuid not null, email text not null,
  primary key(shop_id,product_id,email));
create table instalei_partners.topups(id uuid primary key, shop_id uuid not null references instalei_partners.partner_shops,
  amount numeric(14,2) not null check(amount>=10), checkout text,payment text unique, credited numeric(14,2) not null default 0,
  updated_provider timestamptz,created_at timestamptz not null default now());
alter table instalei_partners.partner_quotes add column protected_at timestamptz,
  add column paid_at timestamptz, add column payment_ref text,add column reported_by text,
  add column refund numeric(14,2) not null default 0,add column credited numeric(14,2) not null default 0;
create index partner_buyer_product on instalei_partners.partner_quotes(shop_id,product_id,lower(buyer_email),protected_at);
alter table instalei_partners.invites enable row level security;
alter table instalei_partners.topups enable row level security;
revoke all on instalei_partners.invites,instalei_partners.topups from public,anon,authenticated;

-- Keep referral links available to buyers even when the promoter joined by invitation.
create view instalei_partners.all_offers as select p.loja_id shop_id,l.nome_empresa shop,l.cidade city,l.estado state,
p.id product_id,p.nome product,p.preco price,p.descricao description,
case when jsonb_typeof(p.imagens_url)='array' then p.imagens_url->>0 end photo,s.commission_percent rate,s.invite_only
from public.produtos p join public.lojas l on l.id=p.loja_id and l.ativo
join instalei_partners.partner_shops m on m.shop_id=l.id and m.enabled
join public.product_affiliate_settings s on s.product_id=p.id and s.shop_id=l.id and s.is_affiliate_enabled
where p.ativo and s.commission_percent>0;
revoke all on instalei_partners.all_offers from public,anon,authenticated;
create function instalei_partners.allowed(o instalei_partners.all_offers,who uuid) returns boolean
language sql stable set search_path='' as $$
 select not o.invite_only or o.shop_id=who or exists(select 1 from instalei_partners.invites i
  join auth.users u on u.id=who and u.email_confirmed_at is not null and lower(u.email)=i.email
  where i.shop_id=o.shop_id and i.product_id=o.product_id)
$$;
create or replace view instalei_partners.partner_offers as select o.* from instalei_partners.all_offers o where instalei_partners.allowed(o,auth.uid());
create or replace function instalei_partners.partner_referral(p_link uuid) returns jsonb language sql stable security definer set search_path='' as $$
select to_jsonb(o) from instalei_partners.product_partners a join public.affiliate_profiles f on f.id=a.affiliate_id and f.is_active
 join instalei_partners.all_offers o using(shop_id,product_id) where a.link_id=p_link and instalei_partners.allowed(o,f.user_id)
$$;
create function instalei_partners.partner_terms(p_product uuid,p_rate numeric,p_enabled boolean,p_private boolean,p_emails text[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform instalei_partners.partner_offer_set(p_product,p_rate,p_enabled);
 if not p_enabled then return; end if;
 if p_private and (coalesce(cardinality(p_emails),0) not between 1 and 100 or exists(select 1 from unnest(p_emails) e
 where e is null or length(e)>254 or trim(e) !~ '^[^[:space:]@]+@[^[:space:]@.]+([.][^[:space:]@.]+)+$')) then raise exception 'Confira os e-mails dos convidados.';end if;
 update public.product_affiliate_settings set invite_only=p_private where shop_id=auth.uid() and product_id=p_product;
 delete from instalei_partners.invites where shop_id=auth.uid() and product_id=p_product;
 if p_private then insert into instalei_partners.invites select distinct auth.uid(),p_product,lower(trim(e)) from unnest(p_emails)e;end if;
end $$;

-- Confirmed account e-mail protects the first quotation for thirty days. Guests can still send enquiries.
alter function instalei_partners.partner_quote(uuid,uuid,text,text) rename to quote_insert;
revoke all on function instalei_partners.quote_insert(uuid,uuid,text,text) from public,anon,authenticated;
create function instalei_partners.partner_quote(p_link uuid,p_request uuid,p_name text,p_email text) returns void
language plpgsql security definer set search_path='' as $$
declare o jsonb; mail text:=lower(trim(p_email)); winner instalei_partners.partner_quotes%rowtype; own_quote uuid; verified boolean;
begin
 o:=instalei_partners.partner_referral(p_link); if o is null then raise exception 'Esta indicação está pausada.';end if;
 perform pg_advisory_xact_lock(hashtextextended((o->>'shop_id')||(o->>'product_id')||mail,0));
 select exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and lower(email)=mail) into verified;
 select * into winner from instalei_partners.partner_quotes where shop_id=(o->>'shop_id')::uuid and product_id=(o->>'product_id')::uuid
 and lower(buyer_email)=mail and protected_at>now()-interval '30 days' order by protected_at,id limit 1;
 if winner.id is not null then
   if winner.sale_id is null then return;end if;
   -- A repeat enquiry after a completed order keeps the attribution but does not extend the original window.
   if not exists(select 1 from instalei_partners.partner_quotes where shop_id=winner.shop_id and product_id=winner.product_id and lower(buyer_email)=mail and sale_id is null and link_id=winner.link_id and created_at>=winner.protected_at) then
     if length(trim(p_name)) not between 2 and 120 then raise exception 'Confira seu nome e e-mail.';end if;
     insert into instalei_partners.partner_quotes(id,link_id,shop_id,product_id,product_name,rate,buyer_name,buyer_email,protected_at)
      values(p_request,winner.link_id,winner.shop_id,winner.product_id,o->>'product',(o->>'rate')::numeric,trim(p_name),mail,winner.protected_at) on conflict(id) do nothing;
   end if;
   return;
 end if;
 select id into own_quote from instalei_partners.partner_quotes where link_id=p_link and lower(buyer_email)=mail and sale_id is null and created_at>now()-interval '30 days' order by created_at,id limit 1;
 if own_quote is null then
   perform instalei_partners.quote_insert(p_link,p_request,p_name,p_email); own_quote:=p_request;
 end if;
 if verified then update instalei_partners.partner_quotes set protected_at=coalesce(protected_at,now()) where id=own_quote and sale_id is null;end if;
end $$;
-- One sale cannot be attributed to a different quote while first-referral protection is in effect.
create function instalei_partners.check_attribution() returns trigger language plpgsql set search_path='' as $$
begin
 if old.sale_id is null and new.sale_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(new.shop_id::text||new.product_id::text||lower(new.buyer_email),0));
   if exists(select 1 from instalei_partners.partner_quotes q where q.shop_id=new.shop_id and q.product_id=new.product_id and lower(q.buyer_email)=lower(new.buyer_email)
   and q.link_id<>new.link_id and q.protected_at>now()-interval '30 days') then raise exception 'Outra indicação tem prioridade para este produto e comprador.';end if;
 end if;return new;
end $$;
create trigger partner_protection before update of sale_id on instalei_partners.partner_quotes for each row execute function instalei_partners.check_attribution();

-- Reconcile under a per-shop lock. Only cleared merchant funds can become withdrawable.
create function instalei_partners.allocate(me uuid) returns void language plpgsql set search_path='' as $$
declare r record; available numeric; difference numeric; target numeric;
begin
 select reserve into strict available from instalei_partners.partner_shops where shop_id=me for update;
 -- If a deposit is reversed, a shop cannot leave unfunded credits available for withdrawal.
 if available<0 then
  for r in select q.id,q.credited,s.affiliate_id,s.id sale from instalei_partners.partner_quotes q join public.affiliate_sales s on s.id=q.sale_id
   where q.shop_id=me and q.credited>0 order by q.paid_at desc,q.id for update of q loop
    exit when available>=0;
    update public.affiliate_profiles set commission_pending=coalesce(commission_pending,0)-r.credited,
      total_commission=coalesce(total_commission,0)-r.credited where id=r.affiliate_id;
    update instalei_partners.partner_quotes set credited=0 where id=r.id;
    update public.affiliate_sales set status='pendente' where id=r.sale;
    available:=available+r.credited;
  end loop;
 end if;
 for r in select q.id,q.credited,q.refund,q.rate,s.id sale,s.sale_amount,s.affiliate_id
 from instalei_partners.partner_quotes q join public.affiliate_sales s on s.id=q.sale_id
 where q.shop_id=me and q.paid_at is not null and q.credited<>round((s.sale_amount-q.refund)*q.rate/100,2)
 order by (q.credited>round((s.sale_amount-q.refund)*q.rate/100,2)) desc,q.paid_at,q.id for update of q loop
   target:=round((r.sale_amount-r.refund)*r.rate/100,2);difference:=target-r.credited;
   if difference>0 and available<difference then continue;end if;
   update public.affiliate_profiles set commission_pending=coalesce(commission_pending,0)+difference,
     total_commission=coalesce(total_commission,0)+difference where id=r.affiliate_id;
   update instalei_partners.partner_quotes set credited=target where id=r.id;
   update public.affiliate_sales set status=case when r.refund=r.sale_amount then 'cancelado' else 'confirmado' end,
     commission_value=target where id=r.sale;
   available:=available-difference;
 end loop;
 update instalei_partners.partner_shops set reserve=available where shop_id=me;
end $$;

create function instalei_partners.record_receipt(me uuid,quote uuid,ord text,amount numeric,reference text,returned numeric,source text) returns void
language plpgsql set search_path='' as $$
declare q instalei_partners.partner_quotes%rowtype; s public.affiliate_sales%rowtype; aid uuid;
begin
 if me is null or quote is null or nullif(trim(ord),'') is null or length(ord)>80 or nullif(trim(reference),'') is null or length(reference)>120
 or amount is null or amount not between 0.01 and 99999999 or amount<>round(amount,2) or returned is null or returned not between 0 and amount or returned<>round(returned,2) then raise exception 'Dados do pagamento inválidos.';end if;
 perform 1 from instalei_partners.partner_shops where shop_id=me for update;
 select * into strict q from instalei_partners.partner_quotes where id=quote and shop_id=me for update;
 if q.sale_id is null then
   select affiliate_id into strict aid from instalei_partners.product_partners where link_id=q.link_id;
   insert into public.affiliate_sales(affiliate_id,product_id,product_name,sale_amount,commission_percent,commission_value,status,order_id,seller_id,seller_name)
   values(aid,q.product_id,q.product_name,amount,q.rate,round(amount*q.rate/100,2),'pendente',trim(ord),me,(select nome_empresa from public.lojas where id=me)) returning * into s;
   update instalei_partners.partner_quotes set sale_id=s.id,order_number=trim(ord) where id=q.id;
 else
   select * into strict s from public.affiliate_sales where id=q.sale_id;
   if s.sale_amount<>amount or q.order_number<>trim(ord) then raise exception 'O pedido ou o valor divergem da venda registrada.';end if;
 end if;
 if q.payment_ref is not null and q.payment_ref<>trim(reference) then raise exception 'Recebimento já identificado com outra referência.';end if;
 if returned<q.refund then return;end if;
 update instalei_partners.partner_quotes set paid_at=coalesce(paid_at,now()),reported_by=coalesce(reported_by,source),payment_ref=trim(reference),refund=returned where id=q.id;
 update public.affiliate_sales set commission_value=round((amount-returned)*q.rate/100,2),
 status=case when amount=returned then 'cancelado' when round((amount-returned)*q.rate/100,2)=q.credited then 'confirmado' else 'pendente' end where id=s.id;
 perform instalei_partners.allocate(me);
end $$;
create function instalei_partners.partner_receipt(p_quote uuid,p_order text,p_amount numeric,p_reference text,p_refunded numeric) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.';end if;
 perform instalei_partners.record_receipt(auth.uid(),p_quote,p_order,p_amount,p_reference,p_refunded,'loja');
end $$;
create function instalei_partners.partner_integration_key() returns text language plpgsql security definer set search_path='' as $$
declare k text:='ist_'||encode(extensions.gen_random_bytes(32),'hex');
begin
 if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.';end if;
 insert into instalei_partners.partner_shops(shop_id,integration_hash) values(auth.uid(),encode(extensions.digest(k,'sha256'),'hex'))
 on conflict(shop_id) do update set integration_hash=excluded.integration_hash;
 return k;
end $$;
create unique index partner_integrations_hash on instalei_partners.partner_shops(integration_hash) where integration_hash is not null;
create function instalei_partners.integration_receipt(p_key text,p_quote uuid,p_product uuid,p_email text,p_order text,p_amount numeric,p_reference text,p_refunded numeric) returns void language plpgsql security definer set search_path='' as $$
declare me uuid; chosen uuid:=p_quote;
begin
 select shop_id into strict me from instalei_partners.partner_shops where integration_hash=encode(extensions.digest(p_key,'sha256'),'hex');
 if chosen is null then
    select id into chosen from instalei_partners.partner_quotes where shop_id=me and product_id=p_product and lower(buyer_email)=lower(trim(p_email)) and order_number=trim(p_order);
    if chosen is null then select id into strict chosen from instalei_partners.partner_quotes where shop_id=me and product_id=p_product and lower(buyer_email)=lower(trim(p_email))
     and sale_id is null and protected_at>now()-interval '30 days' order by protected_at limit 1;end if;
 end if;
 perform instalei_partners.record_receipt(me,chosen,p_order,p_amount,p_reference,p_refunded,'integracao');
end $$;
create function instalei_partners.partner_topup(p_id uuid,p_amount numeric) returns jsonb language plpgsql security definer set search_path='' as $$
declare t instalei_partners.topups%rowtype;
begin
 if public.instalei_account_role() is distinct from 'loja' or p_amount is null or p_amount not between 10 and 999999 or round(p_amount,2)<>p_amount then raise exception 'Confira a conta e o valor.';end if;
 insert into instalei_partners.topups(id,shop_id,amount) values(p_id,auth.uid(),p_amount) on conflict(id) do nothing;
 select * into strict t from instalei_partners.topups where id=p_id and shop_id=auth.uid() and amount=p_amount and payment is null;
 return jsonb_build_object('checkout',t.checkout);
end $$;
create function instalei_partners.fund_event(p_id uuid,p_payment text,p_amount numeric,p_net numeric,p_updated timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare t instalei_partners.topups%rowtype;
begin
 select * into strict t from instalei_partners.topups where id=p_id for update;
 if nullif(p_payment,'') is null or p_updated is null or t.amount is distinct from p_amount or p_net is null or p_net<0 or p_net>p_amount or (t.payment is not null and t.payment<>p_payment) then raise exception 'Pagamento incompatível.';end if;
 if p_updated<=t.updated_provider then return;end if;
 update instalei_partners.topups set payment=p_payment,credited=p_net,updated_provider=p_updated where id=p_id;
 update instalei_partners.partner_shops set reserve=reserve+p_net-t.credited where shop_id=t.shop_id;
 perform instalei_partners.allocate(t.shop_id);
end $$;
create function instalei_partners.save_checkout(p_id uuid,p_url text) returns text language sql security definer set search_path='' as $$
 update instalei_partners.topups set checkout=coalesce(checkout,p_url) where id=p_id returning checkout
$$;
create function instalei_partners.progress(q instalei_partners.partner_quotes,s public.affiliate_sales) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',q.id,'product',q.product_name,'date',q.created_at,'protected_until',q.protected_at+interval '30 days',
 'order',q.order_number,'amount',s.sale_amount,'rate',q.rate,'commission',s.commission_value,'credited',q.credited,'refunded',q.refund,
 'paid_at',q.paid_at,'reference',q.payment_ref,'source',q.reported_by,'stage',
 case when q.refund>0 and q.refund=s.sale_amount then 'Estornado' when q.credited>0 and q.refund>0 then 'Comissão ajustada após estorno'
 when q.credited>0 then 'Comissão disponível' when q.paid_at is not null then 'Pedido pago · aguardando saldo da loja'
 when q.sale_id is not null then 'Pedido registrado · aguardando pagamento' else 'Cotação recebida' end)
$$;
create function instalei_partners.partner_followup() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg((instalei_partners.progress(q,s)-'reference')||jsonb_build_object('shop',l.nome_empresa) order by q.created_at desc),'[]')
 from instalei_partners.partner_quotes q join instalei_partners.product_partners a on a.link_id=q.link_id
 join public.affiliate_profiles f on f.id=a.affiliate_id left join public.lojas l on l.id=q.shop_id left join public.affiliate_sales s on s.id=q.sale_id where f.user_id=auth.uid()
$$;
create or replace function instalei_partners.partner_seller() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.';end if;
 return jsonb_build_object('enabled',exists(select 1 from instalei_partners.partner_shops where shop_id=me and enabled),
 'reserve',coalesce((select reserve from instalei_partners.partner_shops where shop_id=me),0),
 'has_key',exists(select 1 from instalei_partners.partner_shops where shop_id=me and integration_hash is not null),
 'topups',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select id,amount,checkout,credited,created_at,payment is not null as reconciled from instalei_partners.topups where shop_id=me order by created_at desc limit 20)t),'[]'),
 'products',coalesce((select jsonb_agg(jsonb_build_object('product_id',p.id,'product',p.nome,'price',p.preco,'active',p.ativo,
 'listed',coalesce(s.is_affiliate_enabled,false),'rate',s.commission_percent,'private',coalesce(s.invite_only,false),
 'invites',coalesce((select jsonb_agg(email order by email) from instalei_partners.invites where shop_id=me and product_id=p.id),'[]')) order by p.nome)
 from public.produtos p left join public.product_affiliate_settings s on s.shop_id=me and s.product_id=p.id where p.loja_id=me),'[]'),
 'quotes',coalesce((select jsonb_agg(instalei_partners.progress(q,s)||jsonb_build_object('buyer',q.buyer_name,'email',q.buyer_email,'affiliate',coalesce(u.nome,f.affiliate_slug)) order by q.created_at desc)
 from instalei_partners.partner_quotes q join instalei_partners.product_partners a on a.link_id=q.link_id join public.affiliate_profiles f on f.id=a.affiliate_id
 left join public.usuarios u on u.id=f.user_id left join public.affiliate_sales s on s.id=q.sale_id where q.shop_id=me),'[]'));
end $$;
revoke all on function instalei_partners.allowed(instalei_partners.all_offers,uuid),instalei_partners.check_attribution(),
 instalei_partners.allocate(uuid),instalei_partners.record_receipt(uuid,uuid,text,numeric,text,numeric,text),instalei_partners.progress(instalei_partners.partner_quotes,public.affiliate_sales) from public,anon,authenticated;
do $api$
declare f record;
begin
 for f in select * from (values
 ('partner_quote','p_link uuid,p_request uuid,p_name text,p_email text','p_link,p_request,p_name,p_email','void','anon,authenticated'),
 ('partner_terms','p_product uuid,p_rate numeric,p_enabled boolean,p_private boolean,p_emails text[]','p_product,p_rate,p_enabled,p_private,p_emails','void','authenticated'),
 ('partner_followup','','','jsonb','authenticated'),
 ('partner_receipt','p_quote uuid,p_order text,p_amount numeric,p_reference text,p_refunded numeric','p_quote,p_order,p_amount,p_reference,p_refunded','void','authenticated'),
 ('partner_integration_key','','','text','authenticated'),
 ('partner_topup','p_id uuid,p_amount numeric','p_id,p_amount','jsonb','authenticated'),
 ('integration_receipt','p_key text,p_quote uuid,p_product uuid,p_email text,p_order text,p_amount numeric,p_reference text,p_refunded numeric','p_key,p_quote,p_product,p_email,p_order,p_amount,p_reference,p_refunded','void','service_role'),
 ('fund_event','p_id uuid,p_payment text,p_amount numeric,p_net numeric,p_updated timestamptz','p_id,p_payment,p_amount,p_net,p_updated','void','service_role'),
 ('save_checkout','p_id uuid,p_url text','p_id,p_url','text','service_role')
 ) v(n,args,params,result,roles) loop
 execute format('create or replace function public.%I(%s) returns %s language sql security invoker set search_path='''' as %L',f.n,f.args,f.result,format('select instalei_partners.%I(%s)',f.n,f.params));
 execute format('revoke all on function public.%I(%s),instalei_partners.%I(%s) from public,anon,authenticated',f.n,f.args,f.n,f.args);
 execute format('grant execute on function public.%I(%s),instalei_partners.%I(%s) to %s',f.n,f.args,f.n,f.args,f.roles);
 end loop;
end $api$;
grant usage on schema instalei_partners to service_role;
