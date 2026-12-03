export type StatusTone = 'success' | 'attention' | 'problem' | 'active' | 'neutral';

const tones: Record<string, StatusTone> = {
  aprovado: 'success', aprovada: 'success', concluida: 'success',
  liberado: 'success', estornado: 'success', liquidado_com_taxa: 'success',
  paid: 'success', ready: 'success', completed: 'success', refunded: 'success',
  em_mediacao: 'attention', pendente: 'attention', enviado: 'attention', aguardando_aceite: 'attention',
  em_espera: 'attention', aguardando_pecas: 'attention', revisao: 'attention',
  retido: 'attention', waiting: 'attention', refund_due: 'attention', expirado: 'attention',
  cancelada: 'problem', cancelado: 'problem', contestada: 'problem', encerrada_sem_pecas: 'problem',
  nao_concluido: 'problem', rejeitado: 'problem', recusada: 'problem', falhado: 'problem',
  cancelled: 'problem', expired: 'attention',
  sem_pagamento: 'neutral', rascunho: 'neutral',
  pago: 'active', repasse: 'active', devolucao: 'active', devolucao_com_taxa: 'active',
};

export function statusTone(status: string | null | undefined): StatusTone {
  return tones[status ?? ''] ?? 'active';
}

export function orderTone(order: { status: string | null; cotacao: string | null; tecnico_id: string | null; mediacao_ativa?:string|null }): StatusTone {
  if(order.mediacao_ativa) return 'attention';
  if (order.status === 'aberta' || order.status === 'em_negociacao') {
    return order.tecnico_id && order.cotacao ? statusTone(order.cotacao) : 'attention';
  }
  return statusTone(order.status);
}
