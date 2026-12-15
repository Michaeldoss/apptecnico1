// This adapter can address only the Asaas sandbox. No customer or amount comes from the browser.
export const scenarios = { conclusao: 0, cancelamento: 620, diagnostico: 520 };
const total = 620;
export const demoPercent = 10; // Sandbox only. Not a production price.
const waiting = (message) => ({ stage: 'aguardando', message });
const allowedId = /^[A-Za-z0-9_-]{1,100}$/;
const review = (message) => ({ stage: 'revisao', message });
const centavos = (value) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-7
    ? Math.round(value * 100)
    : NaN;

// Use the split actually allocated by Asaas. Round its proportional refund only once, in cents.
function allocation(payment, split, refund) {
  const net = centavos(payment.netValue);
  const share = centavos(split.totalValue);
  if (
    !(
      net > 0 &&
      net <= centavos(total) &&
      share > 0 &&
      Math.abs(share - Math.round((net * demoPercent) / 100)) <= 1
    )
  )
    return null;
  const reversed = Math.round((share * centavos(refund)) / centavos(total));
  return {
    commission: share / 100,
    commissionRefund: reversed / 100,
    commissionKept: (share - reversed) / 100,
    fee: (centavos(total) - net) / 100,
  };
}

export function daysLeft(expiry, today) {
  const time = Date.parse(expiry + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(expiry) ||
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== expiry
  )
    return null;
  return (time - Date.parse(today + 'T00:00:00Z')) / 86400000;
}

export async function inspect({ api, customer, id, scenario, issued, today, walletId, release }) {
  if (!Object.hasOwn(scenarios, scenario)) throw Error('Cenário inválido.');
  if (typeof release !== 'function' || typeof walletId !== 'string' || !allowedId.test(walletId))
    return review('Confira a conta principal e a carteira de teste.');
  const ref = 'instalei-piloto-' + id;
  const query = await api('/payments?externalReference=' + encodeURIComponent(ref) + '&limit=2');
  if (!Array.isArray(query.data) || query.hasMore || query.data.length > 1)
    return review('A referência retornou cobranças divergentes.');
  if (!query.data.length)
    return issued.has('criar')
      ? { stage: 'aguardando', message: 'Criação já solicitada. Aguardando identificação da cobrança.' }
      : { stage: 'novo', next: 'criar', message: 'Pronto para gerar a cobrança de R$ 620 no sandbox.' };
  const pid = query.data[0].id;
  if (!issued.has('criar')) return review('Cobrança sem registro de criação neste teste.');
  if (typeof pid !== 'string' || !/^pay_[A-Za-z0-9_-]{1,95}$/.test(pid))
    return review('Identificação de cobrança inválida.');
  const path = '/payments/' + pid;
  const payment = await api(path);
  if (
    payment.id !== pid ||
    payment.customer !== customer ||
    payment.externalReference !== ref ||
    payment.billingType !== 'PIX' ||
    centavos(payment.value) !== 62000 ||
    payment.deleted ||
    payment.chargeback ||
    payment.disputed
  )
    return review('A referência, o pagador ou o valor diverge do teste.');
  const evidence = { payment: pid, paymentStatus: payment.status };
  const split = Array.isArray(payment.split) && payment.split.length === 1 && payment.split[0];
  if (
    !split ||
    split.walletId !== walletId ||
    split.percentualValue !== demoPercent ||
    split.fixedValue != null ||
    typeof split.id !== 'string' ||
    !allowedId.test(split.id) ||
    split.cancellationReason ||
    ['CANCELLED', 'BLOCKED_BY_VALUE_DIVERGENCE'].includes(split.status)
  )
    return {
      ...evidence,
      ...review('A divisão da comissão diverge do teste. Confira a carteira e o percentual.'),
    };
  evidence.splitId = split.id;
  evidence.splitStatus = split.status;
  if (payment.status === 'PENDING' || payment.status === 'OVERDUE') {
    if (issued.has('pagar')) return { ...evidence, ...waiting('Pagamento solicitado. Consulte novamente.') };
    if (payment.status === 'OVERDUE' || split.status !== 'PENDING')
      return { ...evidence, ...review('Confira o vencimento do Pix e a divisão antes do pagamento.') };
    const qr = await api(path + '/pixQrCode');
    if (
      typeof qr.payload !== 'string' ||
      !qr.payload.trim() ||
      typeof qr.encodedImage !== 'string' ||
      !/^[A-Za-z0-9+/=]+$/.test(qr.encodedImage)
    )
      return { ...evidence, ...review('O Asaas ainda não entregou o QR Code do Pix.') };
    return {
      ...evidence,
      stage: 'pix',
      next: 'pagar',
      message: 'Pix de teste gerado. Simule o pagamento no sandbox.',
      image: qr.encodedImage,
      qr: qr.payload,
    };
  }
  if (
    ![
      'RECEIVED',
      'CONFIRMED',
      'REFUNDED',
      'REFUND_REQUESTED',
      'REFUND_IN_PROGRESS',
      'PARTIALLY_REFUNDED',
    ].includes(payment.status)
  )
    return { ...evidence, ...review('Confira a situação da cobrança no Asaas.') };
  if (payment.status === 'CONFIRMED')
    return { ...evidence, ...waiting('Aguardando o recebimento do Pix antes de decidir a liberação.') };
  const refund = scenarios[scenario];
  const amounts = allocation(payment, split, refund);
  if (!amounts)
    return { ...evidence, ...review('Confira a comissão e o valor líquido informado pelo Asaas.') };
  Object.assign(evidence, amounts);
  const refunds = await api(path + '/refunds?limit=100');
  if (!Array.isArray(refunds.data) || refunds.hasMore || refunds.data.length > 1)
    return { ...evidence, ...review('Concilie o histórico de estornos no Asaas.') };
  const item = refunds.data[0];
  if ((refunds.data.length && !item) || (payment.refunds?.length ?? 0) > refunds.data.length)
    return { ...evidence, ...review('O histórico de estornos do pagamento está incompleto.') };
  if (item && (!issued.has('estornar') || centavos(item.value) !== centavos(refund) || !refund))
    return { ...evidence, ...review('Estorno diferente do previsto para o cenário.') };
  if (
    item?.status === 'PENDING' &&
    item.refundedSplits?.length &&
    (item.refundedSplits.length !== 1 ||
      item.refundedSplits[0]?.id !== split.id ||
      centavos(item.refundedSplits[0]?.value) !== centavos(amounts.commissionRefund))
  )
    return { ...evidence, ...review('A comissão do estorno pendente diverge do previsto.') };
  if (item?.status === 'PENDING' && issued.has('confirmar_estorno'))
    return { ...evidence, ...waiting('Confirmação do estorno solicitada. Consulte novamente.') };
  if (item?.status === 'PENDING')
    return {
      ...evidence,
      stage: 'estorno_pendente',
      next: 'confirmar_estorno',
      message: 'O estorno foi solicitado. Falta a confirmação no sandbox.',
    };
  if (item && item.status !== 'DONE')
    return { ...evidence, ...review('Estorno em análise ou recusado pelo provedor.') };
  if (item) {
    const part =
      Array.isArray(item.refundedSplits) && item.refundedSplits.length === 1 && item.refundedSplits[0];
    if (!part || part.id !== split.id || centavos(part.value) !== centavos(amounts.commissionRefund))
      return { ...evidence, ...review('O valor devolvido pela carteira do Instalei diverge do previsto.') };
    if (part.done !== true)
      return { ...evidence, ...waiting('Aguardando confirmação da devolução da comissão.') };
    evidence.refunded = refund;
  } else if (issued.has('estornar') || payment.status === 'PARTIALLY_REFUNDED' || payment.refunds?.length) {
    return { ...evidence, ...waiting('Aguardando o registro do estorno no Asaas.') };
  }
  if (['PROCESSING', 'PENDING', 'PROCESSING_REFUND', 'AWAITING_CREDIT'].includes(split.status))
    return { ...evidence, ...waiting('Aguardando a confirmação da divisão pelo Asaas.') };
  if (split.status !== 'DONE' && !(refund === total && item && split.status === 'REFUNDED'))
    return { ...evidence, ...review('Confira a situação da comissão antes de continuar.') };
  if (evidence.refunded === total)
    return { ...evidence, stage: 'concluido', message: 'Estorno integral confirmado pelo Asaas.' };
  if (['REFUND_REQUESTED', 'REFUND_IN_PROGRESS', 'REFUNDED'].includes(payment.status))
    return { ...evidence, stage: 'aguardando', message: 'Aguardando conciliação do estorno.' };
  let escrow;
  try {
    escrow = await api(path + '/escrow');
  } catch (error) {
    if (error.httpStatus !== 404) throw error;
    return {
      ...evidence,
      stage: 'sem_garantia',
      message: 'Pix recebido. O Asaas ainda não confirmou a garantia nesta subconta.',
    };
  }
  if (typeof escrow?.id !== 'string' || !allowedId.test(escrow.id))
    return { ...evidence, ...review('Identificador de garantia ausente.') };
  Object.assign(evidence, {
    escrowId: escrow.id,
    expiry: escrow.expirationDate,
    escrowStatus: escrow.status,
  });
  evidence.daysLeft = daysLeft(escrow.expirationDate, today);
  if (escrow.status === 'DONE') {
    if (
      escrow.finishReason === 'REQUESTED_BY_CUSTOMER' &&
      issued.has('liberar') &&
      (evidence.refunded ?? 0) === refund
    )
      return {
        ...evidence,
        stage: 'concluido',
        releasedGross: total - refund,
        message: 'Liberação da garantia confirmada pelo Asaas.',
      };
    return {
      ...evidence,
      ...review('A garantia já encerrou sem confirmação da liberação prevista. Confira o motivo no Asaas.'),
    };
  }
  if (escrow.status !== 'ACTIVE' || !(evidence.daysLeft > 0) || evidence.daysLeft > 45)
    return {
      ...evidence,
      ...review('Garantia inativa ou no limite de vencimento. A liberação requer revisão.'),
    };
  if (issued.has('liberar'))
    return { ...evidence, ...waiting('Liberação solicitada. Aguarde a confirmação da garantia pelo Asaas.') };
  return {
    ...evidence,
    stage: 'retido',
    next: refund && !item ? 'estornar' : 'liberar',
    message: item
      ? 'Estorno confirmado. Confira a liberação do valor restante.'
      : 'Garantia ativa confirmada pelo Asaas.',
  };
}

export async function runPilot(ctx, requested) {
  const state = await inspect(ctx);
  if (!requested || requested !== state.next) return state;
  const ref = 'instalei-piloto-' + ctx.id,
    path = '/payments/' + state.payment,
    refund = scenarios[ctx.scenario];
  const operations = {
    criar: [
      '/payments',
      {
        customer: ctx.customer,
        billingType: 'PIX',
        value: total,
        split: [{ walletId: ctx.walletId, percentualValue: demoPercent }],
        dueDate: ctx.today,
        externalReference: ref,
        description: 'Homologação Instalei · ' + ctx.scenario,
      },
    ],
    pagar: ['/sandbox/payment/' + state.payment + '/confirm', {}],
    estornar: [
      path + '/refund',
      {
        value: refund,
        splitRefunds: [{ id: state.splitId, value: state.commissionRefund }],
        description: 'Homologação Instalei · ' + ctx.scenario,
      },
    ],
    confirmar_estorno: ['/sandbox/payment/' + state.payment + '/refund/confirm', {}],
  };
  if (!(await ctx.claim(requested)))
    return {
      ...state,
      next: undefined,
      stage: 'aguardando',
      message: 'Operação já solicitada. Consulte a confirmação do provedor.',
    };
  try {
    if (requested === 'liberar') await ctx.release(state.escrowId);
    else await ctx.api(...operations[requested]);
  } catch (error) {
    // Only allow a retry of a request definitively refused by the provider.
    if ([400, 401, 403, 404, 422].includes(error.httpStatus)) await ctx.reject(requested);
    throw error;
  }
  ctx.issued.add(requested);
  return inspect(ctx);
}
