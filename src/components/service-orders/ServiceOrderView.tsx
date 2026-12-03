import { Link } from 'react-router-dom';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import OrderJourney, { type TrackedOrder } from './OrderJourney';

export default function ServiceOrderView({ order, client }: { order: TrackedOrder; client?: string }) {
  const work = '/tecnico/servicos?ordem=' + order.id;
  return (
    <TechnicianLayout title={'OS-' + order.id.slice(0, 8)} subtitle={order.titulo ?? undefined}
      action={<Link className="ux-secondary" to="/tecnico/ordens-servico">Voltar às ordens</Link>}>
      <OrderJourney order={order} role="tecnico" expanded links={false}/>
      <section className="ux-order-sheet">
        <h2>Dados do atendimento</h2>
        <dl>
          <dt>Protocolo</dt><dd>{order.id}</dd>
          <dt>Cliente</dt><dd>{client || 'Cliente do atendimento'}</dd>
          <dt>Local do serviço</dt><dd>{order.endereco_servico || 'A combinar'}</dd>
        </dl>
        {order.descricao && <p className="whitespace-pre-line">{order.descricao}</p>}
        {order.aceite_final_em && <p>Conclusão confirmada pelo cliente em {new Date(order.aceite_final_em).toLocaleString('pt-BR')}.</p>}
        <div className="ux-inline">
          <Link className="ux-primary" to={work}>Abrir atendimento e documentos</Link>
          <Link className="ux-link" to={work + '&acao=orcamento'}>Ver orçamento</Link>
          <Link className="ux-link" to={'/tecnico/mensagens?ordem=' + order.id}>Conversa do chamado</Link>
        </div>
      </section>
    </TechnicianLayout>
  );
}
