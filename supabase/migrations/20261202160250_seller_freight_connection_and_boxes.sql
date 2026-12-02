alter table public.lojas add column cep_postagem text check (cep_postagem ~ '^[0-9]{8}$');
alter table public.produtos add column peso_liquido_kg numeric(9,3) check (peso_liquido_kg>0 and (peso_kg is null or peso_kg>=peso_liquido_kg)),
 add column caixas_por_quantidade jsonb not null default '[]';

create function instalei_commerce.validate_boxes() returns trigger language plpgsql set search_path='' as $$
declare b jsonb; units numeric; quantities integer[]:='{}';
begin
 if jsonb_typeof(new.caixas_por_quantidade)<>'array' or jsonb_array_length(new.caixas_por_quantidade)>100 then raise exception 'Confira as caixas do produto.';end if;
 for b in select value from jsonb_array_elements(new.caixas_por_quantidade) loop
  if not (b ?& array['units','weight','width','height','length']) or exists(select 1 from jsonb_each(b) e where jsonb_typeof(e.value)<>'number') then raise exception 'Preencha a quantidade, o peso bruto e as medidas de cada caixa.';end if;
  units:=(b->>'units')::numeric;
  if units not between 2 and 999 or units<>trunc(units) or units::integer=any(quantities) or least((b->>'weight')::numeric,(b->>'width')::numeric,(b->>'height')::numeric,(b->>'length')::numeric)<=0
   or (b->>'weight')::numeric < new.peso_liquido_kg*units then raise exception 'Confira as quantidades e o peso das caixas.';end if;
  quantities:=array_append(quantities,units::integer);
 end loop;
 return new;
end $$;
create trigger product_box_validation before insert or update of caixas_por_quantidade,peso_liquido_kg on public.produtos for each row execute function instalei_commerce.validate_boxes();
revoke all on function instalei_commerce.validate_boxes() from public,anon,authenticated;
create table instalei_commerce.freight_accounts(
 shop uuid primary key references public.lojas(id),secret_id uuid,expires_at timestamptz,version uuid not null default gen_random_uuid(),
 state_hash text unique,state_until timestamptz,refresh_until timestamptz,disabled boolean not null default false,needs_auth boolean not null default false);
alter table instalei_commerce.freight_accounts enable row level security;
revoke all on instalei_commerce.freight_accounts from public,anon,authenticated;
create function instalei_commerce.freight_auth(p_shop uuid,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a instalei_commerce.freight_accounts%rowtype; sec uuid; body jsonb;
begin
 if p_action in('start','disconnect') then insert into instalei_commerce.freight_accounts(shop) values(p_shop) on conflict do nothing;end if;
 select * into a from instalei_commerce.freight_accounts where shop=p_shop for update;
 if p_action='status' then return jsonb_build_object('connected',a.secret_id is not null and not a.needs_auth,'reconnect',coalesce(a.needs_auth,false),'disabled',coalesce(a.disabled,false));end if;
 if a.shop is null then return null;end if;
 if p_action='start' then
  update instalei_commerce.freight_accounts set state_hash=p_data->>'hash',state_until=now()+interval '10 minutes' where shop=p_shop;return '{}';
 elsif p_action='consume' then
  if a.state_hash is null or a.state_hash is distinct from p_data->>'hash' or a.state_until<=now() then raise exception 'Autorização vencida.';end if;
  update instalei_commerce.freight_accounts set state_hash=null,state_until=null,version=gen_random_uuid(),refresh_until=null where shop=p_shop returning version into a.version;
  return jsonb_build_object('version',a.version);
 elsif p_action='disconnect' then
  delete from vault.secrets where id=a.secret_id;
  update instalei_commerce.freight_accounts set secret_id=null,disabled=true,needs_auth=false,state_hash=null,state_until=null,refresh_until=null,version=gen_random_uuid() where shop=p_shop;return '{}';
 elsif p_action='read' then
  if a.secret_id is null or a.needs_auth then return jsonb_build_object('disabled',a.disabled,'reconnect',a.needs_auth);end if;
  select decrypted_secret::jsonb into strict body from vault.decrypted_secrets where id=a.secret_id;
  return jsonb_build_object('access',body->>'access','version',a.version,'expires',a.expires_at);
 end if;
 if a.version is distinct from (p_data->>'version')::uuid then return '{"conflict":true}';end if;
 if p_action='claim' then
  if a.secret_id is null or a.needs_auth or a.disabled or a.refresh_until>now() then return '{"conflict":true}';end if;
  select decrypted_secret::jsonb into strict body from vault.decrypted_secrets where id=a.secret_id;
  update instalei_commerce.freight_accounts set refresh_until=now()+interval '30 seconds' where shop=p_shop;
  return jsonb_build_object('refresh',body->>'refresh');
 elsif p_action='invalid' then
  update instalei_commerce.freight_accounts set needs_auth=true,refresh_until=null where shop=p_shop;return '{}';
 elsif p_action='save' then
  body:=p_data->'tokens';
  if coalesce(length(body->>'access'),0)<8 or coalesce(length(body->>'refresh'),0)<8 or (p_data->>'expires') is null then raise exception 'Autorização incompleta.';end if;
  sec:=a.secret_id;
  if sec is null then select vault.create_secret(body::text) into sec;else perform vault.update_secret(sec,body::text);end if;
  update instalei_commerce.freight_accounts set secret_id=sec,expires_at=(p_data->>'expires')::timestamptz,version=gen_random_uuid(),refresh_until=null,disabled=false,needs_auth=false where shop=p_shop;return '{}';
 end if;raise exception 'Operação desconhecida.';
end $$;
create function public.store_freight_auth(p_shop uuid,p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select instalei_commerce.freight_auth(p_shop,p_action,p_data)$$;
revoke all on function public.store_freight_auth(uuid,text,jsonb),instalei_commerce.freight_auth(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.store_freight_auth(uuid,text,jsonb),instalei_commerce.freight_auth(uuid,text,jsonb) to service_role;
