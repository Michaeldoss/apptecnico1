type Job = {
  status:string|null; cotacao:string|null; mediacao_ativa:string|null;
  data_agendada:string|null; duracao_visita_minutos:number;
};
export const groups = {
  todos:'Todos', agenda:'Agendados', espera:'Em espera', orcar:'Para orçar', enviados:'Orçamentos enviados', agendar:'Para agendar',
  rota:'Em deslocamento', execucao:'Em atendimento', pecas:'Aguardando peças',
  aceite:'Aguardando aceite', revisao:'Revisar', encerrados:'Encerrados',
};
export function jobGroup(job:Job) {
  const state=job.status;
  if(job.mediacao_ativa || state==='contestada'|| state==='nao_concluido') return 'revisao';
  if(['concluida','cancelada','encerrada_sem_pecas'].includes(state??'')) return 'encerrados';
  if(state==='em_deslocamento') return 'rota';
  if(state==='aguardando_aceite') return 'aceite';
  if(state==='aguardando_pecas') return 'pecas';
  if(state==='agendada'||state==='retorno_agendado') return 'agenda';
  if(state==='em_andamento') return 'execucao';
  if(state==='aberta'||state==='em_negociacao'||state==='em_diagnostico'){
    if(job.cotacao==='enviado') return 'enviados';
    if(job.cotacao!=='aprovado') return 'orcar';
    return state==='em_diagnostico'?'execucao':'agendar';
  }
  return 'espera';
}
export function nextVisit<T extends Job>(orders:T[], now:number) {
  const candidates=orders.filter(o=>!o.mediacao_ativa && ['agendada','retorno_agendado','em_deslocamento','em_diagnostico','em_andamento'].includes(o.status??''))
    .map(job=>({job,start:Date.parse(job.data_agendada??''),active:['em_deslocamento','em_diagnostico','em_andamento'].includes(job.status??'')}))
    .filter(v=>v.active || v.start+(v.job.duracao_visita_minutos??60)*60000>now)
    .sort((a,b)=>Number(b.active)-Number(a.active)
      || Number(b.job.status==='em_deslocamento')-Number(a.job.status==='em_deslocamento')
      || Number(Number.isFinite(b.start))-Number(Number.isFinite(a.start))
      || a.start-b.start);
  return candidates[0];
}
type Entry={financeiro:string;valor_retido:number|null;mediacao_ativa?:string|null};
export function paymentGroup(o:Entry) {
  if(o.mediacao_ativa||['em_mediacao','revisao'].includes(o.financeiro)) return 'revisao';
  if(['liberado','liquidado_com_taxa'].includes(o.financeiro)) return 'liberados';
  if(['estornado','devolucao','cancelado'].includes(o.financeiro)) return 'devolucoes';
  if(o.financeiro==='sem_pagamento') return 'sem';
  if(o.financeiro==='aguardando_saldo') return 'pendentes';
  if((o.valor_retido??0)>0||['retido','repasse','devolucao_com_taxa'].includes(o.financeiro)) return 'retidos';
  return 'pendentes';
}
