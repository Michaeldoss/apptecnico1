import { useState } from 'react';
import { Link,useSearchParams } from 'react-router-dom';
import Workspace from '@/components/layout/Workspace';
import OrderJourney from '@/components/service-orders/OrderJourney';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import { trackingState, type TrackingRole } from '@/lib/tracking-state';

export default function OrderTracking({role}:{role:TrackingRole}) {
  const q=useTrackedOrders(role);
  const [params]=useSearchParams();
  const selected=params.get('servico') || params.get('ordem');
  const [filter,setFilter]=useState('');
  const term=filter.trim().toLocaleLowerCase('pt-BR');
  const rows=q.data?.filter(o=>(!selected||selected===o.id) &&
    [o.titulo,o.id,o.endereco_servico,trackingState(o,role).label].join(' ').toLocaleLowerCase('pt-BR').includes(term));
  return <Workspace area={role} title="Rastreamento" subtitle={role==='cliente'?'Veja em que etapa está o serviço e quem precisa agir.':'Acompanhe as visitas, os retornos e as decisões do cliente.'}>
    {selected?<Link className="ux-link" to={'/'+role+'/rastreamento'}>Ver todos os chamados</Link>:
      <label className="ux-list-filter">Buscar chamado<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Assunto, etapa, cidade ou protocolo"/></label>}
    {q.isPending?<p role="status">Consultando chamados…</p>:q.isError?<p role="alert">Não foi possível carregar o rastreamento. <button className="ux-link" onClick={()=>void q.refetch()}>Tentar novamente</button></p>:
      rows?.length?rows.map(o=><OrderJourney key={o.id} order={o} role={role} expanded={!!selected || rows.length===1}/>):
      <div className="ux-empty">
        <p role="status">{selected?'Este chamado não está disponível nesta conta.':term?'Nenhum chamado corresponde à busca.':'Você ainda não tem chamados para acompanhar.'}</p>
        {term && !selected && <button className="ux-link" onClick={() => setFilter('')}>Limpar busca</button>}
        {!selected && !term && role === 'cliente' && <Link className="ux-link" to="/cliente/solicitar-servico">Solicitar atendimento</Link>}
      </div>}
  </Workspace>;
}
