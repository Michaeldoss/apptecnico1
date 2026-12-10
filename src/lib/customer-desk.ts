type Service = {
  status: string | null; tecnico_id: string | null; mediacao_ativa: string | null;
  cotacao: string | null; taxa_decisao: string | null;
};
export const customerQueues = {
  todos:'Todos', revisar:'Para revisar', visitas:'Visitas e retornos',
  andamento:'Em andamento', analise:'Revisões e mediações', encerrados:'Encerrados',
};

export function customerStep(o: Service) {
  const status=o.status??'';
  if(o.mediacao_ativa) return {queue:'analise', action:'Acompanhar mediação', hint:'Confira o protocolo e as respostas na proteção do atendimento.'};
  if(['concluida','cancelada','encerrada_sem_pecas'].includes(status))
    return {queue:'encerrados',action:'Ver atendimento'};
  if(status==='contestada') return {queue:'analise',action:'Acompanhar revisão'};
  if(!o.tecnico_id && status==='aberta')
    return {queue:'revisar',action:'Escolher técnico',hint:'Escolha quem vai receber a solicitação.'};
  if(o.tecnico_id && status==='aguardando_aceite')
    return {queue:'revisar',action:'Conferir entrega',hint:'Leia o relato e confirme a conclusão ou peça uma revisão.'};
  if(o.tecnico_id && o.taxa_decisao==='pendente')
    return {queue:'revisar',action:'Conferir taxa',hint:o.cotacao==='enviado'?'Confira a taxa de visita ou diagnóstico e o orçamento separadamente.':'A taxa de visita ou diagnóstico precisa da sua decisão.'};
  if(o.tecnico_id && o.cotacao==='enviado')
    return {queue:'revisar',action:'Revisar orçamento',hint:'Confira os valores e as condições antes de decidir.'};
  if(['agendada','retorno_agendado','em_deslocamento'].includes(status))
    return {queue:'visitas',action:'Acompanhar visita'};
  return {queue:'andamento',action:'Ver atendimento'};
}
export function matchesCustomerSearch(o:{id:string;titulo:string|null;descricao:string|null;endereco_servico:string|null},term:string) {
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return normalize([o.titulo,o.descricao,'OS-'+o.id,o.endereco_servico].join(' ')).includes(normalize(term.trim()));
}
