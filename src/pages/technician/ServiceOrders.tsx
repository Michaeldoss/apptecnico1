import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import ServiceOrderView from '@/components/service-orders/ServiceOrderView';
import { useServiceOrders } from '@/hooks/useServiceOrders';
import { formatCurrency } from '@/lib/format';
import { orderStatuses } from '@/lib/service-workflow';
import { orderTone } from '@/lib/status-tone';
import { trackingState } from '@/lib/tracking-state';

export default function TechnicianServiceOrders() {
  const { orders, contacts } = useServiceOrders();
  const [params] = useSearchParams();
  const selected = params.get('ordem');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  const rows = orders.data ?? [];
  const order = rows.find(row => row.id === selected);
  const client = (id: string | null) => id ? contacts.data?.get(id) : undefined;
  if (order && !orders.isError) return <ServiceOrderView order={order} client={client(order.cliente_id)}/>;
  const search = term.trim().toLocaleLowerCase('pt-BR');
  const shown = rows.filter(row => (!status || row.status === status) &&
    ['OS-' + row.id, row.titulo, row.descricao, client(row.cliente_id)].join(' ').toLocaleLowerCase('pt-BR').includes(search));
  return (
    <TechnicianLayout title="Ordens de serviço" subtitle="Consulte o protocolo, o orçamento e o histórico de cada atendimento."
      action={<Link className="ux-primary" to="/tecnico/servicos">Abrir chamados recebidos</Link>}>
      {orders.isPending ? <p role="status">Consultando ordens de serviço…</p> :
        orders.isError ? <p role="alert">Não foi possível consultar as ordens. <button className="ux-link" onClick={() => void orders.refetch()}>Tentar novamente</button></p> :
        selected ? <p className="ux-empty">Esta ordem não está disponível nesta conta. <Link className="ux-link" to="/tecnico/ordens-servico">Ver minhas ordens</Link></p> :
        <>
          <div className="ux-inline">
            <label className="ux-list-filter">Pesquisar ordem<input type="search" value={term} onChange={e => setTerm(e.target.value)} placeholder="Protocolo, assunto, máquina ou cliente"/></label>
            <label className="ux-list-filter">Situação<select value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">Todas as situações</option>
              {Object.entries(orderStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          </div>
          {contacts.isError && <p role="status">Os nomes dos clientes estão indisponíveis. <button className="ux-link" onClick={() => void contacts.refetch()}>Consultar nomes novamente</button></p>}
          <div className="ux-records">{shown.map(row =>
            <article key={row.id}>
              <div>
                <span className="portal-status" data-tone={orderTone(row)}>{trackingState(row, 'tecnico').label}</span>
                <h2>{row.titulo || 'Atendimento'}</h2>
                <p>OS-{row.id.slice(0, 8)} · {client(row.cliente_id) || 'Cliente do atendimento'} · {new Date(row.created_at).toLocaleDateString('pt-BR')}</p>
                <p>{row.valor_total == null ? 'Valor a combinar' : 'Valor da ordem · ' + formatCurrency(row.valor_total)}</p>
              </div>
              <Link className="ux-link" to={'?ordem=' + row.id}>Ver ordem de serviço</Link>
            </article>)}
            {!shown.length && <p className="ux-empty">{rows.length ? 'Nenhuma ordem corresponde aos filtros.' : 'Você ainda não recebeu ordens de serviço.'}</p>}
          </div>
        </>}
    </TechnicianLayout>
  );
}
