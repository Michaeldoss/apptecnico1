import { orderStatusLabel } from './service-workflow';

export type TrackingRole = 'cliente' | 'tecnico';
type State = { status: string | null; tecnico_id: string | null; cotacao: string | null; etapa_anterior?: string | null; mediacao_ativa?: string | null };
type Stage = [number, string, string];
export function trackingState(o: State, role: TrackingRole) {
  const tech = role === 'tecnico';
  const next: Record<string, Stage> = {
    agendada: [2, 'Visita agendada', tech ? 'Na saída, registre seu deslocamento.' : 'Aguarde a chegada do técnico na data combinada.'],
    em_deslocamento: [2,'Técnico em deslocamento',tech ? 'Registre a chegada ao local.' : 'O técnico está a caminho. A chegada será registrada aqui.'],
    em_diagnostico: [2,'Chegada registrada · diagnóstico',tech ? 'Registre o diagnóstico e o próximo passo.' : 'O técnico está no local verificando o equipamento.'],
    em_andamento: [3,'Em manutenção',tech ? 'Ao terminar, envie o relato para conferência do cliente.' : 'O técnico está executando a manutenção aprovada.'],
    em_espera: [3,'Atendimento em espera',tech ? 'Registre a retomada quando puder prosseguir.' : 'Consulte o motivo da espera no histórico.'],
    aguardando_pecas: [3,'Aguardando peças',tech ? 'Quando a peça chegar, marque o retorno ou retome o serviço.' : 'O chamado segue aberto. Acompanhe a peça e a data de retorno.'],
    nao_concluido: [3,'Serviço não concluído',tech ? 'Informe a continuidade ou marque um retorno.' : 'Veja o motivo registrado. O chamado continua aberto.'],
    retorno_agendado: [2,'Retorno agendado',tech ? 'Registre sua saída para a nova visita.' : 'Aguarde a nova visita na data combinada.'],
    aguardando_aceite: [4,tech ? 'Serviço entregue ao cliente' : 'Serviço entregue para sua conferência',tech ? 'Aguarde a confirmação ou o pedido de revisão do cliente.' : 'Confira o relato e confirme a conclusão ou solicite revisão.'],
    contestada: [3,'Revisão solicitada',tech ? 'Confira o relato do cliente e registre a correção ou o retorno.' : 'O técnico recebeu seu pedido de revisão.'],
    concluida: [4,'Conclusão confirmada','O cliente confirmou a entrega do serviço.'],
    cancelada: [4,'Serviço cancelado','Consulte o motivo do cancelamento no histórico.'],
    encerrada_sem_pecas: [4,'Encerrado por falta de peças','O técnico encerrou o serviço e registrou o motivo no histórico.'],
  };
  const open = ['aberta','em_negociacao'].includes(o.status ?? '');
  let state = next[o.status ?? ''];
  if (open) {
    if (!o.tecnico_id) state=[0,'Aguardando escolha do técnico','Escolha um técnico para receber o pedido.'];
    else if (o.cotacao==='aprovado') state=[1,tech ? 'Cliente aceitou o orçamento' : 'Orçamento aprovado',tech ? 'Combine a data com o cliente e agende a visita.' : 'Aguarde o técnico combinar a visita.'];
    else if (o.cotacao==='enviado') state=[1,tech ? 'Orçamento enviado' : 'Orçamento recebido',tech ? 'Aguarde a decisão do cliente.' : 'Revise o valor e aprove ou recuse a proposta.'];
    else if (o.cotacao==='rejeitado' || o.cotacao==='expirado') state=[1,o.cotacao==='rejeitado'?'Orçamento recusado':'Orçamento vencido',tech?'Revise as condições da proposta com o cliente.':'Aguarde uma nova proposta ou cancele o chamado.'];
    else state=[0,tech?'Solicitação de orçamento recebida':'Aguardando orçamento',tech?'Analise a solicitação e prepare o orçamento.':'Seu pedido foi encaminhado ao técnico.'];
  }
  if(o.status==='em_espera') {
    const previous=next[o.etapa_anterior ?? '']?.[0] ?? (o.cotacao?1:0);
    state=[previous,state[1],state[2]];
  }
  const [phase,label,hint]=state ?? [0,orderStatusLabel(o.status),'Consulte os registros do chamado.'];
  if(o.mediacao_ativa) return {phase,label:'Ocorrência em análise',hint:'Abra Proteção do atendimento para acompanhar o protocolo e a resposta da outra parte.'};
  return {phase,label,hint};
}
export function eventLabel(status: string, role: TrackingRole) {
  const labels: Record<string,string> = {
    taxa_proposta:'Taxa de visita ou diagnóstico proposta',taxa_aprovada:'Cliente aprovou a taxa separadamente',taxa_recusada:'Cliente recusou a taxa',taxa_realizada:'Execução da taxa registrada',
    financeiro_revisao:'Pagamento encaminhado para análise',financeiro_repasse:'Repasse autorizado',financeiro_devolucao:'Devolução integral autorizada',financeiro_devolucao_com_taxa:'Divisão da taxa e devolução autorizada',
    financeiro_liberado:'Repasse confirmado',financeiro_estornado:'Devolução confirmada',financeiro_liquidado_com_taxa:'Liquidação da taxa confirmada',
    abertura:'Solicitação aberta pelo cliente',
    tecnico_atribuido:role==='tecnico'?'Solicitação encaminhada para você':'Solicitação encaminhada ao técnico',
    orcamento_enviado:role==='tecnico'?'Orçamento enviado ao cliente':'Orçamento recebido',
    orcamento_aprovado:role==='tecnico'?'Cliente aceitou o orçamento':'Você aprovou o orçamento',
    orcamento_rejeitado:role==='tecnico'?'Cliente recusou o orçamento':'Você recusou o orçamento',
    aguardando_aceite:'Técnico entregou o serviço para conferência',concluida:'Cliente confirmou a conclusão',
  };
  return labels[status] ?? orderStatusLabel(status);
}
