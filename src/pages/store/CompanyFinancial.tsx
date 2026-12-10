import { financeSummary } from '@/lib/seller';
import './seller.css';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ReceivingBank from '@/components/payments/ReceivingBank';
import StoreLayout from '@/components/layout/StoreLayout';
import { useAuth } from '@/context/AuthContext';
import { useStoreOrders } from '@/hooks/useStoreOrders';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { marketDeliveryLabels, marketPaymentLabel } from '@/lib/marketplace';
import { storeOrderStages } from '@/types/shopOrders';

export default function CompanyFinancial() {
  const orders = useStoreOrders(false);
  const { user } = useAuth();
  const [limit, setLimit] = useState(20);
  const marketplace = useQuery({
    queryKey: ['store-market-financial', user?.id, limit],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await supabase.from('market_store_financial')
        .select('*').eq('shop_id', user!.id)
        .order('created_at', { ascending: false }).order('request_id').limit(limit + 1);
      if (error) throw error;
      return data ?? [];
    },
  });
  const summary = financeSummary(orders.data ?? []);
  return <StoreLayout title="Financeiro da loja" subtitle="Consulte os valores registrados em cada pedido."
    action={<Link className="ux-secondary" to="/loja/orders">Ver pedidos</Link>}>
    {orders.isSuccess && <section aria-label="Resumo financeiro da loja">
      <div className="seller-kpis seller-money">
        <Link to="/loja/orders"><strong>{formatCurrency(summary.confirmed)}</strong><span>Pagamentos confirmados após estornos</span></Link>
        <Link to="/loja/orders?fila=pagamento"><strong>{formatCurrency(summary.waiting)}</strong><span>Aguardando pagamento</span></Link>
        <Link to="/loja/orders?fila=estornos"><strong>{formatCurrency(summary.refunded)}</strong><span>Estornos registrados</span></Link>
      </div>
      <p className="seller-note">Histórico de pedidos da loja com frete. Pré-pedidos e testes do Marketplace ficam fora dos totais. O saldo para saque depende do provedor.</p>
    </section>}
    <ReceivingBank profile="/loja/profile"/>
    {(orders.isPending || marketplace.isPending) && <p role="status">Consultando pedidos…</p>}
    {orders.isError && <p className="ux-empty" role="alert">Não foi possível consultar os pedidos da loja. <button className="ux-link" onClick={() => void orders.refetch()}>Tentar novamente</button></p>}
    {marketplace.isError && <p className="ux-empty" role="alert">Não foi possível consultar o Marketplace. <button className="ux-link" onClick={() => void marketplace.refetch()}>Tentar novamente</button></p>}
    {orders.isSuccess && marketplace.isSuccess && orders.data.length === 0 && marketplace.data.length === 0 && (
      <section className="ux-order-sheet"><h2>Nenhum pedido registrado</h2>
        <p>Os pedidos e estornos da sua loja aparecerão aqui.</p>
        <Link className="ux-link" to="/loja/products">Ver meus produtos</Link></section>
    )}
    {!!marketplace.data?.length && <section className="ux-records" aria-label="Financeiro do Marketplace">
      <h2>Marketplace</h2>
      {marketplace.data.slice(0, limit).map(row => {
        const test = !!row.method && row.method !== 'NONE';
        const status = row.request_status === 'cancelled' ? 'Pedido cancelado pelo comprador'
          : row.request_status === 'unavailable' ? 'Indisponível na loja' : null;
        return <article key={row.request_id}>
          <div>
            <h3>{test ? 'Pedido de teste' : 'Pré-pedido'} {row.request_id.slice(0, 8).toUpperCase()}</h3>
            <p>{row.buyer_name} · {new Date(row.created_at).toLocaleDateString('pt-BR')}</p>
            <p>{row.total === null ? 'Valor dos produtos' : 'Total com frete'} <strong>{formatCurrency(row.total ?? row.subtotal)}</strong></p>
            {status && <p>{status}</p>}
            {test && (row.state !== 'ready' || !status)
              ? <p>Teste Asaas · {marketPaymentLabel(row.state ?? '', row.escrow_until)}</p>
              : <p>Sem cobrança.</p>}
            {row.delivery_state && row.delivery_state !== 'awaiting' && <p>{marketDeliveryLabels[row.delivery_state]}</p>}
            {test && <small>Simulação sem repasse real para a loja.</small>}
          </div>
          <Link className="ux-link" to={'/loja/orders?marketplace=' + row.request_id}>Ver pedido do Marketplace</Link>
        </article>;
      })}
      {marketplace.data.length > limit && <button className="ux-link" onClick={() => setLimit(n => n + 20)}>Ver mais pedidos do Marketplace</button>}
    </section>}
    {!!orders.data?.length && <section className="ux-records" aria-label="Valores por pedido da loja">
      <h2>Pedidos da loja</h2>
      <p>O total inclui o frete. O saldo disponível para saque depende da confirmação do provedor de pagamento.</p>
      {orders.data.map(order => <article key={order.id}>
        <div><h3>Pedido {order.id.slice(0, 8).toUpperCase()}</h3>
          <p>{order.buyer_name} · {new Date(order.created_at).toLocaleDateString('pt-BR')} · {storeOrderStages[order.stage] ?? 'Em processamento'}</p>
          <p>Total do pedido <strong>{formatCurrency(order.total)}</strong></p>
          {order.refunded > 0 && <p>Estorno registrado <strong>{formatCurrency(order.refunded)}</strong></p>}
        </div>
        <Link className="ux-link" to={'/loja/orders?pedido=' + order.id}>Ver detalhes do pedido</Link>
      </article>)}
    </section>}
  </StoreLayout>;
}
