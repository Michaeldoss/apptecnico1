import {customerStep} from '@/lib/customer-desk';
import {jobGroup} from '@/lib/technician-desk';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, ClipboardList, Clock3, Package, Truck, type LucideIcon } from 'lucide-react';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import { useStoreOrders } from '@/hooks/useStoreOrders';
import { trackingState, type TrackingRole } from '@/lib/tracking-state';
import { visitActive } from '@/lib/service-workflow';
import { visitOnDay, visitPeriod } from '@/components/service-orders/VisitCalendar';
import { orderTone, statusTone, type StatusTone } from '@/lib/status-tone';
import { storeOrderStages } from '@/types/shopOrders';
import { formatCurrency } from '@/lib/format';
import './portal-activity.css';

type Row = { title:string; to:string; label:string; detail:string; tone:StatusTone; priority:boolean; event:boolean; time:number };
type Tab = [string,LucideIcon,string];
type Props = { rows:Row[]; title:string; to:string; tabs:[Tab,Tab,Tab]; loading:boolean; failed:boolean; retry:()=>void };

function Activity({rows,title,to,tabs,loading,failed,retry}:Props) {
  const [tab,setTab]=useState(0);
  const [expanded,setExpanded]=useState(false);
  const lists=[
    [...rows].sort((a,b)=>Number(b.priority)-Number(a.priority)||Number(b.event)-Number(a.event)),
    rows.filter(r=>r.priority),
    rows.filter(r=>r.event).sort((a,b)=>a.time-b.time),
  ];
  const visible=lists[tab];
  return <section className="pa-board" aria-label={title}>
    <header><h2>{title}</h2><Link to={to}>Ver todos <ChevronRight size={16}/></Link></header>
    {loading ? <p role="status">Atualizando…</p> : failed ?
      <p role="alert">Não foi possível atualizar. <button className="ux-link" onClick={retry}>Tentar novamente</button></p> :
      <>
        <div className="pa-tabs">
          {tabs.map(([label,Icon],i)=><button key={label} aria-pressed={tab===i} onClick={()=>{setTab(i);setExpanded(false)}}>
            <Icon size={19} aria-hidden="true"/><strong>{lists[i].length}</strong><span>{label}</span>
          </button>)}
        </div>
        {!visible.length ? <p role="status">{tabs[tab][2]}</p> :
          <ul>{visible.slice(0,expanded?undefined:3).map(row=><li key={row.to}>
            <Link to={row.to}>
              <strong>{row.title}</strong>
              <span data-tone={row.tone}>{row.label}</span>
              <small>{row.detail}</small>
              <ChevronRight size={19} aria-hidden="true"/>
            </Link>
          </li>)}</ul>}
        {visible.length>3 && <button className="pa-more" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
          {expanded?'Mostrar menos':'Mostrar mais ('+(visible.length-3)+')'}
        </button>}
      </>}
  </section>;
}

export function ServiceActivity({area}:{area:TrackingRole}) {
  const query=useTrackedOrders(area);
  const client=area==='cliente';
  const today=new Date();
  const rows=(query.data??[]).filter(o=>o.mediacao_ativa || !['concluida','cancelada','encerrada_sem_pecas'].includes(o.status??'')).map(o=>{
    const state=trackingState(o,area);
    const decision=client?customerStep(o):undefined;
    const priority=!o.mediacao_ativa && (client
      ? decision?.queue==='revisar'
      : ['orcar','revisao'].includes(jobGroup(o)));
    const booked=!!o.data_agendada && visitActive(o.status);
    return {title:o.titulo||'Atendimento',label:state.label,tone:orderTone(o),priority,
      event:booked && visitOnDay(o,today),time:Date.parse(o.data_agendada??''),
      detail:(booked?visitPeriod(o)+' · ':'')+(decision?.hint??state.hint),
      to:(client?'/cliente/servicos/':'/tecnico/servicos?ordem=')+o.id};
  });
  return <Activity title={client?'Meus serviços':'Chamados'} to={'/'+area+'/servicos'} rows={rows}
    loading={query.isLoading} failed={query.isError} retry={()=>void query.refetch()} tabs={[
      ['Em aberto',ClipboardList,client?'Seus pedidos de assistência aparecerão aqui.':'Nenhum chamado em aberto.'],
      [client?'Para revisar':'Para responder',Clock3,client?'Nenhum orçamento ou entrega para revisar.':'Nenhuma solicitação ou revisão para responder.'],
      ['Visitas hoje',CalendarDays,'Nenhuma visita marcada para hoje.'],
    ]}/>;
}

export function SalesActivity(){
  const query=useStoreOrders(false);
  const rows=(query.data??[]).filter(o=>!['completed','cancelled','expired','refunded'].includes(o.stage)).map(o=>({
    title:o.items.map(i=>i.qty+' × '+i.name).join(', ')||'Pedido da loja',
    label:storeOrderStages[o.stage]??'Consultar pedido',tone:statusTone(o.stage),
    detail:[o.buyer_name,formatCurrency(o.total),o.method==='pickup'?'Retirada':'Envio'].filter(Boolean).join(' · '),
    priority:['paid','preparing'].includes(o.stage),event:['ready','shipped'].includes(o.stage),
    time:Date.parse(o.created_at),to:'/loja/orders?pedido='+o.id,
  }));
  return <Activity title="Pedidos da loja" to="/loja/orders" rows={rows} loading={query.isLoading}
    failed={query.isError} retry={()=>void query.refetch()} tabs={[
      ['Em aberto',ClipboardList,'Novos pedidos aparecerão aqui.'],
      ['Para separar',Package,'Nenhum pedido com pagamento confirmado para separar.'],
      ['Envio ou retirada',Truck,'Nenhum pedido enviado ou pronto para retirada.'],
    ]}/>;
}
