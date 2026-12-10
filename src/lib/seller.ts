import type { StoreOrder } from '../types/shopOrders';

export const queues = {
  todos: 'Todos', conferir: 'Pré-pedidos solicitados', separar: 'Para separar',
  envio: 'Em transporte', retirada: 'Aguardando retirada', pagamento: 'Aguardando pagamento',
  estornos: 'Estornos', finalizados: 'Concluídos',
};
export function matchesQueue(o: StoreOrder, key: string) {
  switch (key) {
    case 'separar': return o.stage === 'paid' || o.stage === 'preparing';
    case 'envio': return o.stage === 'shipped';
    case 'retirada': return o.stage === 'ready';
    case 'pagamento': return o.stage === 'waiting';
    case 'estornos': return o.refunded > 0 || ['refund_due','refunded'].includes(o.stage);
    case 'finalizados': return o.stage === 'completed';
    default: return key === 'todos';
  }
}

export function financeSummary(orders: StoreOrder[]) {
  let confirmed = 0, waiting = 0, refunded = 0;
  for (const order of orders) {
    const cents = Math.round(order.total * 100);
    const refund = Math.round((order.refunded || 0) * 100);
    if (['paid','preparing','ready','shipped','completed'].includes(order.stage)) {
      confirmed += Math.max(0, cents - refund);
    }
    if (order.stage === 'waiting') waiting += cents;
    refunded += refund;
  }
  return { confirmed: confirmed / 100, waiting: waiting / 100, refunded: refunded / 100 };
}

export const inventory = {todos:'Todos', zerado:'Sem estoque', baixo:'1 a 3 unidades', normal:'4 ou mais', inativo:'Inativos'};
export function stockGroup(item: {ativo:boolean|null; estoque:number|null}) {
  if (!item.ativo) return 'inativo';
  const qty = item.estoque ?? 0;
  return qty <= 0 ? 'zerado' : qty <= 3 ? 'baixo' : 'normal';
}
