// This adapter can address only the Asaas sandbox. No customer or amount comes from the browser.
export const scenarios = { conclusao: 0, cancelamento: 620, diagnostico: 520 };
const total = 620;
const allowedId = /^[A-Za-z0-9_-]{1,100}$/;
const review = (message) => ({ stage: 'revisao', message });
const centavos = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : NaN;

export function sandboxConfigured(key, customer) {
  return (
    typeof key === 'string' &&
    key.startsWith('$aact_hmlg_') &&
    /^cus_[A-Za-z0-9_-]+$/.test(customer ?? '')
  );
}
export function asaasClient(key, customer, send = fetch) {
  if (!sandboxConfigured(key, customer))
    throw Error('Configure a subconta e o cliente fictício do sandbox.');
  return async (path, body) => {
    const response = await send('https://api-sandbox.asaas.com/v3' + path, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
      headers: {
        accept: 'application/json',
        'User-Agent': 'Instalei-Piloto/1.0',
        access_token: key,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const err = new Error(
        response.status === 401 || response.status === 403
          ? 'O Asaas recusou as credenciais ou permissões da subconta.'
          : response.status === 400
            ? 'O Asaas recusou a operação. Confira os dados do cliente, a garantia e o saldo disponível para estorno.'
            : 'O Asaas não confirmou a consulta ou a operação. Consulte novamente.',
      );
      err.httpStatus = response.status;
      throw err;
    }
    return response.json();
  };
}

export async function inspect({ api, customer, id, scenario, issued, today }) {
  if (!Object.hasOwn(scenarios, scenario)) throw Error('Cenário inválido.');
  const ref = 'instalei-piloto-' + id;
  const query = await api('/payments?externalReference=' + encodeURIComponent(ref) + '&limit=2');
  if (!Array.isArray(query.data) || query.hasMore || query.data.length > 1)
    return review('A referência retornou cobranças divergentes.');
  if (!query.data.length)
    return issued.has('criar')
      ? { stage: 'aguardando', message: 'Criação já solicitada. Aguardando identificação da cobrança.' }
      : { stage: 'novo', next: 'criar', message: 'Pronto para gerar a cobrança de R$ 620 no sandbox.' };
  const pid = query.data[0].id;
  if (!allowedId.test(pid ?? '')) return review('Identificação de cobrança inválida.');
  const path = '/payments/' + pid;
  const payment = await api(path);
  if (
    payment.id !== pid ||
    payment.customer !== customer ||
    payment.externalReference !== ref ||
    payment.billingType !== 'PIX' ||
    centavos(payment.value) !== 62000 ||
    payment.deleted
  )
    return review('A referência, o pagador ou o valor diverge do teste.');
  const evidence = { payment: pid, paymentStatus: payment.status };
  if (payment.status === 'PENDING' || payment.status === 'OVERDUE') {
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
  const refund = scenarios[scenario];
  const refunds = await api(path + '/refunds?limit=100');
  if (!Array.isArray(refunds.data) || refunds.hasMore || refunds.data.length > 1)
    return { ...evidence, ...review('Concilie o histórico de estornos no Asaas.') };
  const item = refunds.data[0];
  if (item && (!issued.has('estornar') || centavos(item.value) !== centavos(refund) || !refund))
    return { ...evidence, ...review('Estorno diferente do previsto para o cenário.') };
  if (item?.status === 'PENDING')
    return {
      ...evidence,
      stage: 'estorno_pendente',
      next: 'confirmar_estorno',
      message: 'O estorno foi solicitado. Falta a confirmação no sandbox.',
    };
  if (item && item.status !== 'DONE')
    return { ...evidence, ...review('Estorno em análise ou recusado pelo provedor.') };
  if (item) evidence.refunded = refund;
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
  if (!allowedId.test(escrow.id ?? ''))
    return { ...evidence, ...review('Identificador de garantia ausente.') };
  Object.assign(evidence, {
    escrowId: escrow.id,
    expiry: escrow.expirationDate,
    escrowStatus: escrow.status,
  });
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
      ...review(
        'A garantia já encerrou sem confirmação da liberação prevista. Confira o motivo no Asaas.',
      ),
    };
  }
  if (
    escrow.status !== 'ACTIVE' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(escrow.expirationDate ?? '') ||
    escrow.expirationDate <= today
  )
    return {
      ...evidence,
      ...review('Garantia inativa ou no limite de vencimento. A liberação requer revisão.'),
    };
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
        dueDate: ctx.today,
        externalReference: ref,
        description: 'Homologação Instalei · ' + ctx.scenario,
      },
    ],
    pagar: ['/sandbox/payment/' + state.payment + '/confirm', {}],
    estornar: [
      path + '/refund',
      { value: refund, description: 'Homologação Instalei · ' + ctx.scenario },
    ],
    confirmar_estorno: ['/sandbox/payment/' + state.payment + '/refund/confirm', {}],
    liberar: ['/escrow/' + state.escrowId + '/finish', {}],
  };
  if (!(await ctx.claim(requested)))
    return {
      ...state,
      next: undefined,
      stage: 'aguardando',
      message: 'Operação já solicitada. Consulte a confirmação do provedor.',
    };
  try {
    await ctx.api(...operations[requested]);
  } catch (error) {
    // Only allow a retry of a request definitively refused by the provider.
    if ([400, 401, 403, 404, 422].includes(error.httpStatus)) await ctx.reject(requested);
    throw error;
  }
  ctx.issued.add(requested);
  return inspect(ctx);
}
