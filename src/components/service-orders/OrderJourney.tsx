import {customerStep} from '@/lib/customer-desk';
import { OrderLinks } from './OrderLinks';
import { visitPeriod } from './VisitCalendar';
import VisitMember from '@/components/assistance/VisitMember';
import { Counterparty, ReviewForm } from '@/components/reputation/Reputation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Check, ChevronDown, CircleDot, CircleCheck, Clock3, CircleAlert, CreditCard, ArrowRight, FileCheck2, MapPin, Send, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import type { Database } from '@/integrations/supabase/types';
import { eventLabel, trackingState, type TrackingRole } from '@/lib/tracking-state';
import { formatCurrency } from '@/lib/format';
import { orderTone, statusTone } from '@/lib/status-tone';
import './order-journey.css';

export type TrackedOrder = Database['public']['Views']['rastreio_os']['Row'];
const phases = [[Send,'Pedido'],[FileCheck2,'Orçamento'],[MapPin,'Visita'],[Wrench,'Manutenção'],[Check,'Encerramento']] as const;
import { moneyLabels } from '@/lib/service-payments';
const when=(v:string)=>new Date(v).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
export function JourneyHistory({id,role,version,quote}:{id:string;role:TrackingRole;version:number;quote?:string|null}) {
  const {user}=useAuth();
  const q=useQuery({enabled:!!user,queryKey:['rastreio-historico',user?.id,role,id,version,quote],refetchInterval:15000,queryFn:async()=>{
    const r=await supabase.from('rastreio_eventos_os').select('evento,autor,relato,registrado_em,visita_em,chave').eq('ordem_id',id).order('ordenacao').order('chave');
    if(r.error) throw r.error;
    return r.data;
  }});
  if(q.isPending) return <p role="status">Buscando registros…</p>;
  if(q.isError) return <p role="alert">Não foi possível consultar o histórico. <button className="ux-link" onClick={()=>void q.refetch()}>Tentar novamente</button></p>;
  return <ol className="oj-events">{q.data.map(e=><li key={e.chave}>
    <i aria-hidden="true"/><div><strong>{eventLabel(e.evento,role)}</strong>
    <small>{e.autor==='cliente'?'Cliente':e.autor==='tecnico'?'Técnico':'Instalei'}{e.registrado_em?' · '+when(e.registrado_em):' · horário não registrado'}</small>
    {e.visita_em && <span>Visita marcada para {when(e.visita_em)}</span>}
    {e.relato && <p>{e.relato}</p>}</div></li>)}</ol>;
}
export default function OrderJourney({order:o,role,expanded=false,links=true,onQuote}:{onQuote?:()=>void;order:TrackedOrder;role:TrackingRole;expanded?:boolean;links?:boolean}) {
  const {userType}=useAuth();
  const [open,setOpen]=useState(expanded);
  const {phase,label,hint}=trackingState(o,role);
  const tone=orderTone(o);
  const StatusIcon={success:CircleCheck,attention:Clock3,problem:CircleAlert,active:CircleDot,neutral:CircleDot}[tone];
  const tech=role==='tecnico';
  const terminal=['concluida','cancelada','encerrada_sem_pecas'].includes(o.status??'');
  const visit=o.data_agendada && ['agendada','retorno_agendado','em_deslocamento'].includes(o.status??'');
  const quoteAction=o.cotacao==='enviado' && !terminal && !o.mediacao_ativa && !['contestada','aguardando_aceite'].includes(o.status??'');
  const action=tech ? (terminal?'Ver atendimento':!o.cotacao && o.status==='aberta'?'Preparar orçamento':o.status==='aguardando_aceite'?'Ver atendimento':'Ver próxima etapa')
    : customerStep(o).action;
  const url=tech?'/tecnico/servicos?ordem='+o.id+(action==='Preparar orçamento'?'&acao=orcamento':''):'/cliente/servicos/'+o.id;
  return <section className="oj-card" aria-label={'Rastreamento de '+o.titulo}>
    <header className="oj-top"><div><h2>{o.titulo || 'Atendimento'}</h2><small>{o.endereco_servico || 'Local a combinar'}{o.created_at?' · '+new Date(o.created_at).toLocaleDateString('pt-BR'):''}</small></div>
    <span className="oj-status portal-status" data-tone={tone}><StatusIcon size={16} aria-hidden="true"/>{label}</span></header>
    {!links && (tech?o.cliente_id:o.tecnico_id) && <Counterparty role={tech?'cliente':'tecnico'} id={(tech?o.cliente_id:o.tecnico_id)!}/>}
    {!links && o.tecnico_id && (!tech || userType==='company') && <VisitMember order={o.id} manage={tech} closed={terminal}/>}
    <ol className="oj-phases" aria-label="Fases do chamado">{phases.map(([Icon,title],i)=><li key={title} aria-current={i===phase?'step':undefined}><span className="oj-phase-icon"><Icon size={17} aria-hidden="true"/></span><span>{title}</span></li>)}</ol>
    <div className="oj-next" data-tone={terminal?tone:'active'}><span className="oj-next-icon" aria-hidden="true">{terminal?<StatusIcon size={19}/>:<ArrowRight size={19}/>}</span><div><strong>{terminal?'Encerramento':'Próximo passo'}</strong><p>{hint}</p></div></div>
    <div className="oj-facts">
    {visit && <p className="oj-line" data-tone="active"><CalendarClock size={16}/>{visitPeriod(o)}</p>}
    {quoteAction && phase!==1 && <p className="oj-line" data-tone="attention"><FileCheck2 size={16}/>{tech?'Orçamento enviado · aguardando o cliente':'Você tem um orçamento para revisar.'}</p>}
    {o.cotacao==='aprovado' && <p className="oj-line" data-tone="success"><FileCheck2 size={16}/>{phase===1?'Valor aprovado':'Orçamento aprovado'}{o.valor_total!=null?' · '+formatCurrency(o.valor_total):''}</p>}
    <p className="oj-line oj-money" data-tone={statusTone(o.financeiro)}><CreditCard size={16}/><span>{o.financeiro === 'sem_pagamento' && o.cotacao === 'aprovado' ? 'Orçamento aceito · nenhuma cobrança pelo site' : moneyLabels[o.financeiro] ?? 'Consulte o pagamento'}{o.valor_retido!=null?' · '+formatCurrency(o.valor_retido):''}</span></p>
    {o.taxa_decisao==='pendente' && !terminal && !o.mediacao_ativa && o.status!=='aguardando_aceite' && <p className="oj-line" data-tone="attention"><FileCheck2 size={16}/>{tech?'Taxa enviada para aceite separado':'Taxa de visita ou diagnóstico aguardando seu aceite'}</p>}
    </div>
    {o.valor_cliente!=null && o.valor_tecnico!=null && <p className="oj-breakdown">Cliente <strong>{formatCurrency(o.valor_cliente)}</strong> · Técnico <strong>{formatCurrency(o.valor_tecnico)}</strong></p>}
    {!links && o.tecnico_id && o.cliente_id && <OrderLinks order={o} role={role} onQuote={onQuote}/>}
    <footer><button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}><ChevronDown size={16} className={open?'oj-flip':''}/>{open?'Ocultar histórico':'Ver histórico'}</button>
    {links && <Link className="ux-link" to={url}>{action}</Link>}</footer>
    {!links && terminal && <ReviewForm key={o.id} context="servico" id={o.id}/>}
    {open && <JourneyHistory id={o.id} version={o.versao_etapa} quote={o.cotacao} role={role}/>}
  </section>;
}
