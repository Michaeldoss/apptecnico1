alter table public.produtos
  add column tipo_peca text check (length(trim(tipo_peca)) between 1 and 100),
  add column codigo_peca text check (length(trim(codigo_peca)) between 1 and 100),
  add column prazo_postagem_dias smallint check (prazo_postagem_dias between 0 and 90),
  add column retirada_local boolean not null default false;

create index produtos_categoria_catalogo on public.produtos (categoria, preco, id) where ativo and preco > 0;

create or replace view public.marketplace_offers with (security_invoker=true,security_barrier=true) as
select p.id,p.loja_id,p.nome,p.preco,p.estoque,p.categoria,p.marca,p.modelo,p.created_at,
  l.nome_empresa as loja,l.cidade,l.estado,p.imagens_url->>0 as capa,
  translate(lower(concat_ws(' ',p.nome,p.categoria,p.marca,p.modelo,l.nome_empresa,p.tipo_peca,p.codigo_peca,
    regexp_replace(lower(p.codigo_peca),'[^a-z0-9]','','g'),regexp_replace(lower(p.modelo),'[^a-z0-9]','','g'),
    regexp_replace(lower(p.nome),'[-./_ ]','','g'),
    regexp_replace(lower(array_to_string(p.modelos_compativeis,' ')),'[-./_]','','g'),
    replace(p.categoria,'-',' '), replace(lower(concat_ws(' ',p.tipo_peca,p.nome)),'final de curso','fim de curso'),
    replace(lower(concat_ws(' ',p.tipo_peca,p.nome)),'fim de curso','final de curso'),array_to_string(p.modelos_compativeis,' '))),
    'áàâãéêíóôõúç','aaaaeeiooouc') as busca,
  p.modelos_compativeis,
  array(select regexp_replace(translate(lower(m),'áàâãéêíóôõúç','aaaaeeiooouc'),'[^a-z0-9]','','g')
        from unnest(p.modelos_compativeis) m) as modelos_busca,
  case when p.estoque>0 and p.preco_anterior_publicado>p.preco and p.preco_reduzido_em>=now()-interval '30 days'
       then p.preco_anterior_publicado end as preco_anterior,
  p.tipo_peca,p.codigo_peca,p.prazo_postagem_dias,p.retirada_local,
  translate(lower(trim(p.tipo_peca)),'áàâãéêíóôõúç','aaaaeeiooouc') as tipo_busca
from public.produtos p join public.lojas_public l on l.id=p.loja_id
where p.ativo and l.ativo and p.preco>0;

create view public.marketplace_offer_types with (security_invoker=true,security_barrier=true) as
select categoria,tipo_busca,min(trim(tipo_peca)) as tipo_peca
from public.marketplace_offers where tipo_busca is not null
group by categoria,tipo_busca;
grant select on public.marketplace_offer_types to anon, authenticated;
notify pgrst, 'reload schema';
