-- Delivery evidence belongs to the buyer's order from one shop. Browser roles
-- can read the decision but cannot write evidence, payment states or release IDs.
alter table public.market_checkout_details
  add column delivery_state text not null default 'awaiting'
    check (delivery_state in ('awaiting','complete','partial','damaged','missing')),
  add column delivery_recorded_at timestamptz,
  add column escrow_until date,
  add column release_escrows text[] not null default '{}',
  add constraint market_receipt_dated check ((delivery_state='awaiting') = (delivery_recorded_at is null)),
  add constraint market_release_after_receipt check (cardinality(release_escrows)=0 or delivery_state='complete'),
  drop constraint market_checkout_details_state_check,
  add constraint market_checkout_details_state_check check (state in
    ('unavailable','ready','creating','pending','received','held','review','expired','refunded','releasing','released'));
grant select(delivery_state,delivery_recorded_at,escrow_until) on public.market_checkout_details to authenticated;

-- Used only by the authenticated-buyer edge handler after it checks the provider.
-- A release reserves all escrow IDs once, before the first external call.
create function public.market_checkout_delivery(p_request uuid, p_buyer uuid, p_result text, p_escrows text[])
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if p_result='complete' then
    if p_escrows is null or cardinality(p_escrows) not between 1 and 12
      or exists(select from unnest(p_escrows) id where id is null or id !~ '^[a-zA-Z0-9_-]{1,100}$')
      or cardinality(p_escrows)<>(select count(distinct id) from unnest(p_escrows) id) then return false; end if;
    update public.market_checkout_details
       set delivery_state='complete', delivery_recorded_at=now(), release_escrows=p_escrows,
           state='releasing', updated_at=now()
     where request_id=p_request and buyer_id=p_buyer and shop_id<>p_buyer and method<>'NONE'
       and state='held' and delivery_state='awaiting' and cardinality(release_escrows)=0;
  elsif p_result in ('partial','damaged','missing') then
    update public.market_checkout_details
       set delivery_state=p_result, delivery_recorded_at=now(), updated_at=now()
     where request_id=p_request and buyer_id=p_buyer and shop_id<>p_buyer and method<>'NONE'
       and state in ('received','held','review') and delivery_state='awaiting';
  else
    return false;
  end if;
  return found;
end $$;
revoke all on function public.market_checkout_delivery(uuid,uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.market_checkout_delivery(uuid,uuid,text,text[]) to service_role;
