import { ptBR } from 'date-fns/locale';
import { Calendar } from '@/components/ui/calendar';

type Visit = { data_agendada: string | null; duracao_visita_minutos: number };
const stamp = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const hour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function visitOnDay(visit: Visit, day: Date) {
  if (!visit.data_agendada) return false;
  const start = Date.parse(visit.data_agendada);
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const nextDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return start < nextDay.getTime() && dayStart.getTime() < start + (visit.duracao_visita_minutos ?? 60) * 60_000;
}

export function visitPeriod(visit: Visit) {
  if (!visit.data_agendada) return 'Data a combinar';
  const start = new Date(visit.data_agendada);
  if (!visit.duracao_visita_minutos) return stamp.format(start);
  const end = new Date(start.getTime() + visit.duracao_visita_minutos * 60_000);
  return stamp.format(start) + ' – ' + (start.toDateString() === end.toDateString() ? hour : stamp).format(end);
}

export default function VisitCalendar({ visits, day, onSelect }: {
  visits: Visit[]; day: Date | undefined; onSelect: (day: Date | undefined) => void;
}) {
  return <Calendar mode="single" selected={day} onSelect={onSelect} locale={ptBR}
    modifiers={{ agendado: date => visits.some(visit => visitOnDay(visit, date)) }}
    modifiersStyles={{ agendado: { fontWeight: 800, textDecoration: 'underline' } }} />;
}
