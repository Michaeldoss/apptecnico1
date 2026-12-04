-- Only published listings from active sellers belong in the retail storefront.
create view public.marketplace_offers with (security_invoker=true,security_barrier=true) as
select p.id,p.loja_id,p.nome,p.preco,p.estoque,p.categoria,p.marca,p.modelo,p.created_at,
  l.nome_empresa as loja,l.cidade,l.estado,p.imagens_url->>0 as capa,
  translate(lower(concat_ws(' ',p.nome,p.categoria,p.marca,p.modelo,l.nome_empresa)),
    'áàâãéêíóôõúç','aaaaeeiooouc') as busca
from public.produtos p join public.lojas_public l on l.id=p.loja_id
where p.ativo and l.ativo and p.preco>0;
grant select on public.marketplace_offers to anon,authenticated;

create table public.marketplace_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users(id),
  shop_id uuid not null references public.lojas(id),
  batch_id uuid not null,
  fingerprint text not null,
  shop_name text not null,
  buyer_name text not null,
  items jsonb not null,
  subtotal numeric not null check(subtotal>0),
  status text not null default 'requested' check(status in ('requested','available','unavailable','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(buyer_id,batch_id,shop_id)
);
create index marketplace_requests_buyer on public.marketplace_requests(buyer_id,created_at desc);
create index marketplace_requests_seller on public.marketplace_requests(shop_id,created_at desc);
alter table public.marketplace_requests enable row level security;
revoke all on public.marketplace_requests from public,anon,authenticated;
grant select on public.marketplace_requests to authenticated;
create policy participants_read_request on public.marketplace_requests for select to authenticated
using (buyer_id=(select auth.uid()) or shop_id=(select auth.uid()));

-- Purchase requests are informational. They do not charge, reserve inventory, create an order or authorize dispatch.
create function instalei_commerce.marketplace_request(p_batch uuid,p_lines jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); buyer text; lines jsonb:='[]'; input jsonb; offer record; qty integer;
begin
  if me is null or coalesce(public.instalei_account_role(),'') not in ('cliente','loja','tecnico') then
    raise exception 'Entre com uma conta de comprador.'; end if;
  if p_batch is null or jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Confira os itens da compra.'; end if;
  if jsonb_array_length(p_lines) not between 1 and 50 or
    (select count(distinct v->>'id') from jsonb_array_elements(p_lines) v)<>jsonb_array_length(p_lines)
    then raise exception 'Confira os itens da compra.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,49));
  if exists(select 1 from public.marketplace_requests where buyer_id=me and batch_id=p_batch) then
    if not exists(select 1 from public.marketplace_requests where buyer_id=me and batch_id=p_batch and fingerprint=md5(p_lines::text))
      then raise exception 'Revise a solicitação e envie novamente.'; end if;
    return;
  end if;
  if (select count(distinct batch_id) from public.marketplace_requests where buyer_id=me and created_at>now()-interval '1 hour')>=12
    then raise exception 'Limite de solicitações atingido. Tente mais tarde.'; end if;
  select coalesce(nullif(trim(u.nome),''),'Comprador Instalei') into buyer from public.usuarios u where u.id=me;
  for input in select value from jsonb_array_elements(p_lines) order by value->>'id' loop
    select p.id,p.nome,p.estoque,p.preco,p.loja_id,l.nome_empresa into offer from public.produtos p
      join public.lojas l on l.id=p.loja_id where p.id=(input->>'id')::uuid and p.ativo and l.ativo and p.preco>0 for share of p,l;
    if not found then raise exception 'Um anúncio saiu de venda. Revise o carrinho.'; end if;
    if offer.loja_id=me then raise exception 'Escolha anúncios de outra loja para comprar.'; end if;
    if coalesce(input->>'quantity','') !~ '^[1-9][0-9]{0,5}$' then raise exception 'Confira as quantidades.'; end if;
    qty:=(input->>'quantity')::integer;
    if qty>coalesce(offer.estoque,0) then raise exception 'O estoque mudou. Revise o carrinho.'; end if;
    if offer.preco is distinct from (input->>'price')::numeric then raise exception 'O preço mudou. Revise o carrinho.'; end if;
    lines:=lines||jsonb_build_array(jsonb_build_object('id',offer.id,'name',offer.nome,'quantity',qty,'price',offer.preco,
      'shop_id',offer.loja_id,'shop_name',offer.nome_empresa,'referral',(
        select a.link_id from instalei_partners.product_partners a
        join public.affiliate_profiles f on f.id=a.affiliate_id and f.is_active and f.user_id<>me
        join instalei_partners.partner_offers o using(shop_id,product_id)
        where a.link_id::text=input->>'referral' and a.product_id=offer.id and a.shop_id=offer.loja_id)));
  end loop;
  insert into public.marketplace_requests(buyer_id,shop_id,batch_id,fingerprint,shop_name,buyer_name,items,subtotal)
    select me,(v->>'shop_id')::uuid,p_batch,md5(p_lines::text),v->>'shop_name',coalesce(buyer,'Comprador Instalei'),
      jsonb_agg(v-'shop_id'-'shop_name' order by v->>'id'),sum((v->>'price')::numeric*(v->>'quantity')::integer)
    from jsonb_array_elements(lines) v group by v->>'shop_id',v->>'shop_name';
end $$;
create function instalei_commerce.marketplace_request_update(p_id uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.marketplace_requests set status=p_status, updated_at=now() where id=p_id and
   ((buyer_id=auth.uid() and p_status='cancelled' and status in ('requested','available')) or
    (shop_id=auth.uid() and p_status in ('available','unavailable') and status='requested'));
  if not found then raise exception 'Solicitação indisponível para esta ação.'; end if;
end $$;
create function public.marketplace_request(p_batch uuid,p_lines jsonb) returns void
language sql security invoker set search_path='' as $$ select instalei_commerce.marketplace_request(p_batch,p_lines) $$;
create function public.marketplace_request_update(p_id uuid,p_status text) returns void
language sql security invoker set search_path='' as $$ select instalei_commerce.marketplace_request_update(p_id,p_status) $$;
revoke all on function instalei_commerce.marketplace_request(uuid,jsonb),instalei_commerce.marketplace_request_update(uuid,text),
 public.marketplace_request(uuid,jsonb),public.marketplace_request_update(uuid,text) from public,anon,authenticated;
grant usage on schema instalei_commerce to authenticated;
grant execute on function instalei_commerce.marketplace_request(uuid,jsonb),instalei_commerce.marketplace_request_update(uuid,text),
 public.marketplace_request(uuid,jsonb),public.marketplace_request_update(uuid,text) to authenticated;

create table public.marketplace_questions (
  id uuid primary key,
  product_id uuid not null,
  product_name text not null,
  shop_id uuid not null references public.lojas(id),
  buyer_id uuid not null references auth.users(id),
  question text not null check(char_length(trim(question)) between 5 and 1200),
  answer text check(char_length(trim(answer)) between 1 and 1200),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index marketplace_questions_shop on public.marketplace_questions(shop_id,created_at desc);
create index marketplace_questions_buyer on public.marketplace_questions(buyer_id,created_at desc);
alter table public.marketplace_questions enable row level security;
revoke all on public.marketplace_questions from public,anon,authenticated;
grant select on public.marketplace_questions to authenticated;
create policy participants_read_questions on public.marketplace_questions for select to authenticated
using (buyer_id=(select auth.uid()) or shop_id=(select auth.uid()));

create function instalei_commerce.marketplace_ask(p_id uuid,p_product uuid,p_question text) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); offer record;
begin
  if me is null or coalesce(public.instalei_account_role(),'') not in ('cliente','tecnico','loja')
    then raise exception 'Entre com uma conta de comprador.'; end if;
  if p_id is null or coalesce(char_length(trim(p_question)),0) not between 5 and 1200 then raise exception 'Confira a pergunta.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,50));
  if exists(select 1 from public.marketplace_questions where id=p_id and buyer_id=me and product_id=p_product and question=trim(p_question)) then return; end if;
  select p.nome,p.loja_id into offer from public.produtos p join public.lojas l on l.id=p.loja_id
    where p.id=p_product and p.ativo and l.ativo and p.preco>0 and p.loja_id<>me;
  if not found then raise exception 'Anúncio indisponível para perguntas.'; end if;
  if (select count(*) from public.marketplace_questions where buyer_id=me and created_at>now()-interval '1 hour')>=20
    then raise exception 'Limite de perguntas atingido. Tente mais tarde.'; end if;
  insert into public.marketplace_questions(id,product_id,product_name,shop_id,buyer_id,question)
  values(p_id,p_product,offer.nome,offer.loja_id,me,trim(p_question));
end $$;
create function instalei_commerce.marketplace_answer(p_id uuid,p_answer text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(char_length(trim(p_answer)),0) not between 1 and 1200 then raise exception 'Confira a resposta.'; end if;
  update public.marketplace_questions set answer=trim(p_answer),answered_at=now()
   where id=p_id and shop_id=auth.uid() and answer is null;
  if not found then raise exception 'Pergunta indisponível para resposta.'; end if;
end $$;
create function public.marketplace_ask(p_id uuid,p_product uuid,p_question text) returns void
language sql security invoker set search_path='' as $$ select instalei_commerce.marketplace_ask(p_id,p_product,p_question) $$;
create function public.marketplace_answer(p_id uuid,p_answer text) returns void
language sql security invoker set search_path='' as $$ select instalei_commerce.marketplace_answer(p_id,p_answer) $$;
revoke all on function instalei_commerce.marketplace_ask(uuid,uuid,text),instalei_commerce.marketplace_answer(uuid,text),
 public.marketplace_ask(uuid,uuid,text),public.marketplace_answer(uuid,text) from public,anon,authenticated;
grant execute on function instalei_commerce.marketplace_ask(uuid,uuid,text),instalei_commerce.marketplace_answer(uuid,text),
 public.marketplace_ask(uuid,uuid,text),public.marketplace_answer(uuid,text) to authenticated;
