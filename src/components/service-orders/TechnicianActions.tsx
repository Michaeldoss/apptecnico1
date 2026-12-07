import { ArrowRight, CalendarDays, CheckCheck, ChevronDown, ClipboardList, FileText, MapPin, Navigation, RotateCcw, Wrench } from 'lucide-react';
import { stepAction, technicianActions, type OrderStatus } from '@/lib/service-workflow';
import type { TrackedOrder } from './OrderJourney';
import './technician-actions.css';

const icons = {
  agendada: CalendarDays, retorno_agendado: RotateCcw, em_deslocamento: Navigation,
  em_diagnostico: MapPin, em_andamento: Wrench, aguardando_aceite: CheckCheck,
};

export default function TechnicianActions({ order, disabled, onChoose, onQuote }: {
  order: TrackedOrder; disabled: boolean; onChoose: (step: OrderStatus) => void; onQuote: () => void;
}) {
  const { quoteFirst, primary, other, interruptions } = technicianActions(order);
  if (!primary && !quoteFirst && !other.length && !interruptions.length) return null;
  const Icon = quoteFirst ? FileText : icons[primary as keyof typeof icons] ?? ClipboardList;
  const mayDecline = order.status === 'aberta' && !order.cotacao && interruptions.includes('cancelada');
  const quoteTitle = order.cotacao === 'enviado' ? 'Ver orçamento enviado' : 'Preparar orçamento';
  return <section id={'acoes-' + order.id} tabIndex={-1} className="tech-actions" aria-label="Ações do atendimento">
    {(primary || quoteFirst) && <div className="tech-forward">
      <h3>{quoteFirst && order.cotacao === 'enviado' ? 'Aguardando o cliente' : 'Próxima ação'}</h3>
      <button disabled={disabled} type="button" className="ux-primary tech-forward-button" onClick={() => primary ? onChoose(primary) : onQuote()}>
        <Icon size={19} aria-hidden="true"/>{primary ? stepAction(primary, order.status) : quoteTitle}
        <ArrowRight size={16} aria-hidden="true"/>
      </button>
    </div>}
    {mayDecline && <button type="button" className="ux-link" disabled={disabled} onClick={()=>onChoose('cancelada')}>Recusar este chamado</button>}
    {[{title:'Outras etapas da visita',steps:other},{title:'Imprevistos e cancelamento',steps:mayDecline?interruptions.filter(step=>step!=='cancelada'):interruptions}].map(({title,steps}) =>
      steps.length > 0 && <details key={title} className="tech-more">
        <summary>{title}<ChevronDown size={16} aria-hidden="true"/></summary>
        <div>{steps.map(step =>
          <button key={step} disabled={disabled} type="button" className="tech-choice" onClick={() => onChoose(step)}>{stepAction(step,order.status)}</button>
        )}</div>
      </details>
    )}
  </section>;
}
