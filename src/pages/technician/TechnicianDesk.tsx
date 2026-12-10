import { CalendarDays, ChevronRight, MapPin, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import { visitPeriod } from '@/components/service-orders/VisitCalendar';
import { groups, jobGroup, nextVisit } from '@/lib/technician-desk';
import { trackingState } from '@/lib/tracking-state';
import './desk.css';

export default function TechnicianDesk() {
  const query=useTrackedOrders('tecnico');
  if(!query.isSuccess) return null;
  const orders=query.data;
  const next=nextVisit(orders,Date.now());
  const job=next?.job;
  return <section className="tech-day" aria-label="Organizar o dia">
    <div className="tech-next">
      <div>
        <span><CalendarDays size={18}/>{job && next.active ? trackingState(job,'tecnico').label :
          job && next.start<=Date.now()?'Visita no horário atual':'Próxima visita'}</span>
        <h2>{job?.titulo || (job?'Atendimento':'Sem visita prevista')}</h2>
        {job && <><strong>{visitPeriod(job)}</strong>
          {job.endereco_servico && <span><MapPin size={16}/>{job.endereco_servico}</span>}</>}
      </div>
      <div>
        {job && <Link to={'/tecnico/servicos?ordem='+job.id}>Abrir chamado <ChevronRight size={16}/></Link>}
        <Link to="/tecnico/agenda">Ver agenda</Link>
      </div>
    </div>
    <nav aria-label="Orçamentos e recebimentos">
      {(['orcar','enviados','agendar'] as const).map(key=><Link key={key} to={'/tecnico/servicos?fila='+key}>
        <strong>{orders.filter(o=>jobGroup(o)===key).length}</strong>{groups[key]}
      </Link>)}
      <Link to="/tecnico/pagamentos"><Wallet size={20}/>Recebimentos</Link>
    </nav>
  </section>;
}
