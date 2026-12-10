import { SocialCard } from '@/components/reputation/Reputation';
import RetailHome from './RetailHome';
import { useAuth } from '@/context/AuthContext';
import { useMarketPreference } from '@/lib/market-preferences';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, ChevronLeft, ChevronRight, Store } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { categoryGroups, categoryLabel, typesForCategory, dispatchLabel, normalizeSearch, validProductId } from '@/lib/marketplace';
import { DetailedFilters, Price, readPrice, modelKey } from './Discovery';
import { CompareToggle, CompareBar } from './Compare';
import ReferenceMatches from './ReferenceMatches';
import MarketLayout, { OfferPhoto, SellLink } from './MarketLayout';

const pageSize = 12;
export default function MarketHome() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const favorites = useMarketPreference(user?.id, 'favorites');
  const compare = useMarketPreference(user?.id, 'compare');
  const deals = params.get('ofertas') === '1';
  const min = readPrice(params.get('min')),
    max = readPrice(params.get('max'));
  const brand = (params.get('marca') || '').trim().slice(0, 80);
  const machine = (params.get('maquina') || '').trim().slice(0, 80);
  const invalid =
    Number.isNaN(min) ||
    Number.isNaN(max) ||
    (min !== null && max !== null && min > max) ||
    (!!machine && !modelKey(machine));
  const isFavorites = params.get('lista') === 'favoritos';
  const term = (params.get('q') || '').trim().slice(0, 100);
  const category = params.get('categoria') || '';
  const type = category ? (params.get('tipo') || '').slice(0,100) : '';
  const otherTypes = !!category && !type && params.get('grupo_tipo') === 'outros';
  const pickup = params.get('retirada') === '1';
  const types = useQuery({
    queryKey: ['market-category-types',category],
    enabled: !!category,
    queryFn: async () => {
      const options: {tipo_peca:string;tipo_busca:string}[] = [];
      const batch = 500;
      for (let start=0; ; start+=batch) {
        const {data,error} = await supabase.from('marketplace_offer_types')
          .select('tipo_peca,tipo_busca').eq('categoria',category)
          .order('tipo_peca').order('tipo_busca').range(start,start+batch-1);
        if(error) throw error;
        options.push(...data);
        if(data.length < batch) return options;
      }
    },
  });
  const shop = params.get('loja');
  const sort = params.get('ordem') || 'recentes';
  const available = params.get('estoque') === '1';
  const page = Math.max(1, Math.min(10000, parseInt(params.get('pagina') || '1', 10) || 1));
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key === 'categoria' || key === 'tipo') next.delete('grupo_tipo');
    if (key === 'categoria' || key === 'grupo_tipo') next.delete('tipo');
    if (key !== 'pagina') next.delete('pagina');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  const results = useQuery({
    queryKey: [
      'market-offers',
      term,
      category, type, otherTypes, pickup,
      shop,
      sort,
      page,
      available,
      deals,
      params.get('min'),
      params.get('max'),
      brand,
      machine,
      isFavorites ? favorites : null,
    ],
    queryFn: async () => {
      if (invalid) return { offers: [], count: 0 };
      let query = supabase
        .from('marketplace_offers')
        .select(
          'id,nome,preco,estoque,categoria,marca,modelo,capa,loja,loja_id,cidade,estado,preco_anterior,modelos_compativeis,tipo_peca,codigo_peca,prazo_postagem_dias,retirada_local',
          {
            count: 'exact',
          },
        );
      if (isFavorites && !favorites.length) return { offers: [], count: 0 };
      if (isFavorites) query = query.in('id', favorites);
      if (term)
        for (const word of (normalizeSearch(term).match(/[a-z0-9]+/g) ?? [term]).slice(0, 20)) {
          query = query.ilike('busca', '%' + word.replace(/[\\%_]/g, '\\$&') + '%');
        }
      if (deals) query = query.not('preco_anterior', 'is', null);
      if (min !== null) query = query.gte('preco', min);
      if (max !== null) query = query.lte('preco', max);
      if (brand) query = query.ilike('marca', '%' + brand.replace(/[\\%_]/g, '\\$&') + '%');
      if (machine) query = query.contains('modelos_busca', [modelKey(machine)]);
      if (type) query = query.eq('tipo_busca', type);
      if (otherTypes) {
        const standard = typesForCategory(category).map(name => '"' + normalizeSearch(name) + '"');
        if (standard.length) query = query.or('tipo_busca.is.null,tipo_busca.not.in.(' + standard.join(',') + ')');
      }
      if (pickup) query = query.eq('retirada_local', true);
      if (category) query = query.eq('categoria', category);
      if (shop && !validProductId(shop)) return { offers: [], count: 0 };
      if (shop) query = query.eq('loja_id', shop);
      if (available) query = query.gt('estoque', 0);
      if (sort === 'menor' || sort === 'maior') query = query.order('preco', { ascending: sort === 'menor' });
      else if (sort === 'postagem') query = query.order('prazo_postagem_dias', { ascending: true, nullsFirst: false }).order('preco');
      else query = query.order('created_at', { ascending: false });
      const { data, error, count } = await query
        .order('id')
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (error) throw error;
      return { offers: data ?? [], count: count ?? 0 };
    },
  });
  const filtered = !!(
    term ||
    category || pickup || sort !== 'recentes' ||
    shop ||
    available ||
    isFavorites ||
    deals ||
    min !== null ||
    max !== null ||
    brand ||
    machine ||
    page > 1
  );
  return (
    <MarketLayout>
      {!filtered ? (
        <RetailHome />
      ) : (
        <div className="mk-list-title">
          <Link to="/marketplace">Marketplace</Link>
          <h1>
            {isFavorites
              ? 'Meus favoritos'
              : deals
                ? 'Ofertas das lojas'
                : machine
                  ? 'Peças para ' + machine
                  : term
                    ? 'Resultados para “' + term + '”'
                    : shop
                      ? 'Produtos da loja'
                      : category
                        ? categoryLabel(category)
                        : 'Anúncios disponíveis'}
          </h1>
          {deals && <p>Anúncios em estoque cujo preço caiu nos últimos 30 dias.</p>}
          {machine && <p>Compatibilidade informada pela loja para este modelo.</p>}
        </div>
      )}
      {shop && validProductId(shop) && <SocialCard key={shop} role="loja" id={shop} compact/>}
      <section className="mk-shelf" id="anuncios">
        <div className="mk-section-head">
          <h2>{filtered ? 'Resultados' : 'Anúncios das lojas'}</h2>
          {results.isSuccess && (
            <span>
              {results.data.count} {results.data.count === 1 ? 'anúncio' : 'anúncios'}
            </span>
          )}
        </div>
        {category && <form className="mk-category-search" role="search" aria-label={'Pesquisar em '+categoryLabel(category)} onSubmit={e=>{
          e.preventDefault(); change('q',String(new FormData(e.currentTarget).get('termo') ?? '').trim());
        }}>
          <label>Buscar em {categoryLabel(category)}
            <input name="termo" key={category + ':' + term} defaultValue={term} maxLength={100} type="search"
              placeholder={category === 'sensores' ? 'Ex.: sensor LC, HR-120 ou fim de curso' : 'Tipo, código da peça ou modelo da máquina'}/>
          </label><button className="mk-primary">Buscar</button>
        </form>}
        <div className="mk-filters">
          <label>
            Categoria
            <select aria-label="Categoria" value={category} onChange={(e) => change('categoria', e.target.value)}>
              <option value="">Todas as categorias</option>
              {categoryGroups.map(group=><optgroup key={group.label} label={group.label}>{group.categories.map((c) => (
                <option value={c.value} key={c.value}>
                  {c.label}
                </option>
              ))}</optgroup>)}
            </select>
          </label>
          {category && <label>
            Tipo de produto
            <select aria-label="Tipo de produto" value={type ? 'tipo:' + type : otherTypes ? 'outros' : ''}
              onChange={e => {
                const selected = e.target.value;
                if (selected === 'outros') change('grupo_tipo', 'outros');
                else change('tipo', selected.slice(5));
              }}>
              <option value="">Todos os tipos</option>
              {type && !types.data?.some(t => t.tipo_busca === type) && <option value={'tipo:' + type}>{type}</option>}
              {types.data?.filter(t => t.tipo_busca !== 'outros' || t.tipo_busca === type).map(t =>
                <option key={t.tipo_busca} value={'tipo:' + t.tipo_busca}>{t.tipo_peca}</option>)}
              <option value="outros">Outros</option>
            </select>
          </label>}
          <label>
            Ordenar por
            <select aria-label="Ordenar por" value={sort} onChange={(e) => change('ordem', e.target.value)}>
              <option value="recentes">Mais recentes</option>
              <option value="menor">Menor preço</option>
              <option value="maior">Maior preço</option>
              <option value="postagem">Menor prazo de postagem</option>
            </select>
          </label>
          <label className="mk-check">
            <input
              type="checkbox"
              checked={available}
              onChange={(e) => change('estoque', e.target.checked ? '1' : '')}
            />{' '}
            Em estoque
          </label>
          <label className="mk-check"><input type="checkbox" checked={pickup} onChange={e => change('retirada', e.target.checked ? '1' : '')}/> Retirada na loja</label>
          {shop && <button type="button" className="ux-link" onClick={()=>change('loja','')}>Buscar em todas as lojas</button>}
          {filtered && (
            <Link to="/marketplace" className="ux-link">
              Limpar filtros
            </Link>
          )}
        </div>
        <DetailedFilters key={params.toString()} params={params} apply={setParams} />
        {invalid ? (
          <p role="alert">Confira o modelo e os limites de preço nos filtros.</p>
        ) : results.isPending ? (
          <p role="status">Carregando anúncios…</p>
        ) : results.isError ? (
          <p role="alert">
            Não foi possível buscar os anúncios.{' '}
            <button className="ux-link" onClick={() => void results.refetch()}>
              Tentar novamente
            </button>
          </p>
        ) : results.data.offers.length ? (
          <div className="mk-grid">
            {results.data.offers.map((o) => (
              <article className="mk-card" key={o.id}>
                <Link className="mk-card-link" to={'/marketplace/produto/' + o.id}>
                  <div className="mk-image">
                    <OfferPhoto src={o.capa} name={o.nome} />
                  </div>
                  <div className="mk-card-info">
                    <small>{categoryLabel(o.categoria)}</small>
                    <h3>{o.nome}</h3>
                    {(o.tipo_peca || o.codigo_peca) && <span>{[o.tipo_peca, o.codigo_peca && 'Cód. ' + o.codigo_peca].filter(Boolean).join(' · ')}</span>}
                    <Price current={o.preco} previous={o.preco_anterior} />
                    {o.prazo_postagem_dias != null && <span>{dispatchLabel(o.prazo_postagem_dias)}</span>}
                    {o.retirada_local && <span>Retirada na loja{[o.cidade,o.estado].filter(Boolean).length ? ' · '+[o.cidade,o.estado].filter(Boolean).join('/') : ''}</span>}
                    <span>{(o.estoque ?? 0) > 0 ? 'Em estoque' : 'Esgotado'}</span>
                  </div>
                </Link>
                <Link className="mk-seller" to={'/marketplace?loja=' + o.loja_id}>
                  <Store size={15} />
                  {o.loja}
                </Link>
                <CompareToggle id={o.id} scope={user?.id} ids={compare} />
              </article>
            ))}
          </div>
        ) : (
          <div className="mk-empty">
            <Boxes size={30} aria-hidden="true" />
            <div>
              <h3>
                {isFavorites && !favorites.length
                  ? 'Você ainda não salvou favoritos'
                  : deals
                    ? 'Nenhuma oferta para esta seleção'
                    : filtered
                      ? 'Nenhum anúncio para esta seleção'
                      : 'Ainda não há anúncios publicados'}
              </h3>
              <p>
                {isFavorites && !favorites.length
                  ? 'Use o coração na página de um anúncio para guardá-lo neste navegador.'
                  : filtered
                    ? 'Experimente outra categoria ou procure pelo modelo da máquina.'
                    : 'Os produtos aparecem aqui assim que uma loja publica. Você também pode consultar os códigos das peças no catálogo de referência.'}
              </p>
              {machine && (
                <p>
                  <Link className="ux-link" to={'/marketplace?' + new URLSearchParams({ q: machine })}>
                    Procurar “{machine}” nos anúncios
                  </Link>
                </p>
              )}
              {filtered && !isFavorites && <p><Link className="ux-link" to="/catalogo-de-pecas">Conferir códigos no catálogo de peças</Link></p>}
              {filtered ? (
                <Link className="ux-link" to="/marketplace">
                  Ver todos os anúncios
                </Link>
              ) : (
                <div className="mk-links">
                  <SellLink className="ux-link">Publicar um anúncio</SellLink>
                  <Link className="ux-link" to="/catalogo-de-pecas">
                    Consultar peças por código
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
        {results.isSuccess && (page > 1 || results.data.count > pageSize) && (
          <nav className="mk-pages" aria-label="Paginação">
            <button disabled={page <= 1} onClick={() => change('pagina', String(page - 1))}>
              <ChevronLeft size={16} /> Anterior
            </button>
            <span>Página {page}</span>
            <button
              disabled={page * pageSize >= results.data.count}
              onClick={() => change('pagina', String(page + 1))}
            >
              Próxima <ChevronRight size={16} />
            </button>
          </nav>
        )}
      </section>
      {results.isSuccess && results.data.count === 0 && !invalid && !isFavorites && !shop && !deals && !pickup && !category && (
        <ReferenceMatches term={term || machine} />
      )}
      <CompareBar />
    </MarketLayout>
  );
}
