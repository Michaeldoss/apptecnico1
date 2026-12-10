import {deliveryChoices,deliveryTime} from '@/lib/offer-delivery';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Columns3, Check, X, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { savePreference, useMarketPreference } from '@/lib/market-preferences';
import { supabase } from '@/integrations/supabase/client';
import { categoryLabel, dispatchLabel, validProductId } from '@/lib/marketplace';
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
  const savedIds = useMarketPreference(user?.id, 'compare');
  const [params, setParams] = useSearchParams();
  const explicitIds = params.get('itens');
  const ids = explicitIds === null ? savedIds :
    [...new Set(explicitIds.split(',').filter(validProductId))].slice(0,3);
  const [error, setError] = useState(false);
  const [savedCep] = useMarketPreference(user?.id, 'cep');
  const [draftCep, setDraftCep] = useState<string>();
  const [quoteCep, setQuoteCep] = useState('');
  const q = useQuery({
    queryKey: ['market-comparison', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('marketplace_offers')
        .select(
          'id,nome,capa,preco,preco_anterior,categoria,marca,modelo,modelos_compativeis,estoque,loja,cidade,estado,loja_id,tipo_peca,codigo_peca,retirada_local,prazo_postagem_dias',
        )
        .in('id', ids);
      if (error) throw error;
      return data ?? [];
    },
  });
  const offers = ids.map((id) => q.data?.find((p) => p.id === id));
  // Each listing is an alternative purchase, including listings from the same shop.
  const shipping = useQuery({
    queryKey: ['compare-shipping', user?.id, quoteCep, offers.map(o=>[o?.id,o?.estoque,o?.preco])],
    enabled: !!user && !!quoteCep && !!q.data?.length,
    staleTime: 180000, retry: false,
    queryFn: async () => Object.fromEntries(await Promise.all(offers.filter(o => !!o).map(async o => {
      if (!o.estoque) return [o.id, 'Esgotado'];
      try {
        const {data,error} = await supabase.functions.invoke<{quotes:{
          shopId: string; options?: {service:string;days:number|null;price:number}[]; message?:string;
        }[]}>('store-freight', {body:{cep:quoteCep,items:[{id:o.id,quantity:1}]}});
        if (error) throw error;
        const quote = data?.quotes?.find(shop => shop.shopId === o.loja_id);
        const rates=deliveryChoices(quote?.options);
        return [o.id,rates.cheapest?rates:quote?.message||'Sem cotação de entrega'];
      } catch { return [o.id, 'Cotação indisponível']; }
    }))),
  });
  return (
    <MarketLayout>
      <div className="mk-list-title">
        <Link to="/marketplace">Marketplace</Link>
        <h1>Comparar anúncios</h1>
      </div>
      {!!q.data?.length && (user ? <form className="mk-compare-cep" onSubmit={e=>{
        e.preventDefault(); const next=(draftCep ?? savedCep ?? '').replace(/\D/g,'');
        if (next === quoteCep) void shipping.refetch(); else setQuoteCep(next);
      }}><label>CEP de entrega<input aria-label="CEP de entrega" inputMode="numeric" pattern="[0-9]{5}-?[0-9]{3}" maxLength={9} required placeholder="00000-000"
        value={draftCep ?? savedCep ?? ''} onChange={e=>{setDraftCep(e.target.value);setQuoteCep('')}}/></label>
        <button className="mk-secondary" disabled={shipping.isFetching}>Calcular frete e prazo</button></form>
        : <Link className="ux-link" to="/login" state={{from:{pathname:'/marketplace/comparar',search:'?'+new URLSearchParams({itens:ids.join(',')})}}}>Entrar para comparar a entrega ao meu CEP</Link>)}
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
                      onClick={() => {
                        if (explicitIds !== null) setParams({itens:ids.filter(id=>id!==ids[i]).join(',')});
                        else setError(!savePreference(user?.id, 'compare', ids[i], true));
                      }}
                    >
                      <X size={13} /> Remover
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quoteCep && user && (['cheapest','fastest'] as const).map(kind=>
                <tr className="mk-delivered" key={kind}>
                  <th scope="row">{kind==='cheapest'?'Menor total com frete':'Entrega mais rápida'}<small>1 un. · CEP {quoteCep.slice(0,5)}-{quoteCep.slice(5)}</small></th>
                  {offers.map((o,i)=>{
                    const result=o && shipping.data?.[o.id];
                    const rate=typeof result==='object'?result?.[kind]:null;
                    return <td key={ids[i]}>{!o?'—':shipping.isFetching?'Cotando…':typeof result==='string'?result:rate?
                      <><strong>{formatCurrency((Math.round(o.preco*100)+Math.round(rate.price*100))/100)}</strong>
                        <small>{rate.service} · frete {formatCurrency(rate.price)}</small>
                        <small>{deliveryTime(rate.days,o.prazo_postagem_dias)}</small></>: 'Sem cotação com prazo'}</td>
                  })}
                </tr>)}
              {[
                'Preço',
                'Categoria',
                'Tipo de produto', 'Código da peça', 'Postagem', 'Retirada',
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
                            o.tipo_peca, o.codigo_peca, dispatchLabel(o.prazo_postagem_dias),
                            o.retirada_local ? 'Grátis · ' + ([o.cidade,o.estado].filter(Boolean).join('/') || 'a combinar') : 'Não oferecida',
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
