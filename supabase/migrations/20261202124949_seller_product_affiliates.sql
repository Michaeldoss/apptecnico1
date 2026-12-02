create schema instalei_partners;
revoke all on schema instalei_partners from public;
-- The shop must opt in and explicitly price each product's commission.
create table instalei_partners.partner_shops (
  shop_id uuid primary key references public.lojas(id) on delete cascade,
  enabled boolean not null default false
);
alter table public.product_affiliate_settings
  add column shop_id uuid references public.lojas(id) on delete cascade,
  add constraint partner_product_once unique(product_id),
  add constraint partner_percentage check (not is_affiliate_enabled or (commission_percent > 0 and commission_percent <= 100));
update public.product_affiliate_settings s set shop_id=p.loja_id from public.produtos p where p.id=s.product_id;
create table instalei_partners.product_partners (
  link_id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliate_profiles(id) on delete cascade,
  shop_id uuid not null, product_id uuid not null,
  unique (affiliate_id, shop_id, product_id)
);
alter table public.affiliate_sales add column seller_id uuid, add column seller_name text;
create table instalei_partners.partner_quotes (
  id uuid primary key,
  link_id uuid not null references instalei_partners.product_partners(link_id),
  shop_id uuid not null, product_id uuid not null, product_name text not null,
  rate numeric(5,2) not null check(rate>0 and rate<=100),
  buyer_name text not null, buyer_email text not null,
  created_at timestamptz not null default now(),
  sale_id uuid references public.affiliate_sales(id), order_number text,
  unique(shop_id,order_number,product_id)
);
create index partner_quotes_shop_date on instalei_partners.partner_quotes(shop_id,created_at desc);
create index partner_quotes_link_date on instalei_partners.partner_quotes(link_id,created_at desc);
alter table instalei_partners.partner_shops enable row level security;
alter table instalei_partners.product_partners enable row level security;
alter table instalei_partners.partner_quotes enable row level security;
revoke all on instalei_partners.partner_shops,instalei_partners.product_partners,instalei_partners.partner_quotes from public,anon,authenticated;

create view instalei_partners.partner_offers as
select p.loja_id as shop_id,l.nome_empresa as shop,l.cidade as city,l.estado as state,p.id as product_id,
  p.nome as product,p.preco as price,p.descricao as description,
  case when jsonb_typeof(p.imagens_url)='array' then p.imagens_url->>0 end as photo,s.commission_percent as rate
from public.produtos p join public.lojas l on l.id=p.loja_id and l.ativo
join instalei_partners.partner_shops m on m.shop_id=l.id and m.enabled
join public.product_affiliate_settings s on s.product_id=p.id and s.shop_id=l.id and s.is_affiliate_enabled
where p.ativo and s.commission_percent>0;
revoke all on instalei_partners.partner_offers from public,anon,authenticated;

create function instalei_partners.partner_directory() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(shops) order by shops.shop),'[]') from
  (select shop_id,shop,city,state,count(*) as products from instalei_partners.partner_offers group by shop_id,shop,city,state) shops
$$;
create function instalei_partners.partner_offers_for(p_shop uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(o) order by o.product),'[]') from instalei_partners.partner_offers o where shop_id=p_shop
$$;
create function instalei_partners.partner_referral(p_link uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(o) from instalei_partners.product_partners a join public.affiliate_profiles f on f.id=a.affiliate_id and f.is_active
    join instalei_partners.partner_offers o using(shop_id,product_id) where a.link_id=p_link
$$;
create function instalei_partners.partner_seller() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
  if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.'; end if;
  return jsonb_build_object('enabled',exists(select 1 from instalei_partners.partner_shops where shop_id=me and enabled),
    'products',coalesce((select jsonb_agg(jsonb_build_object('product_id',p.id,'product',p.nome,'price',p.preco,'active',p.ativo,
      'listed',coalesce(s.is_affiliate_enabled,false),'rate',s.commission_percent) order by p.nome)
      from public.produtos p left join public.product_affiliate_settings s on s.product_id=p.id and s.shop_id=p.loja_id where p.loja_id=me),'[]'),
    'quotes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'product',q.product_name,'rate',q.rate,'buyer',q.buyer_name,
      'email',q.buyer_email,'affiliate',coalesce(u.nome,f.affiliate_slug),'date',q.created_at,'order',q.order_number,'commission',s.commission_value) order by q.created_at desc)
      from instalei_partners.partner_quotes q join instalei_partners.product_partners a on a.link_id=q.link_id
      join public.affiliate_profiles f on f.id=a.affiliate_id left join public.usuarios u on u.id=f.user_id
      left join public.affiliate_sales s on s.id=q.sale_id where q.shop_id=me),'[]'));
end $$;
create function instalei_partners.partner_shop_mode(p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.'; end if;
  insert into instalei_partners.partner_shops(shop_id,enabled) values(auth.uid(),p_enabled)
    on conflict(shop_id) do update set enabled=excluded.enabled;
end $$;
create function instalei_partners.partner_offer_set(p_product uuid,p_rate numeric,p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$
declare p public.produtos%rowtype;
begin
  if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.'; end if;
  select * into strict p from public.produtos where id=p_product and loja_id=auth.uid() for share;
  if p_enabled and (not coalesce(p.ativo,false) or not exists(select 1 from instalei_partners.partner_shops where shop_id=auth.uid() and enabled)) then
    raise exception 'Ative o programa da loja e publique o produto primeiro.'; end if;
  if not p_enabled then
    update public.product_affiliate_settings set is_affiliate_enabled=false where product_id=p.id and shop_id=auth.uid();
    return;
  end if;
  if p_rate is null or p_rate<=0 or p_rate>100 or p_rate<>round(p_rate,2) then raise exception 'Informe um percentual entre 0,01 e 100.'; end if;
  insert into public.product_affiliate_settings(product_id,shop_id,product_name,category,commission_percent,is_affiliate_enabled)
    values(p.id,p.loja_id,p.nome,p.categoria,p_rate,true) on conflict(product_id) do update set shop_id=excluded.shop_id,
    product_name=excluded.product_name,category=excluded.category,commission_percent=excluded.commission_percent,is_affiliate_enabled=true;
end $$;
create function instalei_partners.partner_join(p_shop uuid,p_product uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); profile_id uuid; token uuid;
begin
  if coalesce(public.instalei_account_role(),'') not in ('cliente','tecnico','loja') then raise exception 'Entre como cliente, técnico ou lojista.'; end if;
  if me=p_shop then raise exception 'Escolha um produto de outra loja.'; end if;
  if not exists(select 1 from instalei_partners.partner_offers where shop_id=p_shop and product_id=p_product) then raise exception 'Esta oferta está pausada.'; end if;
  insert into public.affiliate_profiles(user_id,affiliate_slug) values(me,'parceiro-'||gen_random_uuid()) on conflict(user_id) do nothing;
  select id into strict profile_id from public.affiliate_profiles where user_id=me and is_active;
  insert into instalei_partners.product_partners(affiliate_id,shop_id,product_id) values(profile_id,p_shop,p_product)
    on conflict(affiliate_id,shop_id,product_id) do nothing;
  select link_id into strict token from instalei_partners.product_partners where affiliate_id=profile_id and shop_id=p_shop and product_id=p_product;
  return token;
end $$;
create function instalei_partners.partner_links() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('link_id',a.link_id,'shop_id',a.shop_id,'shop',l.nome_empresa,
  'product_id',a.product_id,'product',coalesce(p.nome,'Produto removido'),'rate',o.rate,'active',f.is_active and o.product_id is not null)
  order by l.nome_empresa,p.nome),'[]') from instalei_partners.product_partners a join public.affiliate_profiles f on f.id=a.affiliate_id
  left join public.lojas l on l.id=a.shop_id left join public.produtos p on p.id=a.product_id and p.loja_id=a.shop_id
  left join instalei_partners.partner_offers o on o.shop_id=a.shop_id and o.product_id=a.product_id where f.user_id=auth.uid()
$$;
create function instalei_partners.partner_quote(p_link uuid,p_request uuid,p_name text,p_email text) returns void language plpgsql security definer set search_path='' as $$
declare o jsonb; mail text:=lower(trim(p_email));
begin
  if p_link is null or p_request is null or p_name is null or length(trim(p_name)) not between 2 and 120 or mail is null
    or length(mail)>254 or mail !~ '^[^[:space:]@]+@[^[:space:]@.]+(\.[^[:space:]@.]+)+$' then raise exception 'Confira seu nome e e-mail.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_link::text,0));
  if exists(select 1 from instalei_partners.partner_quotes where id=p_request and link_id=p_link and buyer_email=mail) then return; end if;
  o:=instalei_partners.partner_referral(p_link);
  if o is null then raise exception 'Esta indicação está pausada.'; end if;
  if (select count(*) from instalei_partners.partner_quotes where link_id=p_link and created_at>now()-interval '15 minutes')>=100
    or exists(select 1 from instalei_partners.partner_quotes where link_id=p_link and buyer_email=mail and created_at>now()-interval '2 minutes') then
    raise exception 'Aguarde alguns minutos antes de enviar outra cotação.'; end if;
  insert into instalei_partners.partner_quotes(id,link_id,shop_id,product_id,product_name,rate,buyer_name,buyer_email)
    values(p_request,p_link,(o->>'shop_id')::uuid,(o->>'product_id')::uuid,o->>'product',(o->>'rate')::numeric,trim(p_name),mail);
end $$;
create function instalei_partners.partner_sale(p_quote uuid,p_order text,p_amount numeric) returns void language plpgsql security definer set search_path='' as $$
declare q instalei_partners.partner_quotes%rowtype; sale uuid; affiliate uuid;
begin
  if public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre como lojista.'; end if;
  if p_order is null or length(trim(p_order)) not between 1 and 80 or p_amount is null or p_amount<=0 or p_amount>99999999 or p_amount<>round(p_amount,2) then
    raise exception 'Confira o pedido e o valor vendido.'; end if;
  select * into strict q from instalei_partners.partner_quotes where id=p_quote and shop_id=auth.uid() for update;
  if q.sale_id is not null then
    if q.order_number=trim(p_order) and exists(select 1 from public.affiliate_sales where id=q.sale_id and sale_amount=p_amount) then return; end if;
    raise exception 'Esta cotação já tem venda registrada.';
  end if;
  select affiliate_id into strict affiliate from instalei_partners.product_partners where link_id=q.link_id;
  insert into public.affiliate_sales(affiliate_id,product_id,product_name,sale_amount,commission_percent,commission_value,status,order_id,seller_id,seller_name)
    values(affiliate,q.product_id,q.product_name,p_amount,q.rate,round(p_amount*q.rate/100,2),'pendente',trim(p_order),q.shop_id,
      (select nome_empresa from public.lojas where id=q.shop_id)) returning id into sale;
  update instalei_partners.partner_quotes set order_number=trim(p_order),sale_id=sale where id=q.id;
end $$;

-- Expose only bounded operations. The privileged implementations stay outside the Data API.
do $api$
declare f record;
begin
  for f in select n, args, params, result, guest from (values
    ('partner_directory','','','jsonb',true),('partner_offers_for','p_shop uuid','p_shop','jsonb',true),
    ('partner_referral','p_link uuid','p_link','jsonb',true),('partner_seller','','','jsonb',false),
    ('partner_shop_mode','p_enabled boolean','p_enabled','void',false),
    ('partner_offer_set','p_product uuid,p_rate numeric,p_enabled boolean','p_product,p_rate,p_enabled','void',false),
    ('partner_join','p_shop uuid,p_product uuid','p_shop,p_product','uuid',false),('partner_links','','','jsonb',false),
    ('partner_quote','p_link uuid,p_request uuid,p_name text,p_email text','p_link,p_request,p_name,p_email','void',true),
    ('partner_sale','p_quote uuid,p_order text,p_amount numeric','p_quote,p_order,p_amount','void',false)
  ) api(n,args,params,result,guest) loop
    execute format('create function public.%I(%s) returns %s language sql security invoker set search_path='''' as %L',f.n,f.args,f.result,format('select instalei_partners.%I(%s)',f.n,f.params));
    execute format('revoke all on function public.%I(%s), instalei_partners.%I(%s) from public,anon,authenticated',f.n,f.args,f.n,f.args);
    execute format('grant execute on function public.%I(%s), instalei_partners.%I(%s) to %s',f.n,f.args,f.n,f.args,case when f.guest then 'anon,authenticated' else 'authenticated' end);
  end loop;
end $api$;
grant usage on schema instalei_partners to anon,authenticated;
