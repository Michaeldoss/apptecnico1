import { visitActive } from '@/lib/service-workflow';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { useCustomerOrders } from './OrderCenter';
import { Calendar } from '@/components/ui/calendar';
import { ptBR } from 'date-fns/locale';

export default function CustomerSchedule() {
  const orders = useCustomerOrders();
  const [day, setDay] = useState<Date>();
  const scheduled = (orders.data ?? [])
    .filter((o) => o.data_agendada && visitActive(o.status))
    .sort((a, b) => a.data_agendada!.localeCompare(b.data_agendada!));
  const shown = scheduled.filter(
    (o) => !day || new Date(o.data_agendada!).toDateString() === day.toDateString(),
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
        <Calendar
          mode="single"
          selected={day}
          onSelect={setDay}
          locale={ptBR}
          modifiers={{ agendado: scheduled.map((o) => new Date(o.data_agendada!)) }}
          modifiersStyles={{ agendado: { fontWeight: 800, textDecoration: 'underline' } }}
        />
        <section>
          <h2>{day ? day.toLocaleDateString('pt-BR') : 'Atendimentos agendados'}</h2>
          {day && (
            <button className="ux-link" onClick={() => setDay(undefined)}>
              Ver todas as datas
            </button>
          )}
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
                    <h2>{o.titulo}</h2>
                    <p>
                      {new Date(o.data_agendada!).toLocaleString('pt-BR')} · {o.endereco_servico}
                    </p>
                  </div>
                  <Link className="ux-link" to={'/cliente/servicos/' + o.id}>
                    Ver atendimento
                  </Link>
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
