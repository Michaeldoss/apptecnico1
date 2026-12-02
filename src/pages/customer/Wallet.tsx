import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { checkoutUrl, useCarteira } from '@/hooks/useCarteira';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import './customer-portal.css';

const labels: Record<string, string> = {
  deposito: 'Depósito',
  saque: 'Saque',
  pagamento_servico: 'Pagamento de serviço',
  pagamento_peca: 'Compra de peça',
  pagamento_assinatura: 'Assinatura',
  reembolso: 'Reembolso',
  bonus: 'Bônus',
};
const statuses: Record<string, string> = {
  aprovado: 'Aprovado',
  pendente: 'Pendente',
  rejeitado: 'Rejeitado',
  cancelado: 'Cancelado',
};
const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
export default function Wallet() {
  const wallet = useCarteira();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const result = params.get('retorno') ?? params.get('deposito');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const pending = useRef<{ value: number; id: string }>();
  const inFlight = useRef(false);
  const gateway = useQuery({
    queryKey: ['wallet-deposits-enabled', user?.id],
    enabled: !!user,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('carteira-deposito', {
        body: { action: 'availability' },
      });
      if (error || typeof data?.available !== 'boolean') throw new Error('Depósitos indisponíveis');
      return data.available as boolean;
    },
  });
  async function deposit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || !gateway.data) return;
    const value = Number(amount.trim().replace(',', '.'));
    if (!/^\d+([.,]\d{1,2})?$/.test(amount.trim()) || value < 10 || value > 999999) {
      setProblem('Informe de R$ 10,00 a R$ 999.999,00, com até duas casas decimais.');
      return;
    }
    if (pending.current?.value !== value) pending.current = { value, id: crypto.randomUUID() };
    inFlight.current = true;
    setBusy(true);
    setProblem('');
    try {
      const { data, error } = await supabase.functions.invoke('carteira-deposito', {
        body: { valor: value, request_id: pending.current.id },
      });
      const checkout = checkoutUrl(data?.init_point);
      if (error || !checkout) {
        if (error?.context instanceof Response && [400, 409, 422].includes(error.context.status))
          pending.current = undefined;
        throw Error('checkout');
      }
      window.location.assign(checkout);
    } catch {
      setProblem('Não foi possível abrir o pagamento. Confira o extrato antes de tentar novamente.');
      void wallet.refetch();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const data = wallet.data;
  return (
    <CustomerLayout title="Minha carteira" subtitle="Saldo e movimentações da sua conta.">
      <div className="cp-stack">
        {result && (
          <p role="status" className="ux-notice">
            {result === 'erro'
              ? 'Pagamento não concluído. Consulte o extrato antes de tentar novamente.'
              : 'Você voltou do pagamento. O saldo é atualizado quando o Mercado Pago confirma a transação.'}
          </p>
        )}
        {wallet.isPending ? (
          <p role="status">Consultando carteira…</p>
        ) : wallet.isError || !data ? (
          <div className="ux-empty" role="alert">
            Não foi possível consultar a carteira.{' '}
            <button className="ux-link" onClick={() => void wallet.refetch()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <>
            <section className="cp-balance" aria-label="Saldo da carteira">
              <div>
                <span>Saldo disponível</span>
                <strong>{formatCurrency(data.total - data.reserved)}</strong>
              </div>
              <dl>
                <div>
                  <dt>Saldo total</dt>
                  <dd>{formatCurrency(data.total)}</dd>
                </div>
                <div>
                  <dt>Valor reservado</dt>
                  <dd>{formatCurrency(data.reserved)}</dd>
                </div>
              </dl>
            </section>
            <section className="cp-section">
              <div className="cp-section-head">
                <h2>Extrato</h2>
                <button
                  type="button"
                  className="ux-link"
                  disabled={wallet.isFetching}
                  onClick={() => void wallet.refetch()}
                >
                  <RefreshCw size={15} /> Atualizar
                </button>
              </div>
              {data.entries.length === 0 ? (
                <p>Nenhuma movimentação até agora.</p>
              ) : (
                <ul className="cp-ledger">
                  {data.entries.map((entry) => (
                    <li key={entry.id}>
                      <div>
                        <strong>{labels[entry.tipo] ?? entry.tipo}</strong>
                        <small>
                          {day.format(new Date(entry.created_at))} · {statuses[entry.status] ?? entry.status}
                        </small>
                        {entry.referencia_tipo === 'checkout_instalei' &&
                          entry.status === 'aprovado' &&
                          entry.valor_creditado < entry.valor && (
                            <small>Crédito após estorno: {formatCurrency(entry.valor_creditado)}</small>
                          )}
                        {entry.status === 'pendente' && checkoutUrl(entry.checkout_url) && (
                          <a className="ux-link" href={checkoutUrl(entry.checkout_url)}>
                            Retomar pagamento
                          </a>
                        )}
                      </div>
                      <b>{formatCurrency(entry.valor)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="cp-section">
              <h2>Adicionar saldo</h2>
              {gateway.isPending ? (
                <p role="status">Consultando formas de pagamento…</p>
              ) : !gateway.data ? (
                <p>
                  Depósitos temporariamente indisponíveis.{' '}
                  <button className="ux-link" onClick={() => void gateway.refetch()}>
                    Verificar novamente
                  </button>
                </p>
              ) : (
                <form className="cp-deposit ux-form" onSubmit={deposit}>
                  <label>
                    Valor do depósito (R$)
                    <input
                      inputMode="decimal"
                      placeholder="10,00"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <button className="ux-primary" disabled={busy}>
                    {busy ? 'Abrindo pagamento…' : 'Continuar no Mercado Pago'}
                  </button>
                  <small>Depósito mínimo de R$ 10,00. Escolha a forma de pagamento no checkout.</small>
                  {problem && <p role="alert">{problem}</p>}
                </form>
              )}
            </section>
          </>
        )}
      </div>
    </CustomerLayout>
  );
}
