import { visitActive } from '@/lib/service-workflow';
import { Link } from 'react-router-dom';
import { trackingState } from '@/lib/tracking-state';
import { orderTone } from '@/lib/status-tone';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { useCustomerOrders } from './OrderCenter';
import VisitCalendar, { visitOnDay, useVisitDay, visitPeriod } from '@/components/service-orders/VisitCalendar';

export default function CustomerSchedule() {
  const orders = useCustomerOrders();
  const [day, setDay] = useVisitDay();
  const scheduled = (orders.data ?? [])
    .filter((o) => o.data_agendada && visitActive(o.status))
    .sort((a, b) => Date.parse(a.data_agendada!)-Date.parse(b.data_agendada!));
  const shown = scheduled.filter(
    (o) => !day || visitOnDay(o, day),
  );
  return (
    <CustomerLayout
      title="Minha agenda"
      subtitle="Consulte as datas confirmadas dos seus atendimentos."
      action={
        <Link className="ux-primary" to="/cliente/solicitar-servico?tipo=visita">
          Solicitar visita
        </Link>
      }
    >
      <div className="ux-agenda">
        <VisitCalendar visits={scheduled} day={day} onSelect={setDay} />
        <section>
          <h2>{day ? day.toLocaleDateString('pt-BR') : 'Atendimentos agendados'}</h2>
          {orders.isLoading ? (
            <p role="status">Consultando agenda…</p>
          ) : orders.isError ? (
            <button className="ux-link" onClick={() => void orders.refetch()}>
              Falha ao consultar. Tentar novamente
            </button>
          ) : (
            <div className="ux-records">
              {shown.map((o) => (
                <article key={o.id}>
                  <div>
                    <span className="portal-status" data-tone={orderTone(o)}>{trackingState(o,'cliente').label}</span>
                    <h2>{o.titulo}</h2>
                    <p>
                      {visitPeriod(o)} · {o.endereco_servico}
                    </p>
                  </div>
                  <div className="ux-inline">
                  {o.tecnico_id && <Link className="ux-secondary" to={'/cliente/mensagens?ordem='+o.id}>Conversar</Link>}
                  <Link className="ux-link" to={'/cliente/servicos/' + o.id}>
                    Ver atendimento
                  </Link></div>
                </article>
              ))}
              {!shown.length && (
                <p className="ux-empty">
                  Nenhuma visita confirmada {day ? 'para este dia' : 'na sua agenda'}.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </CustomerLayout>
  );
}
