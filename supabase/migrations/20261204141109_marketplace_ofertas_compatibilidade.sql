alter table public.produtos
  add column modelos_compativeis text[] not null default '{}',
  add column preco_anterior_publicado numeric,
  add column preco_reduzido_em timestamptz;

-- The storefront can only display a reference price observed on this listing.
create function instalei_commerce.registrar_alteracao_anuncio() returns trigger
language plpgsql set search_path='' as $$
begin
  if coalesce(array_ndims(new.modelos_compativeis),1)<>1 or cardinality(new.modelos_compativeis)>40 or exists (
    select from unnest(new.modelos_compativeis) m where m is null or length(trim(m)) not between 1 and 80
  ) then raise exception 'Informe até 40 modelos de máquina, com até 80 caracteres cada.'; end if;
  new.preco_anterior_publicado:=null;
  new.preco_reduzido_em:=null;
  if tg_op='INSERT' then return new; end if;
  if not coalesce(old.ativo,false) or not coalesce(new.ativo,false) or
     coalesce(old.estoque,0)<=0 or coalesce(new.estoque,0)<=0 or old.preco<=0 or new.preco<=0 or
     row(old.loja_id,old.categoria,old.nome,old.marca,old.modelo) is distinct from
     row(new.loja_id,new.categoria,new.nome,new.marca,new.modelo) then return new; end if;
  if new.preco<old.preco and exists(select 1 from public.lojas_public where id=new.loja_id and ativo) then
    new.preco_anterior_publicado:=old.preco;
    new.preco_reduzido_em:=now();
  elsif new.preco=old.preco then
    new.preco_anterior_publicado:=old.preco_anterior_publicado;
    new.preco_reduzido_em:=old.preco_reduzido_em;
  end if;
  return new;
end $$;
revoke all on function instalei_commerce.registrar_alteracao_anuncio() from public;
create trigger registrar_alteracao_anuncio before insert or update on public.produtos
for each row execute function instalei_commerce.registrar_alteracao_anuncio();

create or replace view public.marketplace_offers with (security_invoker=true,security_barrier=true) as
select p.id,p.loja_id,p.nome,p.preco,p.estoque,p.categoria,p.marca,p.modelo,p.created_at,
  l.nome_empresa as loja,l.cidade,l.estado,p.imagens_url->>0 as capa,
  translate(lower(concat_ws(' ',p.nome,p.categoria,p.marca,p.modelo,l.nome_empresa,array_to_string(p.modelos_compativeis,' '))),
    'áàâãéêíóôõúç','aaaaeeiooouc') as busca,
  p.modelos_compativeis,
  array(select regexp_replace(translate(lower(m),'áàâãéêíóôõúç','aaaaeeiooouc'),'[^a-z0-9]','','g')
        from unnest(p.modelos_compativeis) m) as modelos_busca,
  case when p.estoque>0 and p.preco_anterior_publicado>p.preco and p.preco_reduzido_em>=now()-interval '30 days'
       then p.preco_anterior_publicado end as preco_anterior
from public.produtos p join public.lojas_public l on l.id=p.loja_id
where p.ativo and l.ativo and p.preco>0;
