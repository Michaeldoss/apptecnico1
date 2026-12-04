import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { checkoutCall } from './CheckoutFlow';
import { formatCurrency } from '@/lib/format';
import type { CheckoutDetail, DeliveryState } from '@/lib/marketplace';
const labels: Record<string, string> = {
  unavailable: 'Pré-pedido sem cobrança',
  ready: 'Aguardando início do pagamento',
  creating: 'Em conciliação com o Asaas',
  pending: 'Aguardando pagamento',
  received: 'Pagamento recebido · garantia a verificar',
  held: 'Pagamento recebido em garantia',
  review: 'Pagamento em análise',
  releasing: 'Entrega confirmada · aguardando confirmação do repasse',
  released: 'Repasse de teste confirmado pelo Asaas',
  expired: 'Pagamento encerrado',
  refunded: 'Estorno confirmado',
};
const deliveryLabels: Record<Exclude<DeliveryState, 'awaiting'>, string> = {
  complete: 'Comprador confirmou o recebimento de todas as peças.',
  partial: 'Comprador informou que faltaram peças.',
  damaged: 'Comprador informou um problema com as peças recebidas.',
  missing: 'Comprador informou que a compra não chegou.',
};
type Response = {
  state: string;
  delivery?: DeliveryState;
  escrowUntil?: string | null;
  link: string | null;
  pix: { code: string; image: string } | null;
};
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
  const [choice, setChoice] = useState<DeliveryState>('awaiting');
  const test = order.method !== 'NONE';
  const q = useQuery({
    queryKey: ['market-checkout-state', order.request_id],
    enabled: buyer && test && (attempted || !['ready', 'refunded'].includes(order.state)),
    refetchInterval: (data) =>
      ['creating', 'pending', 'received', 'releasing'].includes(data.state.data?.state ?? order.state)
        ? 20000
        : false,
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
  const state = q.data?.state ?? order.state;
  const until = q.data?.escrowUntil ?? order.escrow_until;
  const s =
    state === 'held' && (!until || until <= new Date().toISOString().slice(0, 10)) ? 'review' : state;
  const receipt = useMutation({
    retry: false,
    mutationFn: (result: DeliveryState) =>
      checkoutCall<Response>({ action: 'delivery', id: order.request_id, result }),
    onSuccess: (r) => {
      cache.setQueryData(['market-checkout-state', order.request_id], r);
      setChoice('awaiting');
    },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['market-requests'] });
      void q.refetch();
    },
  });
  const delivery =
    order.delivery_state !== 'awaiting' ? order.delivery_state : (q.data?.delivery ?? 'awaiting');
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
      {test && s === 'held' && until && (
        <p>
          Garantia do Asaas até {until.split('-').reverse().join('/')}. Ao vencer, o Asaas pode liberar o
          valor mesmo com entrega pendente.
        </p>
      )}
      {test && delivery !== 'awaiting' && (
        <p role="status">
          {deliveryLabels[delivery]}{' '}
          {delivery !== 'complete' &&
            'Ocorrência registrada. O Instalei bloqueou a solicitação de repasse.'}
        </p>
      )}
      {test && buyer && active && delivery === 'awaiting' && ['held', 'received', 'review'].includes(s) && (
        <div>
          <label>
            Recebimento das peças desta loja
            <select
              value={choice}
              disabled={receipt.isPending}
              onChange={(e) => setChoice(e.target.value as DeliveryState)}
            >
              <option value="awaiting">Informe como foi a entrega</option>
              {s === 'held' && <option value="complete">Conferi e recebi todas as peças</option>}
              <option value="partial">Faltaram peças ou volumes</option>
              <option value="damaged">Recebi peças erradas ou danificadas</option>
              <option value="missing">Meu pedido não chegou</option>
            </select>
          </label>
          {choice !== 'awaiting' && (choice !== 'complete' || s === 'held') && (
            <>
              {choice === 'complete' && (
                <p>Ao confirmar, você autoriza o repasse de teste para esta loja.</p>
              )}
              <button
                type="button"
                className="mk-secondary"
                disabled={receipt.isPending}
                onClick={() => receipt.mutate(choice)}
              >
                {choice === 'complete'
                  ? 'Confirmar recebimento e autorizar repasse de teste'
                  : 'Registrar problema na entrega'}
              </button>
            </>
          )}
        </div>
      )}
      {receipt.isError && (
        <p role="alert">
          Consulte a situação atual do pedido para verificar o registro da entrega e do repasse.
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
