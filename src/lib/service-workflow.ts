import { supabase } from '@/integrations/supabase/client';

export const orderStatuses = {
  aberta: 'Solicitação aberta',
  em_espera: 'Atendimento em espera',
  aguardando_pecas: 'Aguardando peças',
  nao_concluido: 'Serviço não concluído',
  retorno_agendado: 'Retorno agendado',
  encerrada_sem_pecas: 'Encerrado por falta de peças',
  agendada: 'Visita agendada',
  em_deslocamento: 'Em deslocamento',
  em_diagnostico: 'Chegada registrada · diagnóstico',
  em_andamento: 'Em manutenção',
  aguardando_aceite: 'Aguardando aceite do cliente',
  contestada: 'Contestada pelo cliente',
  concluida: 'Conclusão confirmada',
  cancelada: 'Cancelada',
  em_negociacao: 'Em negociação',
} as const;
export type OrderStatus = keyof typeof orderStatuses;
export const orderStatusLabel = (status: string | null) =>
  orderStatuses[status as OrderStatus] ?? status?.replace(/_/g, ' ') ?? 'Não informado';
export const visitActive = (status: string | null) =>
  ['agendada', 'retorno_agendado', 'em_deslocamento', 'em_diagnostico', 'em_andamento'].includes(status ?? '');
export const quoteClosed = (status: string | null) =>
  ['aguardando_aceite', 'contestada', 'concluida', 'cancelada', 'encerrada_sem_pecas'].includes(status ?? '');

const technicianSteps: Partial<Record<OrderStatus, OrderStatus[]>> = {
  aberta: ['agendada','em_deslocamento','em_diagnostico','em_andamento','em_espera','cancelada'],
  em_negociacao: ['agendada','em_diagnostico','em_espera','cancelada'],
  agendada: ['em_deslocamento','em_diagnostico','em_andamento','agendada','em_espera','cancelada'],
  em_deslocamento: ['em_diagnostico','nao_concluido','em_espera','cancelada'],
  em_diagnostico: ['em_andamento','aguardando_pecas','nao_concluido','em_espera','encerrada_sem_pecas','cancelada'],
  em_andamento: ['aguardando_aceite','aguardando_pecas','nao_concluido','em_espera','encerrada_sem_pecas','cancelada'],
  em_espera: ['agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_pecas','nao_concluido','cancelada'],
  aguardando_pecas: ['retorno_agendado','em_andamento','encerrada_sem_pecas','cancelada'],
  nao_concluido: ['retorno_agendado','em_andamento','aguardando_pecas','encerrada_sem_pecas','cancelada'],
  retorno_agendado: ['em_deslocamento','em_diagnostico','retorno_agendado','aguardando_pecas','nao_concluido','em_espera','cancelada'],
  contestada: ['retorno_agendado','em_andamento','aguardando_aceite','aguardando_pecas','nao_concluido','encerrada_sem_pecas','cancelada'],
};
export function availableSteps(status: string | null, approved: boolean, financial?: string) {
  return (technicianSteps[status as OrderStatus] ?? []).filter(
    (step) => !['em_andamento','aguardando_aceite'].includes(step) || (approved && financial !== 'aguardando_custodia'),
  );
}
const stepLabels: Partial<Record<OrderStatus, string>> = {
  agendada: 'Agendar visita',
  em_deslocamento: 'Estou a caminho',
  em_diagnostico: 'Cheguei ao local',
  em_andamento: 'Iniciar manutenção',
  aguardando_aceite: 'Concluí a manutenção',
  em_espera: 'Pausar atendimento',
  aguardando_pecas: 'Aguardar uma peça',
  nao_concluido: 'Não consegui concluir',
  retorno_agendado: 'Marcar retorno',
  encerrada_sem_pecas: 'Encerrar por falta de peças',
  cancelada: 'Cancelar atendimento',
};

export function stepAction(step: OrderStatus, current: string | null) {
  if (schedulesVisit(step) && current === step) return step === 'agendada' ? 'Remarcar visita' : 'Remarcar retorno';
  if (step === 'em_andamento' && ['aguardando_pecas','nao_concluido','contestada','em_espera'].includes(current ?? '')) return 'Retomar manutenção';
  if (step === 'aguardando_aceite' && current === 'contestada') return 'Enviar correção ao cliente';
  return stepLabels[step] ?? orderStatusLabel(step);
}

const interruptions = new Set<OrderStatus>(['em_espera','aguardando_pecas','nao_concluido','encerrada_sem_pecas','cancelada']);

export function technicianActions(order: { status: string | null; cotacao: string | null; etapa_anterior: string | null; financeiro?:string }) {
  const allowed = availableSteps(order.status, order.cotacao === 'aprovado', order.financeiro);
  const normal = allowed.filter(step => !interruptions.has(step));
  const resume = order.status === 'em_espera' ? normal.find(step => step === order.etapa_anterior) : undefined;
  const preferred = resume ?? normal[0];
  const quoteFirst = order.cotacao !== 'aprovado' && ['aberta','em_negociacao','em_diagnostico'].includes(order.status ?? '');
  return {
    quoteFirst,
    primary: quoteFirst ? undefined : preferred,
    other: quoteFirst ? normal : normal.filter(step => step !== preferred),
    interruptions: allowed.filter(step => interruptions.has(step)),
  };
}
export const requiresReport = (step: string) => ['aguardando_aceite','contestada','em_espera','aguardando_pecas','nao_concluido','encerrada_sem_pecas','cancelada'].includes(step);
export const schedulesVisit = (step: string) => ['agendada','retorno_agendado'].includes(step);
export const canCancel = (status: string | null) => (technicianSteps[status as OrderStatus] ?? []).includes('cancelada');
export async function recordStep(
  order: string,
  version: number,
  step: OrderStatus,
  note?: string,
  visit?: string,
  duration?: number,
) {
  if (schedulesVisit(step) && visit && duration !== undefined) {
    const { error } = await supabase.rpc('agendar_visita_os', {
      p_ordem: order, p_versao: version, p_etapa: step, p_visita: visit, p_duracao: duration,
    });
    if (error) throw error;
    return;
  }
  const { error } = await supabase.rpc('registrar_etapa_os', {
    p_ordem: order,
    p_versao: version,
    p_etapa: step,
    ...(note?.trim() ? { p_relato: note.trim() } : {}),
    ...(visit ? { p_visita: visit } : {}),
  });
  if (error) throw error;
}
export function stepError(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (e.code === '23P01') return 'Este período se sobrepõe a outra visita. Altere o horário ou a duração.';
  if (e.code === '23505') return 'Você já tem outra visita nesse horário. Escolha outro horário.';
  if ((e.code === 'P0001' || e.code === '40001') && e.message) return e.message;
  return 'Não foi possível registrar a etapa. Consulte a situação atual e tente novamente.';
}
