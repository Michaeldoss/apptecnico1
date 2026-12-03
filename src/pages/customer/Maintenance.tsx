import { orderStatusLabel } from '@/lib/service-workflow';
import { Link } from 'react-router-dom';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { useCustomerOrders } from './OrderCenter';
import { formatCurrency } from '@/lib/format';
export default function Maintenance({ mode }: { mode: 'urgent' | 'preventive' | 'reports' | 'history' }) {
  const orders = useCustomerOrders();
  const preventive = mode === 'preventive';
  const reports = mode === 'reports';
  const urgent = mode === 'urgent';
  const list = (orders.data ?? []).filter((o) => !preventive || o.categoria === 'maintenance');
  const title = urgent
    ? 'Atendimento urgente'
    : preventive
      ? 'Manutenção preventiva'
      : reports
        ? 'Relatórios de atendimento'
        : 'Prontuário técnico';
  return (
    <CustomerLayout
      title={title}
      action={
        <Link
          className="ux-primary"
          to={
            '/cliente/solicitar-servico?tipo=' +
            (preventive ? 'maintenance' : urgent ? 'urgente' : 'assistencia')
          }
        >
          {preventive ? 'Solicitar preventiva' : urgent ? 'Abrir pedido urgente' : 'Solicitar atendimento'}
        </Link>
      }
    >
      {urgent ? (
        <article className="ux-order-sheet">
          <h2>Máquina parada?</h2>
          <p>
            Registre o equipamento, o local e a falha no pedido para manter o histórico. Para falar
            diretamente sobre o atendimento, use os canais da equipe.
          </p>
          <div className="ux-inline">
            <a className="ux-link" href="https://wa.me/5547992307367" target="_blank" rel="noreferrer">
              Abrir WhatsApp
            </a>
            <a className="ux-link" href="tel:+5547992307367">
              Ligar para (47) 99230-7367
            </a>
          </div>
        </article>
      ) : (
        <>
          {reports && !orders.isError && !orders.isLoading && (
            <div className="ux-counts">
              <Link to="/cliente/ordens">
                <span>Ordens registradas</span>
                <strong>{list.length}</strong>
              </Link>
              <Link to="/cliente/pagamentos">
                <span>Valor registrado nas ordens</span>
                <strong>{formatCurrency(list.reduce((s, o) => s + (o.valor_total ?? 0), 0))}</strong>
              </Link>
            </div>
          )}
          {mode === 'history' && (
            <div className="ux-inline">
              <Link className="ux-secondary" to="/cliente/equipamentos">
                Ver minhas máquinas
              </Link>
              <Link className="ux-link" to="/cliente/perfil">
                Dados de cadastro
              </Link>
            </div>
          )}
          <div className="ux-records">
            {orders.isLoading ? (
              <p role="status">Carregando histórico…</p>
            ) : orders.isError ? (
              <button className="ux-link" onClick={() => void orders.refetch()}>
                Falha na consulta. Tentar novamente
              </button>
            ) : list.length ? (
              list.map((o) => (
                <article key={o.id}>
                  <div>
                    <h2>{o.titulo}</h2>
                    <p>
                      {new Date(o.created_at).toLocaleDateString('pt-BR')} · {orderStatusLabel(o.status)}
                    </p>
                  </div>
                  <Link className="ux-link" to={'/cliente/servicos/' + o.id}>
                    Ver atendimento
                  </Link>
                </article>
              ))
            ) : (
              <p className="ux-empty">
                {preventive
                  ? 'Nenhuma manutenção preventiva registrada.'
                  : 'Ainda não há ordens de serviço para este histórico.'}
              </p>
            )}
          </div>
        </>
      )}
    </CustomerLayout>
  );
}
