import { useAuth } from '@/context/AuthContext';
import ReceivingBank from '@/components/payments/ReceivingBank';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import OrderFinance from '@/components/service-orders/OrderFinance';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';

export default function TechnicianPayments() {
  const {userType}=useAuth();
  const orders = useTrackedOrders('tecnico');
  return (
    <TechnicianLayout title="Recebimentos">
      <ReceivingBank profile={userType==='company'?'/loja/profile':'/tecnico/perfil'}/>
      {orders.isPending ? (
        <p role="status">Consultando atendimentos…</p>
      ) : orders.isError ? (
        <button className="ux-secondary" onClick={() => void orders.refetch()}>
          Tentar consultar recebimentos novamente
        </button>
      ) : (
        <OrderFinance orders={orders.data} technician />
      )}
    </TechnicianLayout>
  );
}
