import { CalendarClock, ChevronRight, FileCheck2, MessageSquare, Search, WalletCards } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import { trackingState } from '@/lib/tracking-state';
import { nextVisit } from '@/lib/technician-desk';
import { customerStep } from '@/lib/customer-desk';
import { visitPeriod } from '@/components/service-orders/VisitCalendar';
import './customer-desk.css';

export default function CustomerDesk() {
  const query=useTrackedOrders('cliente');
  if(!query.isSuccess) return null;
  const orders=query.data;
  const visit=nextVisit(orders,Date.now())?.job;
  const pending=orders.filter(o=>customerStep(o).queue==='revisar');
  const first=pending[0];
  return <section className="client-desk" aria-label="Minha assistência">
    <div className="client-focus">
      {visit ? <>
        <div>
          <span><CalendarClock size={18}/>{trackingState(visit,'cliente').label}</span>
          <h2>{visit.titulo || 'Visita técnica'}</h2>
          {visit.data_agendada && <strong>{visitPeriod(visit)}</strong>}
          {visit.endereco_servico && <p>{visit.endereco_servico}</p>}
        </div>
        <div>
          <Link to={'/cliente/servicos/'+visit.id}>Abrir atendimento <ChevronRight size={16}/></Link>
          <Link to={'/cliente/mensagens?ordem='+visit.id}><MessageSquare size={16}/> Conversar</Link>
        </div>
      </> : first ? <>
        <div><span><FileCheck2 size={18}/>Sua próxima decisão</span><h2>{first.titulo || 'Atendimento'}</h2><p>{customerStep(first).hint}</p></div>
        <div><Link to={'/cliente/servicos/'+first.id}>{customerStep(first).action}<ChevronRight size={16}/></Link></div>
      </> : <>
        <div><span>Assistência técnica</span><h2>Precisa de um técnico?</h2><p>Compare especialidades e avaliações de quem atende na sua região.</p></div>
        <div><Link to="/encontrar-tecnico"><Search size={16}/>Buscar técnicos</Link></div>
      </>}
    </div>
    <nav aria-label="Atalhos de assistência">
      <Link to="/cliente/servicos?fila=revisar"><FileCheck2 size={18}/>Para revisar <strong>{pending.length}</strong></Link>
      <Link to="/cliente/agenda"><CalendarClock size={18}/>Agenda</Link>
      <Link to="/cliente/pagamentos"><WalletCards size={18}/>Pagamentos</Link>
    </nav>
  </section>;
}
