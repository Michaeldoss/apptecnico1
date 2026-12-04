import RetailHome from './RetailHome';
import { useAuth } from '@/context/AuthContext';
import { useMarketPreference } from '@/lib/market-preferences';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, ChevronLeft, ChevronRight, Store } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { categoryOptions, categoryLabel, normalizeSearch, validProductId } from '@/lib/marketplace';
import { formatCurrency } from '@/lib/format';
import MarketLayout, { OfferPhoto, SellLink } from './MarketLayout';

const pageSize = 12;
export default function MarketHome() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const favorites = useMarketPreference(user?.id, 'favorites');
  const isFavorites = params.get('lista') === 'favoritos';
  const term = (params.get('q') || '').trim().slice(0, 100);
  const category = params.get('categoria') || '';
  const shop = params.get('loja');
  const sort = params.get('ordem') || 'recentes';
  const available = params.get('estoque') === '1';
  const page = Math.max(1, Math.min(10000, parseInt(params.get('pagina') || '1', 10) || 1));
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key !== 'pagina') next.delete('pagina');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  const results = useQuery({
    queryKey: ['market-offers', term, category, shop, sort, page, available, isFavorites ? favorites : null],
    queryFn: async () => {
      let query = supabase
        .from('marketplace_offers')
        .select('id,nome,preco,estoque,categoria,marca,modelo,capa,loja,loja_id,cidade,estado', {
          count: 'exact',
        });
      if (isFavorites && !favorites.length) return { offers: [], count: 0 };
      if (isFavorites) query = query.in('id', favorites);
      if (term)
        for (const word of normalizeSearch(term).split(/\s+/).slice(0, 10)) {
          query = query.ilike('busca', '%' + word.replace(/[\\%_]/g, '\\$&') + '%');
        }
      if (category) query = query.eq('categoria', category);
      if (shop && !validProductId(shop)) return { offers: [], count: 0 };
      if (shop) query = query.eq('loja_id', shop);
      if (available) query = query.gt('estoque', 0);
      if (sort === 'menor' || sort === 'maior') query = query.order('preco', { ascending: sort === 'menor' });
      else query = query.order('created_at', { ascending: false });
      const { data, error, count } = await query
        .order('id')
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (error) throw error;
      return { offers: data ?? [], count: count ?? 0 };
    },
  });
  const seller = useQuery({
    queryKey: ['market-seller', shop],
    enabled: validProductId(shop),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('lojas_public')
        .select('nome_empresa,cidade,estado')
        .eq('id', shop!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const filtered = !!(term || category || shop || available || isFavorites || page > 1);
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
              : term
                ? 'Resultados para “' + term + '”'
                : shop
                  ? seller.data?.nome_empresa || 'Anúncios da loja'
                  : category
                    ? categoryLabel(category)
                    : 'Anúncios disponíveis'}
          </h1>
          {seller.data && <p>{[seller.data.cidade, seller.data.estado].filter(Boolean).join(' · ')}</p>}
        </div>
      )}
      <section className="mk-shelf" id="anuncios">
        <div className="mk-section-head">
          <h2>{filtered ? 'Resultados' : 'Anúncios das lojas'}</h2>
          {results.isSuccess && (
            <span>
              {results.data.count} {results.data.count === 1 ? 'anúncio' : 'anúncios'}
            </span>
          )}
        </div>
        <div className="mk-filters">
          <label>
            Categoria
            <select value={category} onChange={(e) => change('categoria', e.target.value)}>
              <option value="">Todas as categorias</option>
              {categoryOptions.map((c) => (
                <option value={c.value} key={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Ordenar por
            <select value={sort} onChange={(e) => change('ordem', e.target.value)}>
              <option value="recentes">Mais recentes</option>
              <option value="menor">Menor preço</option>
              <option value="maior">Maior preço</option>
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
          {filtered && (
            <Link to="/marketplace" className="ux-link">
              Limpar filtros
            </Link>
          )}
        </div>
        {results.isPending ? (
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
                    <strong>{formatCurrency(o.preco)}</strong>
                    <span>{(o.estoque ?? 0) > 0 ? 'Em estoque' : 'Esgotado'}</span>
                  </div>
                </Link>
                <Link className="mk-seller" to={'/marketplace?loja=' + o.loja_id}>
                  <Store size={15} />
                  {o.loja}
                </Link>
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
    </MarketLayout>
  );
}
