import { supabase } from '@/integrations/supabase/client';

export const orderStatuses = {
  aberta: 'Aberta',
  agendada: 'Agendada',
  em_deslocamento: 'Em deslocamento',
  em_diagnostico: 'No local · diagnóstico',
  em_andamento: 'Em manutenção',
  aguardando_aceite: 'Aguardando aceite do cliente',
  contestada: 'Contestada pelo cliente',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
  em_negociacao: 'Em negociação',
} as const;
export type OrderStatus = keyof typeof orderStatuses;
export const orderStatusLabel = (status: string | null) =>
  orderStatuses[status as OrderStatus] ?? status?.replace(/_/g, ' ') ?? 'Não informado';
export const visitActive = (status: string | null) =>
  ['agendada', 'em_deslocamento', 'em_diagnostico', 'em_andamento'].includes(status ?? '');
export const quoteClosed = (status: string | null) =>
  ['aguardando_aceite', 'contestada', 'concluida', 'cancelada'].includes(status ?? '');

const technicianSteps: Partial<Record<OrderStatus, OrderStatus[]>> = {
  aberta: ['agendada', 'em_deslocamento', 'em_diagnostico', 'em_andamento', 'cancelada'],
  agendada: ['agendada', 'em_deslocamento', 'em_diagnostico', 'em_andamento', 'cancelada'],
  em_deslocamento: ['em_diagnostico', 'cancelada'],
  em_diagnostico: ['em_andamento', 'cancelada'],
  em_andamento: ['aguardando_aceite', 'cancelada'],
  contestada: ['aguardando_aceite'],
};
export function availableSteps(status: string | null, approved: boolean) {
  return (technicianSteps[status as OrderStatus] ?? []).filter(
    (step) => step !== 'em_andamento' || approved,
  );
}
export const stepAction: Partial<Record<OrderStatus, string>> = {
  agendada: 'Agendar visita',
  em_deslocamento: 'Registrar saída para o local',
  em_diagnostico: 'Registrar chegada e diagnóstico',
  em_andamento: 'Iniciar manutenção aprovada',
  aguardando_aceite: 'Entregar serviço para aceite',
  cancelada: 'Cancelar atendimento',
};
export async function recordStep(
  order: string,
  version: number,
  step: OrderStatus,
  note?: string,
  visit?: string,
) {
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
  if (e.code === '23505') return 'Você já tem outra visita nesse horário. Escolha outro horário.';
  if ((e.code === 'P0001' || e.code === '40001') && e.message) return e.message;
  return 'Não foi possível registrar a etapa. Consulte a situação atual e tente novamente.';
}
