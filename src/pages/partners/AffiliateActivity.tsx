import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import '@/pages/customer/customer-portal.css';

const date = (s: string) => new Date(s).toLocaleDateString('pt-BR');
export default function AffiliateActivity() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const key = ['customer-affiliate', user?.id];
  const profile = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('affiliate_profiles')
        .select('id,affiliate_slug,is_active,commission_pending,commission_paid')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const affiliate = profile.data;
  const history = useQuery({
    queryKey: ['affiliate-activity', affiliate?.id],
    enabled: !!affiliate,
    queryFn: async () => {
      const [sales, withdrawals] = await Promise.all([
        supabase
          .from('affiliate_sales')
          .select(
            'id,product_name,sale_amount,commission_value,commission_percent,order_id,seller_name,status,created_at',
          )
          .eq('affiliate_id', affiliate!.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('affiliate_withdrawals')
          .select('id,amount,status,created_at')
          .eq('affiliate_id', affiliate!.id)
          .order('created_at', { ascending: false }),
      ]);
      if (sales.error || withdrawals.error) throw sales.error ?? withdrawals.error;
      return { sales: sales.data ?? [], withdrawals: withdrawals.data ?? [] };
    },
  });
  const reserved =
    history.data?.withdrawals
      .filter((w) => ['solicitado', 'processando'].includes(w.status))
      .reduce((sum, w) => sum + Number(w.amount), 0) ?? 0;
  const available = Math.max(0, Number(affiliate?.commission_pending ?? 0) - reserved);
  async function withdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!affiliate?.is_active || !history.data || busy) return;
    const form = event.currentTarget,
      values = new FormData(form);
    const amount = Number(String(values.get('amount')).replace(',', '.')),
      pixKey = String(values.get('pix') ?? '').trim();
    if (!Number.isFinite(amount) || amount < 50 || amount > available || !pixKey) {
      setMessage('Confira a chave Pix e o valor disponível.');
      return;
    }
    setMessage('');
    setBusy(true);
    try {
      const { error } = await supabase
        .from('affiliate_withdrawals')
        .insert({ affiliate_id: affiliate.id, amount, payment_method: 'pix', payment_details: { pixKey } });
      if (error) throw error;
      form.reset();
      setMessage('Pedido de saque registrado.');
    } catch {
      setMessage('Não foi possível registrar o pedido. Confira o saldo e tente novamente.');
    } finally {
      await history.refetch();
      setBusy(false);
    }
  }
  if (profile.isPending) return <p role="status">Consultando histórico…</p>;
  if (profile.isError)
    return (
      <button className="ux-link" onClick={() => void profile.refetch()}>
        Tentar carregar histórico novamente
      </button>
    );
  if (!affiliate)
    return (
      <p className="ux-empty">
        Depois de se afiliar a um produto, você pode acompanhar suas vendas e comissões aqui.
      </p>
    );
  return (
    <div>
      <Tabs defaultValue="sales" onValueChange={() => setMessage('')}>
        <TabsList className="cp-tabs">
          <TabsTrigger value="sales">Vendas indicadas</TabsTrigger>
          <TabsTrigger value="withdrawals">Comissões e saques</TabsTrigger>
        </TabsList>
        {history.isPending ? (
          <p role="status">Carregando histórico…</p>
        ) : history.isError || !history.data ? (
          <div className="ux-empty" role="alert">
            Não foi possível atualizar o histórico.{' '}
            <button className="ux-link" onClick={() => void history.refetch()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <>
            <TabsContent value="sales" className="cp-section">
              <h2>Vendas indicadas</h2>
              {history.data.sales.length ? (
                <ul className="cp-ledger">
                  {history.data.sales.map((s) => (
                    <li key={s.id}>
                      <div>
                        <strong>{s.product_name}</strong>
                        {s.seller_name && <small>{s.seller_name}</small>}
                        <small>
                          {date(s.created_at)} ·{' '}
                          {s.status === 'pendente' ? 'Aguardando conferência' : s.status} ·{' '}
                          {s.commission_percent}% sobre {formatCurrency(s.sale_amount)}
                          {s.order_id && ` · Pedido ${s.order_id}`}
                        </small>
                      </div>
                      <b>{formatCurrency(s.commission_value)} de comissão</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  Nenhuma venda registrada. Quando a loja registrar uma venda indicada por você, o pedido e a
                  comissão aparecerão aqui.
                </p>
              )}
            </TabsContent>
            <TabsContent value="withdrawals" className="cp-section">
              <h2>Comissões e saques</h2>
              <dl className="cp-totals">
                <div>
                  <dt>Disponível para solicitar</dt>
                  <dd>{formatCurrency(available)}</dd>
                </div>
                <div>
                  <dt>Em solicitação</dt>
                  <dd>{formatCurrency(reserved)}</dd>
                </div>
                <div>
                  <dt>Já pago</dt>
                  <dd>{formatCurrency(affiliate.commission_paid ?? 0)}</dd>
                </div>
              </dl>
              {affiliate.is_active && available >= 50 ? (
                <form className="ux-form cp-fields" onSubmit={withdraw}>
                  <label>
                    Valor do saque (R$)
                    <input required name="amount" type="number" min="50" max={available} step=".01" />
                  </label>
                  <label>
                    Chave Pix
                    <input name="pix" required maxLength={160} />
                  </label>
                  <button className="ux-primary" disabled={busy}>
                    Solicitar saque
                  </button>
                </form>
              ) : (
                <p>O valor mínimo para solicitar um saque é R$ 50,00.</p>
              )}
              {history.data.withdrawals.length > 0 && (
                <ul className="cp-ledger">
                  {history.data.withdrawals.map((w) => (
                    <li key={w.id}>
                      <div>
                        <strong>Saque via Pix</strong>
                        <small>
                          {date(w.created_at)} · {w.status}
                        </small>
                      </div>
                      <b>{formatCurrency(w.amount)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          </>
        )}
      </Tabs>
      {message && (
        <p role="status" className="ux-notice">
          {message}
        </p>
      )}
    </div>
  );
}
