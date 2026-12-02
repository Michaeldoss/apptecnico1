-- The pilot requires provider-held funds. Keep direct Pix, manual shipping and
-- fixed-price freight unavailable to storefront sessions.
revoke execute on function public.store_order(uuid,uuid,jsonb,text,text,text,numeric),
 instalei_commerce.store_order(uuid,uuid,jsonb,text,text,text,numeric),
 public.store_dispatch(uuid,text,text),instalei_commerce.store_dispatch(uuid,text,text),
 public.store_delivery(text,numeric,text,text),instalei_commerce.store_delivery(text,numeric,text,text)
 from authenticated;
revoke execute on function public.store_provider(text,uuid,jsonb),instalei_commerce.store_provider(text,uuid,jsonb),
 public.store_event(uuid,text,text,numeric,text,numeric,timestamptz,text),instalei_commerce.store_event(uuid,text,text,numeric,text,numeric,timestamptz,text)
 from service_role;

create table instalei_commerce.parcels (
 label_id uuid primary key, order_id uuid not null references instalei_commerce.orders,
 tracking text, delivered_at timestamptz
);
create index parcels_order on instalei_commerce.parcels(order_id);
create table instalei_commerce.parcel_events (
 label_id uuid not null references instalei_commerce.parcels,
 event text not null, received_at timestamptz not null default now(),event_hash text not null,
 primary key(label_id,event_hash)
);
alter table instalei_commerce.parcels enable row level security;
alter table instalei_commerce.parcel_events enable row level security;
create function instalei_commerce.store_tracking(p_label uuid,p_event text,p_hash text,p_code text,p_delivered timestamptz)
 returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_event not in ('created','pending','released','generated','received','posted','delivered','cancelled','undelivered','paused','suspended') or
 p_hash !~ '^[0-9a-f]{64}$' or length(p_code)>100 then raise exception 'Evento inválido.';end if;
 perform 1 from instalei_commerce.parcels where label_id=p_label for update;
 if not found then return false;end if;
 insert into instalei_commerce.parcel_events(label_id,event,event_hash) values(p_label,p_event,p_hash) on conflict do nothing;
 if found then
  update instalei_commerce.parcels set tracking=coalesce(nullif(p_code,''),tracking),
   delivered_at=coalesce(delivered_at,case when p_event='delivered' then p_delivered end) where label_id=p_label;
 end if;return true;
end $$;
create function public.store_tracking(p_label uuid,p_event text,p_hash text,p_code text,p_delivered timestamptz)
 returns boolean language sql security invoker set search_path='' as $$ select instalei_commerce.store_tracking(p_label,p_event,p_hash,p_code,p_delivered) $$;
revoke all on function public.store_tracking(uuid,text,text,text,timestamptz),instalei_commerce.store_tracking(uuid,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.store_tracking(uuid,text,text,text,timestamptz),instalei_commerce.store_tracking(uuid,text,text,text,timestamptz) to service_role;
create function instalei_commerce.store_parcels(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('tracking',s.tracking,'delivered_at',s.delivered_at,'events',
 (select coalesce(jsonb_agg(jsonb_build_object('event',e.event,'received_at',e.received_at) order by e.received_at),'[]')
 from instalei_commerce.parcel_events e where e.label_id=s.label_id)) order by s.label_id),'[]')
 from instalei_commerce.parcels s join instalei_commerce.orders o on o.id=s.order_id where o.id=p_order and auth.uid() in (o.buyer,o.shop_id)
$$;
create function public.store_parcels(p_order uuid) returns jsonb language sql security invoker set search_path='' as $$select instalei_commerce.store_parcels(p_order)$$;
revoke all on function public.store_parcels(uuid),instalei_commerce.store_parcels(uuid) from public,anon,authenticated;
grant execute on function public.store_parcels(uuid),instalei_commerce.store_parcels(uuid) to authenticated;
