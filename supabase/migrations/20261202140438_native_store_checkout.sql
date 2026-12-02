create schema instalei_commerce;
revoke all on schema instalei_commerce from public;
grant usage on schema instalei_commerce to anon,authenticated,service_role;

create table instalei_commerce.shops(
 shop_id uuid primary key references public.lojas(id), collector text unique, secret uuid,
 credential_version uuid, token_until timestamptz, pickup text, delivery_fee numeric(12,2), cep_from text, cep_to text);
create table instalei_commerce.connections(
 state uuid primary key,shop_id uuid not null, verifier text not null,until_at timestamptz not null default now()+interval '10 minutes');
create table instalei_commerce.orders(
 id uuid primary key, shop_id uuid not null references instalei_commerce.shops, buyer uuid not null,
 email text not null, buyer_name text not null, request jsonb not null, method text not null, address text not null,
 freight numeric(12,2) not null, total numeric(12,2) not null default 0, stage text not null default 'waiting',
 payment_id text unique, pix text, refunded numeric(12,2) not null default 0, payment_updated timestamptz,
 stock_taken boolean not null default false, tracking text, created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '1 hour');
create index orders_buyer on instalei_commerce.orders(buyer,created_at desc);
create index orders_seller on instalei_commerce.orders(shop_id,created_at desc);
create table instalei_commerce.lines(
 order_id uuid references instalei_commerce.orders not null, product_id uuid not null,
 product text not null, qty integer not null, price numeric(12,2) not null, link_id uuid references instalei_partners.product_partners(link_id),
 rate numeric(5,2), quote_id uuid unique,primary key(order_id,product_id));
create index lines_product on instalei_commerce.lines(product_id);
alter table instalei_commerce.shops enable row level security;
alter table instalei_commerce.connections enable row level security;
alter table instalei_commerce.orders enable row level security;
alter table instalei_commerce.lines enable row level security;
alter table instalei_partners.partner_quotes add column native_order uuid references instalei_commerce.orders;
-- Native attribution is locked at checkout. Subsequent enquiries cannot redirect a paid order.
drop trigger partner_protection on instalei_partners.partner_quotes;
create trigger partner_protection before update of sale_id on instalei_partners.partner_quotes for each row
 when (new.native_order is null) execute function instalei_partners.check_attribution();
create function instalei_commerce.guard_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if new.native_order is not null and current_setting('instalei.commerce_payment',true) is distinct from new.native_order::text
 and (new.sale_id,new.refund,new.payment_ref) is distinct from (old.sale_id,old.refund,old.payment_ref)
 then raise exception 'Este recebimento é conciliado automaticamente pelo Instalei.';end if;
 return new;
end $$;
create trigger guard_native_payment before update on instalei_partners.partner_quotes for each row execute function instalei_commerce.guard_receipt();

create function instalei_commerce.store_settings() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.';end if;
 return coalesce((select jsonb_build_object('connected',secret is not null,'pickup',pickup,'fee',delivery_fee,'from',cep_from,'to',cep_to)
 from instalei_commerce.shops where shop_id=auth.uid()),'{"connected":false}'::jsonb);
end $$;
create function instalei_commerce.store_delivery(p_pickup text,p_fee numeric,p_from text,p_to text) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.';end if;
 if p_pickup is not null and length(trim(p_pickup)) not between 8 and 400 then raise exception 'Informe o endereço completo de retirada.';end if;
 if p_fee is not null and (p_fee not between 0 and 99999 or p_fee<>round(p_fee,2) or coalesce(p_from,'') !~ '^[0-9]{8}$' or coalesce(p_to,'') !~ '^[0-9]{8}$' or p_to<p_from)
 then raise exception 'Confira o frete e a faixa de CEP.';end if;
 insert into instalei_commerce.shops(shop_id,pickup,delivery_fee,cep_from,cep_to) values(auth.uid(),trim(p_pickup),p_fee,p_from,p_to)
 on conflict(shop_id) do update set pickup=excluded.pickup,delivery_fee=excluded.delivery_fee,cep_from=excluded.cep_from,cep_to=excluded.cep_to;
end $$;
create function instalei_commerce.held(pid uuid,except_id uuid) returns integer language sql stable set search_path='' as $$
 select coalesce(sum(i.qty),0)::integer from instalei_commerce.lines i join instalei_commerce.orders o on o.id=i.order_id
 where i.product_id=pid and o.stage='waiting' and o.expires_at>now() and o.id is distinct from except_id
$$;
create function instalei_commerce.store_offers(p_ids uuid[]) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.nome,'shop_id',l.id,'shop',l.nome_empresa,'price',p.preco,
 'stock',greatest(0,p.estoque-instalei_commerce.held(p.id,null)),'ready',s.secret is not null and (s.pickup is not null or s.delivery_fee is not null),
 'pickup',s.pickup,'fee',s.delivery_fee,'from',s.cep_from,'to',s.cep_to)),'[]')
 from public.produtos p join public.lojas l on l.id=p.loja_id and l.ativo left join instalei_commerce.shops s on s.shop_id=l.id
 where p.ativo and p.id=any(p_ids[1:100])
$$;

-- Only the Edge Function can handle payment credentials and provider responses.
create function instalei_commerce.store_provider(p_action text,p_shop uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s instalei_commerce.shops%rowtype; connection instalei_commerce.connections%rowtype; sid uuid;
begin
 if p_action='begin' then
  if not exists(select 1 from public.lojas where id=p_shop and ativo) then raise exception 'Loja indisponível.';end if;
  delete from instalei_commerce.connections where until_at<=now() or shop_id=p_shop;
  insert into instalei_commerce.connections(state,shop_id,verifier) values((p_data->>'state')::uuid,p_shop,p_data->>'verifier');return '{}';
 elsif p_action='consume' then
  delete from instalei_commerce.connections where state=(p_data->>'state')::uuid and until_at>now() returning * into strict connection;
  return jsonb_build_object('shop',connection.shop_id,'verifier',connection.verifier);
 end if;
 insert into instalei_commerce.shops(shop_id) values(p_shop) on conflict do nothing;
 select * into strict s from instalei_commerce.shops where shop_id=p_shop for update;
 if p_action='read' then
  return (select jsonb_build_object('tokens',v.decrypted_secret::jsonb,'collector',s.collector,'version',s.credential_version,'until',s.token_until)
   from vault.decrypted_secrets v where v.id=s.secret);
 elsif p_action='save' then
  if nullif(p_data->>'collector','') is null or coalesce(length(p_data->'tokens'->>'access_token'),0)<10
   or coalesce(length(p_data->'tokens'->>'refresh_token'),0)<10 then raise exception 'Autorização incompleta.';end if;
  if s.collector is not null and s.collector<>p_data->>'collector' then raise exception 'Reconecte a conta recebedora original.';end if;
  if p_data ? 'version' and s.credential_version is distinct from (p_data->>'version')::uuid then return '{"saved":false}';end if;
  sid:=s.secret;
  if sid is null then select vault.create_secret((p_data->'tokens')::text) into sid;
  else perform vault.update_secret(sid,(p_data->'tokens')::text);end if;
  update instalei_commerce.shops set collector=p_data->>'collector',secret=sid,token_until=(p_data->>'until')::timestamptz,credential_version=gen_random_uuid() where shop_id=p_shop;
  return '{"saved":true}';
 end if;raise exception 'Operação inválida.';
end $$;

create function instalei_commerce.store_order(p_id uuid,p_shop uuid,p_items jsonb,p_method text,p_address text,p_cep text,p_total numeric) returns uuid
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); mail text; buyer_label text; s instalei_commerce.shops%rowtype; o instalei_commerce.orders%rowtype;
 payload jsonb:=jsonb_build_array(p_shop,p_items,p_method,p_address,p_cep,p_total); item jsonb; p public.produtos%rowtype; quantity int;
 shipping numeric; amount numeric; link uuid; selected_rate numeric; offer jsonb; provided uuid; winner instalei_partners.partner_quotes%rowtype;
begin
 select lower(email),coalesce(nullif(raw_user_meta_data->>'name',''),nullif(raw_user_meta_data->>'full_name',''),email)
 into mail,buyer_label from auth.users where id=me and email_confirmed_at is not null;
 if mail is null then raise exception 'Entre com uma conta de e-mail confirmado.';end if;
 if me=p_shop then raise exception 'Use outra loja para fazer sua compra.';end if;
 if p_id is null or p_shop is null then raise exception 'Pedido inválido.';end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text,1));
 select * into o from instalei_commerce.orders where id=p_id;
 if found then
  if o.buyer=me and o.request=payload then return o.id;end if;
  raise exception 'Este pedido já existe. Atualize o carrinho.';
 end if;
 if (select count(*) from instalei_commerce.orders where buyer=me and stage='waiting' and expires_at>now())>=5 then raise exception 'Conclua os pedidos pendentes em Minhas compras.';end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Confira os itens do carrinho.';end if;
 select c.* into s from instalei_commerce.shops c join public.lojas l on l.id=c.shop_id and l.ativo where c.shop_id=p_shop and c.secret is not null;
 if s.shop_id is null then raise exception 'Esta loja ainda não ativou o pagamento.';end if;
 if p_method='pickup' and s.pickup is not null then shipping:=0;
 elsif p_method='delivery' and s.delivery_fee is not null and p_cep ~ '^[0-9]{8}$' and p_cep between s.cep_from and s.cep_to and length(trim(p_address)) between 8 and 400 then shipping:=s.delivery_fee;
 else raise exception 'Confira a retirada ou o endereço e o CEP de entrega.';end if;
 insert into instalei_commerce.orders(id,buyer,email,buyer_name,shop_id,request,method,address,freight) values(p_id,me,mail,left(buyer_label,120),p_shop,payload,p_method,
 case when p_method='pickup' then s.pickup else trim(p_address)||' · CEP '||p_cep end,shipping);
 amount:=shipping;
 for item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
  quantity:=(item->>'qty')::int;
  select * into p from public.produtos where id=(item->>'id')::uuid and loja_id=p_shop and ativo for update;
  if p.id is null or quantity is null or quantity not between 1 and 999 or p.preco is null or p.preco<=0 or p.preco is distinct from (item->>'price')::numeric
   or quantity>coalesce(p.estoque,0)-instalei_commerce.held(p.id,null)
  then raise exception 'Preço ou estoque mudou. Atualize o carrinho.';end if;
  provided:=(item->>'ref')::uuid; link:=null;selected_rate:=null;
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text||p.id::text||mail,0));
  select * into winner from instalei_partners.partner_quotes where shop_id=p_shop and product_id=p.id and lower(buyer_email)=mail
  and protected_at>now()-interval '30 days' order by protected_at,id limit 1;
  if winner.id is not null then link:=winner.link_id;selected_rate:=winner.rate;
  elsif provided is not null then
   offer:=instalei_partners.partner_referral(provided);
   if (offer->>'product_id')::uuid=p.id and (offer->>'shop_id')::uuid=p_shop then link:=provided;selected_rate:=(offer->>'rate')::numeric;end if;
  end if;
  if link is not null and exists(select 1 from instalei_partners.product_partners a join public.affiliate_profiles f on f.id=a.affiliate_id
   where a.link_id=link and (not f.is_active or f.user_id in(me,p_shop))) then link:=null;selected_rate:=null;end if;
  if link is not null and winner.id is null then
   perform instalei_partners.partner_quote(link,gen_random_uuid(),left(buyer_label,120),mail);
  end if;
  insert into instalei_commerce.lines(order_id,product_id,product,qty,price,link_id,rate) values(p_id,p.id,p.nome,quantity,p.preco,link,selected_rate);
  amount:=amount+quantity*p.preco;
 end loop;
 if amount is distinct from p_total or amount not between 1 and 99999999 then raise exception 'Confira o total atualizado do pedido.';end if;
 update instalei_commerce.orders set total=amount where id=p_id;
 return p_id;
end $$;
create function instalei_commerce.store_orders(p_seller boolean) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]') from
 (select o.id,o.created_at,o.expires_at,o.method,o.address,o.freight,o.total,o.refunded,o.tracking,l.nome_empresa shop,o.buyer_name,
 case when o.stage='waiting' and o.expires_at<=now() then 'expired' else o.stage end stage,
 case when not p_seller and o.stage='waiting' and o.expires_at>now() then o.pix end pix,
 (select jsonb_agg(jsonb_build_object('name',i.product,'qty',i.qty,'price',i.price) order by i.product) from instalei_commerce.lines i where i.order_id=o.id) items
 from instalei_commerce.orders o join public.lojas l on l.id=o.shop_id
 where case when p_seller then o.shop_id=auth.uid() else o.buyer=auth.uid() end order by o.created_at desc)r
$$;
create function instalei_commerce.store_dispatch(p_order uuid,p_stage text,p_tracking text) returns void language plpgsql security definer set search_path='' as $$
declare o instalei_commerce.orders%rowtype;
begin
 select * into strict o from instalei_commerce.orders where id=p_order and shop_id=auth.uid() for update;
 if o.stage=p_stage then return;end if;
 if not ((o.stage='paid' and p_stage='preparing') or (o.stage='preparing' and ((o.method='delivery' and p_stage='shipped') or (o.method='pickup' and p_stage='ready')))
 or (o.stage in('ready','shipped') and p_stage='completed')) or p_stage is null then raise exception 'Atualize o pedido e confira a próxima etapa.';end if;
 if length(p_tracking)>120 then raise exception 'Confira o rastreamento.';end if;
 update instalei_commerce.orders set stage=p_stage,tracking=coalesce(nullif(trim(p_tracking),''),tracking) where id=o.id;
end $$;
create function instalei_commerce.store_payment_order(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('shop',shop_id,'buyer',buyer,'email',email,'total',total,'stage',stage,'payment',payment_id,'pix',pix,'expires',expires_at)
 from instalei_commerce.orders where id=p_order
$$;
create function instalei_commerce.store_event(p_order uuid,p_payment text,p_collector text,p_amount numeric,p_status text,p_refund numeric,p_time timestamptz,p_pix text)
 returns text language plpgsql security definer set search_path='' as $$
declare o instalei_commerce.orders%rowtype; i instalei_commerce.lines%rowtype; qt uuid; lack boolean; full_refund boolean; current_stock integer; result text;
begin
 select * into strict o from instalei_commerce.orders where id=p_order for update;
 if p_amount is distinct from o.total or nullif(p_payment,'') is null or p_time is null or p_collector is distinct from
 (select collector from instalei_commerce.shops where shop_id=o.shop_id) or (o.payment_id is not null and o.payment_id<>p_payment)
 or p_refund is null or p_refund not between 0 and o.total then raise exception 'Pagamento incompatível.';end if;
 if p_time<o.payment_updated or p_refund<o.refunded then return o.stage;end if;
 update instalei_commerce.orders set payment_id=p_payment,payment_updated=p_time,pix=coalesce(nullif(p_pix,''),pix) where id=o.id;
 if p_status in ('cancelled','rejected') and o.stage='waiting' then update instalei_commerce.orders set stage='cancelled' where id=o.id;return 'cancelled';end if;
 if p_status not in ('approved','refunded','charged_back') then return o.stage;end if;
 full_refund:=p_refund=o.total;
 if o.stage='refunded' then return o.stage;end if;
 if o.stage='refund_due' and not full_refund then return o.stage;end if;
 if not o.stock_taken and not full_refund then
  lack:=false;
  for i in select * from instalei_commerce.lines where order_id=o.id order by product_id loop
   select estoque into current_stock from public.produtos where id=i.product_id for update;
   if coalesce(current_stock,0)-instalei_commerce.held(i.product_id,o.id)<i.qty then lack:=true;end if;
  end loop;
  if lack then update instalei_commerce.orders set stage='refund_due' where id=o.id;return 'refund_due';end if;
  update public.produtos p set estoque=p.estoque-i2.qty,updated_at=now() from instalei_commerce.lines i2 where i2.order_id=o.id and p.id=i2.product_id;
 elsif full_refund and o.stock_taken and o.stage in ('paid','preparing','ready') then
  update public.produtos p set estoque=p.estoque+i2.qty,updated_at=now() from instalei_commerce.lines i2 where i2.order_id=o.id and p.id=i2.product_id;
 end if;
 if o.stock_taken or not full_refund then
  perform set_config('instalei.commerce_payment',o.id::text,true);
  for i in select * from instalei_commerce.lines where order_id=o.id and link_id is not null order by product_id loop
   qt:=i.quote_id;
   if qt is null then
    select id into qt from instalei_partners.partner_quotes where shop_id=o.shop_id and product_id=i.product_id and link_id=i.link_id
    and lower(buyer_email)=o.email and sale_id is null and native_order is null and rate=i.rate order by protected_at nulls last,created_at,id limit 1 for update;
    if qt is null then
     qt:=gen_random_uuid();
     insert into instalei_partners.partner_quotes(id,shop_id,product_id,link_id,rate,buyer_name,buyer_email,product_name,native_order)
      values(qt,o.shop_id,i.product_id,i.link_id,i.rate,o.buyer_name,o.email,i.product,o.id);
    else update instalei_partners.partner_quotes set native_order=o.id where id=qt;end if;
    update instalei_commerce.lines set quote_id=qt where order_id=o.id and product_id=i.product_id;
   end if;
   perform instalei_partners.record_receipt(o.shop_id,qt,o.id::text,i.price*i.qty,p_payment,round(i.price*i.qty*p_refund/o.total,2),'instalei');
  end loop;
 end if;
 result:=case when full_refund then 'refunded' when o.stage in ('waiting','cancelled') then 'paid' else o.stage end;
 update instalei_commerce.orders set stage=result,stock_taken=not full_refund,refunded=p_refund,pix=null where id=o.id;
 return result;
end $$;

do $api$
declare f record;
begin
 for f in select * from (values
 ('store_offers','p_ids uuid[]','p_ids','jsonb','anon,authenticated'),
 ('store_settings','','','jsonb','authenticated'),
 ('store_delivery','p_pickup text,p_fee numeric,p_from text,p_to text','p_pickup,p_fee,p_from,p_to','void','authenticated'),
 ('store_order','p_id uuid,p_shop uuid,p_items jsonb,p_method text,p_address text,p_cep text,p_total numeric','p_id,p_shop,p_items,p_method,p_address,p_cep,p_total','uuid','authenticated'),
 ('store_orders','p_seller boolean','p_seller','jsonb','authenticated'),
 ('store_dispatch','p_order uuid,p_stage text,p_tracking text','p_order,p_stage,p_tracking','void','authenticated'),
 ('store_provider','p_action text,p_shop uuid,p_data jsonb','p_action,p_shop,p_data','jsonb','service_role'),
 ('store_payment_order','p_order uuid','p_order','jsonb','service_role'),
 ('store_event','p_order uuid,p_payment text,p_collector text,p_amount numeric,p_status text,p_refund numeric,p_time timestamptz,p_pix text','p_order,p_payment,p_collector,p_amount,p_status,p_refund,p_time,p_pix','text','service_role')
 ) a(n,args,params,result,roles) loop
 execute format('create function public.%I(%s) returns %s language sql security invoker set search_path='''' as %L',f.n,f.args,f.result,format('select instalei_commerce.%I(%s)',f.n,f.params));
 execute format('revoke all on function public.%I(%s),instalei_commerce.%I(%s) from public,anon,authenticated',f.n,f.args,f.n,f.args);
 execute format('grant execute on function public.%I(%s),instalei_commerce.%I(%s) to %s',f.n,f.args,f.n,f.args,f.roles);
 end loop;
end $api$;
revoke all on function instalei_commerce.held(uuid,uuid),instalei_commerce.guard_receipt() from public,anon,authenticated;
