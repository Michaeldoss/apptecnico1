import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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

export function visitDayKey(day:Date) {
  return [day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
}

export function useVisitDay(){
  const [params,setParams]=useSearchParams();
  const raw=params.get('dia');
  const parsed=raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)?new Date(raw+'T12:00:00'):undefined;
  const day=parsed && visitDayKey(parsed)===raw?parsed:undefined;
  function change(date?:Date){
    const next=new URLSearchParams(params);
    if(date)next.set('dia',visitDayKey(date));else next.delete('dia');
    setParams(next,{replace:true,preventScrollReset:true});
  }
  return [day,change] as const;
}

export default function VisitCalendar({ visits, day, onSelect }: {
  visits: Visit[]; day: Date | undefined; onSelect: (day: Date | undefined) => void;
}) {
  const [month,setMonth]=useState(day??new Date());
  const count=(date:Date)=>visits.filter(v=>visitOnDay(v,date)).length;
  const total=day?count(day):visits.length;
  const today=new Date();
  const tomorrow=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1);
  function choose(date?:Date){
    if(date)setMonth(date);
    onSelect(date);
  }
  return <div className="visit-picker">
    <div className="visit-switch">
      <button type="button" aria-pressed={!!day && visitDayKey(day)===visitDayKey(today)} onClick={()=>choose(today)}>Hoje</button>
      <button type="button" aria-pressed={!!day && visitDayKey(day)===visitDayKey(tomorrow)} onClick={()=>choose(tomorrow)}>Amanhã</button>
      <button type="button" onClick={()=>choose(undefined)} aria-pressed={!day}>Todas as datas</button>
    </div>
    <Calendar mode="single" selected={day} month={month} onMonthChange={setMonth} onSelect={choose} locale={ptBR}
      modifiers={{ agendado: date => count(date)>0 }}
      modifiersClassNames={{agendado:'visit-booked'}}
      components={{DayContent:({date})=>{
        const n=count(date);
        return <span title={n?n+(n===1?' visita':' visitas'):undefined}>{date.getDate()}{n>0&&<small aria-label={n+' visitas'}>{n}</small>}</span>;
      }}}/>
    <p role="status">{total} {total===1?'visita':'visitas'} {day?'no dia selecionado':'na agenda'}</p>
  </div>;
}
