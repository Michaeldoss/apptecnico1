import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { checkoutCall } from './CheckoutFlow';
import { formatCurrency } from '@/lib/format';
import type { CheckoutDetail } from '@/lib/marketplace';
const labels: Record<string, string> = {
  unavailable: 'Pré-pedido sem cobrança',
  ready: 'Aguardando início do pagamento',
  creating: 'Em conciliação com o Asaas',
  pending: 'Aguardando pagamento',
  received: 'Pagamento recebido · garantia a verificar',
  held: 'Pagamento recebido em garantia',
  review: 'Pagamento em análise',
  expired: 'Pagamento encerrado',
  refunded: 'Estorno confirmado',
};
type Response = { state: string; link: string | null; pix: { code: string; image: string } | null };
export function OrderPayment({
  order,
  buyer,
  active,
}: {
  order: CheckoutDetail;
  buyer: boolean;
  active: boolean;
}) {
  const cache = useQueryClient();
  const [copied, setCopied] = useState('');
  const [attempted, setAttempted] = useState(false);
  const test = order.method !== 'NONE';
  const q = useQuery({
    queryKey: ['market-checkout-state', order.request_id],
    enabled: buyer && test && (attempted || !['ready', 'refunded'].includes(order.state)),
    refetchInterval: (data) =>
      ['creating', 'pending', 'received'].includes(data.state.data?.state ?? order.state) ? 20000 : false,
    staleTime: 10000,
    retry: false,
    queryFn: () => checkoutCall<Response>({ action: 'status', id: order.request_id }),
  });
  const start = useMutation({
    retry: false,
    mutationFn: () => checkoutCall<Response>({ action: 'pay', id: order.request_id }),
    onSuccess: (r) => {
      cache.setQueryData(['market-checkout-state', order.request_id], r);
      setAttempted(true);
      void cache.invalidateQueries({ queryKey: ['market-requests'] });
    },
    onError: () => {
      setAttempted(true);
      void q.refetch();
    },
  });
  const s = q.data?.state ?? order.state;
  const a = order.address;
  return (
    <div className="co-pay">
      <strong>
        {test ? 'Teste Asaas · ' : ''}
        {labels[s] ?? 'Em análise'}
      </strong>
      <p>
        {order.shipping} · {order.freight === null ? 'Frete a combinar' : formatCurrency(order.freight)}{' '}
        {order.days !== null ? ' · ' + order.days + ' dia(s) útil(eis) após postagem' : ''}
      </p>
      <p>
        Entrega em{' '}
        {[a.endereco, a.numero, a.complemento, a.bairro, a.cidade, a.estado, a.cep]
          .filter(Boolean)
          .join(', ')}
      </p>
      {order.total !== null && (
        <p>
          Total com frete <strong>{formatCurrency(order.total)}</strong>
        </p>
      )}
      {!test && order.preferred_method !== 'NONE' && (
        <p>Preferência do comprador · {order.preferred_method === 'PIX' ? 'Pix' : 'Cartão de crédito'}</p>
      )}
      {test && (
        <p>
          {order.method === 'PIX' ? 'Pix' : 'Cartão de crédito'} · Simulação sem envio de mercadoria ou
          repasse real.
        </p>
      )}
      {buyer && active && s === 'ready' && (
        <button className="mk-primary" disabled={start.isPending} onClick={() => start.mutate()}>
          {order.method === 'PIX' ? 'Gerar Pix de teste' : 'Abrir pagamento de teste'}
        </button>
      )}
      {buyer && s === 'pending' && q.data?.link && (
        <p>
          <a className="mk-primary" href={q.data.link}>
            Pagar com cartão de teste no Asaas
          </a>
        </p>
      )}
      {buyer && s === 'pending' && q.data?.pix && (
        <>
          <img src={'data:image/png;base64,' + q.data.pix.image} alt="QR Code Pix de teste" />
          <label>
            Pix Copia e Cola
            <textarea readOnly value={q.data.pix.code} />
          </label>
          <button
            className="ux-link"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(q.data!.pix!.code);
                setCopied('Código copiado.');
              } catch {
                setCopied('Selecione o código e copie.');
              }
            }}
          >
            Copiar código de teste
          </button>
          <span role="status">{copied}</span>
        </>
      )}
      {buyer && test && (s !== 'ready' || attempted) && (
        <button className="ux-link" disabled={q.isFetching} onClick={() => void q.refetch()}>
          Atualizar pagamento
        </button>
      )}
      {(q.isError || start.isError) && (
        <p role="alert">O Asaas ainda não confirmou a operação. Consulte a situação do pedido.</p>
      )}
    </div>
  );
}
