-- Only the Asaas sandbox can currently initiate marketplace payments. Keep its
-- reserved/sold quantities independent of stock used for real sales.
create table instalei_commerce.market_sandbox_stock (
  product_id uuid primary key,
  quantity bigint not null check (quantity >= 0)
);
revoke all on instalei_commerce.market_sandbox_stock from public, anon, authenticated;

alter table public.market_checkout_details
  add column sandbox_stock_taken boolean not null default false;
-- Existing financial commitments must count before a new buyer can claim.
update public.market_checkout_details
   set sandbox_stock_taken = true
 where method <> 'NONE' and state in ('creating','pending','received','held','review','releasing','released');
insert into instalei_commerce.market_sandbox_stock (product_id, quantity)
select (item->>'id')::uuid, sum((item->>'quantity')::integer)
  from public.market_checkout_details d
  join public.marketplace_requests r on r.id = d.request_id
  cross join lateral jsonb_array_elements(r.items) item
 where d.sandbox_stock_taken
 group by (item->>'id')::uuid;

create function instalei_commerce.market_sandbox_reserve_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  item record;
  capacity integer;
  releasing boolean := old.sandbox_stock_taken and new.state in ('expired','refunded');
begin
  -- A late provider event after expiry can represent money received after the
  -- next customer reserved the item. Keep it in review until a verified refund.
  if not old.sandbox_stock_taken and old.state in ('expired','review')
     and new.state not in ('expired','review','refunded') then
    new.state := 'review';
    return new;
  end if;
  if not releasing and not (
    old.state = 'ready' and new.state = 'creating' and new.method <> 'NONE' and not old.sandbox_stock_taken
  ) then return new; end if;

  for item in
    select (v->>'id')::uuid as product_id, (v->>'quantity')::integer as qty
      from public.marketplace_requests r cross join lateral jsonb_array_elements(r.items) v
     where r.id = new.request_id order by (v->>'id')::uuid
  loop
    if releasing then
      update instalei_commerce.market_sandbox_stock
         set quantity = quantity - item.qty
       where product_id = item.product_id;
    else
      select p.estoque into capacity
        from public.produtos p join public.lojas l on l.id = p.loja_id
       where p.id = item.product_id and p.loja_id = new.shop_id and p.ativo and l.ativo
       for share of p, l;
      if capacity is null or capacity < item.qty then
        raise exception using errcode = 'PST01', message = 'Estoque insuficiente para iniciar o pagamento.';
      end if;
      insert into instalei_commerce.market_sandbox_stock as inventory (product_id, quantity)
      values (item.product_id, item.qty)
      on conflict (product_id) do update set quantity = inventory.quantity + excluded.quantity
         where inventory.quantity + excluded.quantity <= capacity;
      if not found then
        raise exception using errcode = 'PST01', message = 'Estoque insuficiente para iniciar o pagamento.';
      end if;
    end if;
  end loop;
  new.sandbox_stock_taken := not releasing;
  return new;
end $$;
revoke all on function instalei_commerce.market_sandbox_reserve_stock() from public, anon, authenticated;
create trigger market_sandbox_reserve_stock before update of state on public.market_checkout_details
for each row when (old.state is distinct from new.state)
execute function instalei_commerce.market_sandbox_reserve_stock();

create view public.market_store_financial with (security_invoker=true, security_barrier=true) as
select r.id as request_id, r.shop_id, r.buyer_name, r.created_at, r.status as request_status,
       r.subtotal, d.total, d.method, d.state, d.delivery_state, d.escrow_until
  from public.marketplace_requests r
  left join public.market_checkout_details d on d.request_id = r.id
 where r.shop_id = (select auth.uid());
revoke all on public.market_store_financial from public, anon, authenticated;
grant select on public.market_store_financial to authenticated;
