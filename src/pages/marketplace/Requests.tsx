import { ReviewForm, ProfileLink } from '@/components/reputation/Reputation';
import OrderDocuments from '@/components/service-orders/OrderDocuments';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { validProductId, type RequestStatus } from '@/lib/marketplace';
import './marketplace.css';
import { OrderPayment } from './OrderPayment';

const labels: Record<RequestStatus, string> = {
  requested: 'Aguardando resposta da loja',
  available: 'Disponibilidade confirmada',
  unavailable: 'Indisponível na loja',
  cancelled: 'Cancelado pelo comprador',
};
export default function Requests({ buyer, pendingOnly=false }: { buyer: boolean; pendingOnly?: boolean }) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const open = params.get('solicitacao');
  const retorno = params.get('pagamento');
  const detail = buyer ? retorno : params.get('marketplace');
  const selected = !pendingOnly && validProductId(detail) ? detail : null;
  const cache = useQueryClient();
  const [limit, setLimit] = useState(10);
  const query = useQuery({
    queryKey: ['market-requests', user?.id, buyer, limit, selected, pendingOnly],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: async () => {
      const request = supabase
        .from('marketplace_requests')
        .select('id,batch_id,created_at,status,subtotal,buyer_name,shop_name,items')
        .eq(buyer ? 'buyer_id' : 'shop_id', user!.id);
      if (pendingOnly) request.eq('status','requested');
      const { data, error } = await request
        .order('created_at', { ascending: false })
        .order('id')
        .limit(limit + 1);
      if (error) throw error;
      if (selected && data && !data.some((r) => r.id === selected)) {
        const target = await supabase
          .from('marketplace_requests')
          .select('id,batch_id,created_at,status,subtotal,buyer_name,shop_name,items')
          .eq('id', selected)
          .eq(buyer ? 'buyer_id' : 'shop_id', user!.id)
          .maybeSingle();
        if (target.error) throw target.error;
        if (target.data) data.unshift(target.data);
      } else if (selected && data) {
        data.sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
      }
      if (!data?.length) return [];
      const details = await supabase
        .from('market_checkout_details')
        .select(
          'request_id,buyer_id,shop_id,address,shipping,freight,days,total,method,state,max_installments,preferred_method,delivery_state,delivery_recorded_at,escrow_until',
        )
        .in(
          'request_id',
          data.map((r) => r.id),
        );
      if (details.error) throw details.error;
      return data.map((r) => ({ ...r, checkout: details.data.find((d) => d.request_id === r.id) }));
    },
  });
  const change = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: RequestStatus }) => {
      const { error } = await supabase.rpc('marketplace_request_update', { p_id: id, p_status: status });
      if (error) throw error;
    },
    onSettled: () => Promise.all(['market-requests','seller-counts','store-market-financial'].map(k=>cache.invalidateQueries({queryKey:[k]}))),
  });
  if (query.isPending) return <p role="status">Consultando pré-pedidos…</p>;
  if (query.isError)
    return (
      <p role="alert">
        Não foi possível carregar os pré-pedidos.{' '}
        <button className="ux-link" onClick={() => void query.refetch()}>
          Tentar novamente
        </button>
      </p>
    );
  if (!query.data.length) return pendingOnly ? <p className="ux-empty" role="status">Nenhum pré-pedido solicitado.</p> : null;
  return (
    <section className="mk-requests">
      <h2>{buyer ? 'Pedidos do Marketplace' : 'Pedidos recebidos pelo Marketplace'}</h2>
      {buyer && open && query.data.some((row) => row.batch_id === open) && (
        <p role="status">Pedido registrado. Confira a entrega e a situação do pagamento abaixo.</p>
      )}
      {change.isSuccess && <p role="status">Resposta registrada.</p>}
      {query.data.slice(0, limit).map((row) => (
        <article key={row.id}>
          <div className="mk-section-head">
            <h3>{buyer ? row.shop_name : row.buyer_name}</h3>
            <span>{labels[row.status]}</span>
          </div>
          <small>
            {row.checkout?.method && row.checkout.method !== 'NONE' ? 'Pedido de teste' : 'Pré-pedido'}{' '}
            {row.id.slice(0, 8).toUpperCase()} · {new Date(row.created_at).toLocaleDateString('pt-BR')}
          </small>
          {row.checkout?.method==='NONE' && row.status==='requested' && <p className="mk-request-next">
            {buyer?'Aguarde a loja confirmar o estoque antes de combinar o pagamento.':'Confira o estoque e responda ao comprador abaixo.'}
          </p>}
          <ul>
            {row.items.map((i) => (
              <li key={i.id}>
                {i.quantity} × <Link to={'/marketplace/produto/' + i.id}>{i.name}</Link> ·{' '}
                {formatCurrency(i.price * i.quantity)}
              </li>
            ))}
          </ul>
          <p>
            <strong>{formatCurrency(row.subtotal)}</strong> em produtos
          </p>
          {row.checkout && (
            <OrderPayment
              buyer={buyer}
              order={row.checkout}
              active={['requested', 'available'].includes(row.status)}
            />
          )}
          {!row.checkout && row.status === 'available' && (
            <p>A loja informou que há estoque. Este pré-pedido não reserva as peças.</p>
          )}
          {row.checkout && row.status === 'available' && ['ready', 'unavailable'].includes(row.checkout.state) &&
            <p>A disponibilidade informada pela loja não reserva as peças.</p>}
          {row.checkout && <ProfileLink role={buyer?'loja':'cliente'} id={buyer?row.checkout.shop_id:row.checkout.buyer_id}/>}
          {row.checkout?.delivery_recorded_at && <ReviewForm context="marketplace" id={row.id}/>}
          <OrderDocuments order={row.id} technician={!buyer} context="marketplace"/>
          <div className="mk-links">
            {buyer &&
              (!row.checkout ||
                ['ready', 'unavailable', 'expired', 'refunded'].includes(row.checkout.state)) &&
              ['requested', 'available'].includes(row.status) && (
                <button
                  className="ux-link"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ id: row.id, status: 'cancelled' })}
                >
                  Cancelar pré-pedido
                </button>
              )}
            {!buyer &&
              (!row.checkout || ['unavailable', 'ready'].includes(row.checkout.state)) &&
              row.status === 'requested' && (
                <>
                  <button
                    className="mk-secondary"
                    disabled={change.isPending}
                    onClick={() => change.mutate({ id: row.id, status: 'available' })}
                  >
                    Confirmar disponibilidade
                  </button>
                  <button
                    className="ux-link"
                    disabled={change.isPending}
                    onClick={() => change.mutate({ id: row.id, status: 'unavailable' })}
                  >
                    Informar indisponibilidade
                  </button>
                </>
              )}
          </div>
        </article>
      ))}
      {change.isError && (
        <p role="alert">Não foi possível alterar o pré-pedido. Confira a situação atual e tente novamente.</p>
      )}
      {query.data.length > limit && (
        <button className="ux-link" onClick={() => setLimit(limit + 10)}>
          Ver mais pré-pedidos
        </button>
      )}
    </section>
  );
}
