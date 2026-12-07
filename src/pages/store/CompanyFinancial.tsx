import ReceivingBank from '@/components/payments/ReceivingBank';
import { Link } from 'react-router-dom';
import StoreLayout from '@/components/layout/StoreLayout';
import { useStoreOrders } from '@/hooks/useStoreOrders';
import { formatCurrency } from '@/lib/format';
import { storeOrderStages } from '@/types/shopOrders';

export default function CompanyFinancial() {
  const orders = useStoreOrders(false);
  return <StoreLayout title="Financeiro da loja" subtitle="Consulte os valores registrados em cada pedido."
    action={<Link className="ux-secondary" to="/loja/orders">Ver pedidos</Link>}>
    <ReceivingBank profile="/loja/profile"/>
    {orders.isPending ? <p role="status">Consultando pedidos…</p> :
      orders.isError ? <p className="ux-empty" role="alert">Não foi possível consultar os valores. <button className="ux-link" onClick={() => void orders.refetch()}>Tentar novamente</button></p> :
      orders.data.length === 0 ? <section className="ux-order-sheet"><h2>Nenhum pedido registrado</h2>
        <p>Quando sua loja receber um pedido pelo Instalei, o valor e os estornos registrados aparecerão aqui.</p>
        <Link className="ux-link" to="/loja/products">Ver meus produtos</Link></section> :
      <section className="ux-records" aria-label="Valores por pedido">
        <p>O total inclui o frete. O saldo disponível para saque depende da confirmação do provedor de pagamento.</p>
        {orders.data.map(order => <article key={order.id}>
          <div><h2>Pedido {order.id.slice(0, 8).toUpperCase()}</h2>
            <p>{order.buyer_name} · {new Date(order.created_at).toLocaleDateString('pt-BR')} · {storeOrderStages[order.stage] ?? 'Em processamento'}</p>
            <p>Total do pedido <strong>{formatCurrency(order.total)}</strong></p>
            {order.refunded > 0 && <p>Estorno registrado <strong>{formatCurrency(order.refunded)}</strong></p>}
          </div>
          <Link className="ux-link" to={'/loja/orders?pedido=' + order.id}>Ver detalhes do pedido</Link>
        </article>)}
      </section>}
  </StoreLayout>;
}
