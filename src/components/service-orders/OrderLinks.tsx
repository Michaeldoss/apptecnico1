import { Link } from 'react-router-dom';
import { CalendarDays, FileText, FolderOpen, MessageSquare } from 'lucide-react';
import { visitActive } from '@/lib/service-workflow';
import { visitPeriod, visitDayKey } from './VisitCalendar';
import { trackingState, type TrackingRole } from '@/lib/tracking-state';
import type { TrackedOrder } from './OrderJourney';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import './order-links.css';

export function OrderLinks({order:o,role,chat=false,onQuote}:{order:TrackedOrder;role:TrackingRole;chat?:boolean;onQuote?:()=>void}){
  const tech=role==='tecnico';
  const base=tech?'/tecnico/servicos?ordem='+o.id:'/cliente/servicos/'+o.id;
  const visit=o.data_agendada && visitActive(o.status);
  return <nav className="os-shortcuts" aria-label="Atalhos do chamado">
    {!chat && <Link to={'/'+role+'/mensagens?ordem='+o.id}><MessageSquare/>Conversa</Link>}
    <Link to={base+(tech?'&acao=orcamento':'')+'#proposta-'+o.id} onClick={onQuote}><FileText/>Orçamento</Link>
    <Link to={base+'#documentos-'+o.id} onClick={()=>{
      const el=document.getElementById('documentos-'+o.id);
      if(el instanceof HTMLDetailsElement)el.open=true;
    }}><FolderOpen/>Documentos</Link>
    {visit && <Link to={'/'+role+'/agenda?dia='+visitDayKey(new Date(o.data_agendada!))}><CalendarDays/>Agenda</Link>}
  </nav>;
}

export function ThreadProgress({id,user,role}:{id:string;user:string;role:TrackingRole}){
  const q=useQuery({queryKey:['thread-progress',user,role,id],refetchInterval:15000,queryFn:async()=>{
    const {data,error}=await supabase.from('rastreio_os').select('*').eq('id',id)
      .eq(role==='tecnico'?'tecnico_id':'cliente_id',user).maybeSingle();
    if(error)throw error;
    return data;
  }});
  const o=q.data;
  if(!o)return null;
  return <div className="os-thread-progress">
    <strong>{trackingState(o,role).label}{o.data_agendada && visitActive(o.status)?' · '+visitPeriod(o):''}</strong>
    <OrderLinks order={o} role={role} chat/>
  </div>;
}
