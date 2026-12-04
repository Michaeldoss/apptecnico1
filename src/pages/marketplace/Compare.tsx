import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Columns3, Check, X, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { savePreference, useMarketPreference } from '@/lib/market-preferences';
import { supabase } from '@/integrations/supabase/client';
import { categoryLabel } from '@/lib/marketplace';
import { formatCurrency } from '@/lib/format';
import MarketLayout, { OfferPhoto } from './MarketLayout';

export function CompareToggle({ id, scope, ids }: { id: string; scope?: string; ids: string[] }) {
  const [error, setError] = useState(false);
  const selected = ids.includes(id);
  return (
    <>
      <button
        className="md-compare-toggle"
        aria-pressed={selected}
        disabled={!selected && ids.length >= 3}
        onClick={() => setError(!savePreference(scope, 'compare', id, true))}
      >
        {selected ? <Check size={15} /> : <Columns3 size={15} />} {selected ? 'Selecionado' : 'Comparar'}
      </button>
      {error && <small role="alert">Não foi possível alterar a seleção.</small>}
    </>
  );
}
export function CompareBar() {
  const { user } = useAuth();
  const ids = useMarketPreference(user?.id, 'compare');
  return ids.length ? (
    <aside aria-label="Seleção para comparar" className="md-compare-bar">
      <Columns3 size={18} />
      <span>{ids.length} de 3 selecionados</span>
      <Link to="/marketplace/comparar">
        Ver comparação <ArrowRight size={15} />
      </Link>
    </aside>
  ) : null;
}
export default function Compare() {
  const { user } = useAuth();
  const ids = useMarketPreference(user?.id, 'compare');
  const [error, setError] = useState(false);
  const q = useQuery({
    queryKey: ['market-comparison', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('marketplace_offers')
        .select(
          'id,nome,capa,preco,preco_anterior,categoria,marca,modelo,modelos_compativeis,estoque,loja,cidade,estado,loja_id',
        )
        .in('id', ids);
      if (error) throw error;
      return data ?? [];
    },
  });
  const offers = ids.map((id) => q.data?.find((p) => p.id === id));
  return (
    <MarketLayout>
      <div className="mk-list-title">
        <Link to="/marketplace">Marketplace</Link>
        <h1>Comparar anúncios</h1>
      </div>
      {!ids.length ? (
        <section className="mk-panel">
          <h2>Sua comparação está vazia</h2>
          <p>Marque “Comparar” em até três anúncios para conferir preço, modelo e vendedor lado a lado.</p>
        </section>
      ) : q.isPending ? (
        <p role="status">Consultando anúncios…</p>
      ) : q.isError ? (
        <p role="alert">
          Não foi possível carregar a comparação.{' '}
          <button className="ux-link" onClick={() => void q.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : (
        <div className="md-table-wrap" role="region" aria-label="Comparação de anúncios" tabIndex={0}>
          <table className="md-table">
            <caption className="sr-only">Características por anúncio selecionado</caption>
            <thead>
              <tr>
                <th scope="col">Anúncio</th>
                {offers.map((o, i) => (
                  <th scope="col" key={ids[i]}>
                    {o ? (
                      <>
                        <div className="md-compare-img">
                          <OfferPhoto src={o.capa} name={o.nome} />
                        </div>
                        <Link to={'/marketplace/produto/' + o.id}>{o.nome}</Link>
                      </>
                    ) : (
                      'Anúncio indisponível'
                    )}
                    <button
                      aria-label={'Remover ' + (o?.nome ?? 'anúncio indisponível')}
                      onClick={() => setError(!savePreference(user?.id, 'compare', ids[i], true))}
                    >
                      <X size={13} /> Remover
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                'Preço',
                'Categoria',
                'Marca',
                'Modelo do produto',
                'Máquinas compatíveis',
                'Estoque',
                'Vendedor',
                'Local da loja',
              ].map((label, row) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {offers.map((o, i) => (
                    <td key={ids[i]}>
                      {o
                        ? [
                            formatCurrency(o.preco),
                            categoryLabel(o.categoria),
                            o.marca,
                            o.modelo,
                            o.modelos_compativeis?.join(', '),
                            (o.estoque ?? 0) > 0 ? o.estoque + ' un.' : 'Esgotado',
                            <Link key="loja" to={'/marketplace?loja=' + o.loja_id}>
                              {o.loja}
                            </Link>,
                            [o.cidade, o.estado].filter(Boolean).join(' / '),
                          ][row] || 'Não informado'
                        : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p role="alert">Não foi possível remover o anúncio.</p>}
      <Link className="mk-secondary md-back" to="/marketplace?estoque=1">
        Escolher anúncios
      </Link>
    </MarketLayout>
  );
}
