-- Draft quotes are created by the server after matching freight with the carrier.
create table public.market_checkout_quotes (
 id uuid primary key, buyer_id uuid not null references auth.users, lines jsonb not null,
 address jsonb not null, shops jsonb not null, created_at timestamptz not null default now(),
 confirmed_at timestamptz
);
create index market_checkout_quote_buyer on public.market_checkout_quotes(buyer_id,created_at);
alter table public.market_checkout_quotes enable row level security;
revoke all on public.market_checkout_quotes from public,anon,authenticated;
grant select,insert,delete on public.market_checkout_quotes to service_role;

create table public.market_checkout_details (
 request_id uuid primary key references public.marketplace_requests,
 buyer_id uuid not null references auth.users, shop_id uuid not null references public.lojas,
 address jsonb not null, shipping text not null, freight numeric(12,2) check(freight>=0),
 days integer check(days>=0), total numeric(12,2) check(total>0),
 preferred_method text not null default 'NONE' check(preferred_method in ('PIX','CREDIT_CARD','NONE')),
 max_installments smallint not null default 1 check(max_installments in (1,3,12)),
 method text not null check(method in ('PIX','CREDIT_CARD','NONE')),
 state text not null check(state in ('unavailable','ready','creating','pending','received','held','review','expired','refunded')),
 provider_id text unique, pay_url text, updated_at timestamptz not null default now(),
 check ((freight is null) = (total is null))
);
alter table public.market_checkout_details enable row level security;
revoke all on public.market_checkout_details from public,anon,authenticated;
grant select(request_id,buyer_id,shop_id,address,shipping,freight,days,total,method,state,max_installments,preferred_method,updated_at) on public.market_checkout_details to authenticated;
grant select,update on public.market_checkout_details to service_role;
create policy checkout_participants on public.market_checkout_details for select to authenticated
using(buyer_id=(select auth.uid()) or shop_id=(select auth.uid()));

create function instalei_commerce.market_checkout_confirm(p_quote uuid) returns void
language plpgsql security definer set search_path='' as $$
declare q public.market_checkout_quotes; r public.marketplace_requests; s jsonb; fee numeric;
begin
 select * into q from public.market_checkout_quotes where id=p_quote and buyer_id=auth.uid() for update;
 if not found then raise exception 'Revisão indisponível para esta conta.';end if;
 if q.confirmed_at is not null then return;end if;
 if q.created_at<=now()-interval '10 minutes' then raise exception 'Cotação expirada. Confira a entrega novamente.';end if;
 perform instalei_commerce.marketplace_request(q.id,q.lines);
 for r in select * from public.marketplace_requests where batch_id=q.id and buyer_id=q.buyer_id loop
  s:=q.shops->r.shop_id::text;
  if s is null or (s->>'subtotal')::numeric is distinct from r.subtotal then raise exception 'O preço mudou. Confira a compra novamente.';end if;
  fee:=(s->>'freight')::numeric;
  insert into public.market_checkout_details(request_id,buyer_id,shop_id,address,shipping,freight,days,total,max_installments,preferred_method,method,state)
   values(r.id,r.buyer_id,r.shop_id,q.address,s->>'service',fee,(s->>'days')::integer,r.subtotal+fee,coalesce((s->>'maxInstallments')::integer,1),coalesce(s->>'preferred','NONE'),s->>'method',
   case when s->>'method'='NONE' then 'unavailable' else 'ready' end);
 end loop;
 update public.market_checkout_quotes set confirmed_at=now() where id=q.id;
end $$;
create function public.market_checkout_confirm(p_quote uuid) returns void language sql security invoker set search_path=''
 as $$ select instalei_commerce.market_checkout_confirm(p_quote) $$;
revoke all on function public.market_checkout_confirm(uuid),instalei_commerce.market_checkout_confirm(uuid) from public,anon;
grant execute on function public.market_checkout_confirm(uuid),instalei_commerce.market_checkout_confirm(uuid) to authenticated;

-- Serialize cancellation and payment initiation on the same request.
create function public.market_checkout_claim(p_request uuid,p_buyer uuid) returns boolean
 language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.marketplace_requests where id=p_request and buyer_id=p_buyer and status in ('requested','available') for update;
 if not found then return false;end if;
 update public.market_checkout_details set state='creating',updated_at=now()
 where request_id=p_request and buyer_id=p_buyer and state='ready' and method<>'NONE' and total>0;
 return found;
end $$;
revoke all on function public.market_checkout_claim(uuid,uuid) from public,anon,authenticated;
grant execute on function public.market_checkout_claim(uuid,uuid) to service_role;
create function instalei_commerce.check_pending_payment() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status in ('cancelled','unavailable') and new.status<>old.status and exists(
 select from public.market_checkout_details where request_id=old.id and state not in ('unavailable','ready','expired','refunded')) then
 raise exception 'Confira a situação do pagamento antes de cancelar.';end if;
 return new;
end $$;
revoke all on function instalei_commerce.check_pending_payment() from public;
create trigger market_checkout_cancel before update of status on public.marketplace_requests for each row execute function instalei_commerce.check_pending_payment();

-- Expired drafts contain address information and are not needed for purchase history.
select cron.schedule('instalei-market-checkout-limpar-revisoes','23 * * * *',
  $cleanup$delete from public.market_checkout_quotes where created_at<now()-interval '24 hours'$cleanup$);
