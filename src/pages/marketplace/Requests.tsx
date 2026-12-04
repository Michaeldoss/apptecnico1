import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import type { RequestStatus } from '@/lib/marketplace';
import './marketplace.css';

const labels: Record<RequestStatus, string> = {
  requested: 'Aguardando resposta da loja',
  available: 'Disponibilidade confirmada',
  unavailable: 'Indisponível na loja',
  cancelled: 'Cancelado pelo comprador',
};
export default function Requests({ buyer }: { buyer: boolean }) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const open = params.get('solicitacao');
  const cache = useQueryClient();
  const [limit, setLimit] = useState(10);
  const query = useQuery({
    queryKey: ['market-requests', user?.id, buyer, limit],
    enabled: !!user,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('marketplace_requests')
        .select('id,batch_id,created_at,status,subtotal,buyer_name,shop_name,items')
        .eq(buyer ? 'buyer_id' : 'shop_id', user!.id)
        .order('created_at', { ascending: false })
        .order('id')
        .limit(limit + 1);
      if (error) throw error;
      return data ?? [];
    },
  });
  const change = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: RequestStatus }) => {
      const { error } = await supabase.rpc('marketplace_request_update', { p_id: id, p_status: status });
      if (error) throw error;
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ['market-requests'] }),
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
  if (!query.data.length) return null;
  return (
    <section className="mk-requests">
      <h2>{buyer ? 'Meus pré-pedidos' : 'Pré-pedidos recebidos'}</h2>
      {buyer && open && query.data.some((row) => row.batch_id === open) && (
        <p role="status">Pré-pedido registrado. Acompanhe a resposta da loja aqui.</p>
      )}
      {query.data.slice(0, limit).map((row) => (
        <article key={row.id}>
          <div className="mk-section-head">
            <h3>{buyer ? row.shop_name : row.buyer_name}</h3>
            <span>{labels[row.status]}</span>
          </div>
          <small>
            Pré-pedido {row.id.slice(0, 8).toUpperCase()} ·{' '}
            {new Date(row.created_at).toLocaleDateString('pt-BR')}
          </small>
          <ul>
            {row.items.map((i) => (
              <li key={i.id}>
                {i.quantity} × <Link to={'/marketplace/produto/' + i.id}>{i.name}</Link> ·{' '}
                {formatCurrency(i.price * i.quantity)}
              </li>
            ))}
          </ul>
          <p>
            <strong>{formatCurrency(row.subtotal)}</strong> em produtos · Sem cobrança
          </p>
          {row.status === 'available' && (
            <p>A loja confirmou a disponibilidade. O pagamento protegido ainda está indisponível.</p>
          )}
          <div className="mk-links">
            {buyer && ['requested', 'available'].includes(row.status) && (
              <button
                className="ux-link"
                disabled={change.isPending}
                onClick={() => change.mutate({ id: row.id, status: 'cancelled' })}
              >
                Cancelar pré-pedido
              </button>
            )}
            {!buyer && row.status === 'requested' && (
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
