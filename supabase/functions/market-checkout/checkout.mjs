export const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export const cents = (n) => (Number.isFinite(n) ? Math.round(n * 100) : NaN);
export const sameMoney = (a, b) => cents(a) === cents(b);
export function addressOf(raw) {
  const out = {};
  for (const [key, limit] of Object.entries({
    cep: 8,
    endereco: 160,
    numero: 16,
    complemento: 80,
    bairro: 100,
    cidade: 100,
    estado: 2,
  })) {
    const v = raw?.[key];
    if (typeof v !== 'string' || v.trim().length > limit || (!v.trim() && key !== 'complemento'))
      throw Error('Confira o endereço completo.');
    out[key] = v.trim();
  }
  if (
    !/^\d{8}$/.test(out.cep) ||
    !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(out.estado)
  )
    throw Error('Confira o CEP e a UF.');
  return out;
}
export function linesOf(input) {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > 50 ||
    new Set(input.map((i) => i?.id)).size !== input.length
  )
    throw Error('Confira os itens da compra.');
  return input
    .map((i) => {
      if (
        !uuid(i.id) ||
        !Number.isInteger(i.quantity) ||
        i.quantity < 1 ||
        i.quantity > 999999 ||
        !Number.isFinite(i.price) ||
        i.price <= 0
      )
        throw Error('Confira os itens da compra.');
      return {
        id: i.id,
        quantity: i.quantity,
        price: i.price,
        referral: uuid(i.referral) ? i.referral : null,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
export function shopSummary(lines, offers, choices, rates, eligible) {
  const sums = new Map();
  for (const l of lines) {
    const o = offers.find((o) => o.id === l.id);
    if (!o || o.estoque < l.quantity || !sameMoney(o.preco, l.price))
      throw Error('Preço ou estoque mudou. Atualize o carrinho.');
    sums.set(o.loja_id, (sums.get(o.loja_id) || 0) + cents(o.preco) * l.quantity);
  }
  const result = {};
  for (const [shop, sum] of sums) {
    const choice = choices?.[shop];
    if (!choice || !['PIX', 'CREDIT_CARD', 'NONE'].includes(choice.method))
      throw Error('Selecione a entrega e o pagamento para cada loja.');
    const deferred = choice.service === null;
    const rate = deferred
      ? null
      : rates
          .find((r) => r.shopId === shop)
          ?.options?.find(
            (o) =>
              o.service === choice.service && sameMoney(o.price, choice.freight) && o.days === choice.days,
          );
    if (!deferred && !rate) throw Error('O frete mudou. Consulte as opções de entrega novamente.');
    if (choice.method !== 'NONE' && (!eligible(shop) || deferred))
      throw Error('Pagamento indisponível para esta loja ou entrega.');
    result[shop] = {
      subtotal: sum / 100,
      service: rate?.service ?? 'A combinar com a loja',
      freight: rate?.price ?? null,
      days: rate?.days ?? null,
      method: choice.method,
      preferred: ['PIX', 'CREDIT_CARD'].includes(choice.preferred) ? choice.preferred : 'NONE',
    };
  }
  return result;
}
export const refFor = (id) => 'instalei-market-' + id;
export function sandboxUrl(raw, id) {
  try {
    const u = new URL(raw);
    return u.origin === 'https://sandbox.asaas.com' &&
      !u.username &&
      !u.password &&
      (u.pathname === '/checkoutSession/show/' + id ||
        (u.pathname === '/checkoutSession/show' && u.searchParams.get('id') === id))
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function cardBody(order, returnOrigin) {
  const path = returnOrigin + '/minhas-compras?pagamento=' + order.request_id;
  return {
    billingTypes: ['CREDIT_CARD'],
    chargeTypes: order.max_installments > 1 ? ['DETACHED', 'INSTALLMENT'] : ['DETACHED'],
    ...(order.max_installments > 1 ? { installment: { maxInstallmentCount: order.max_installments } } : {}),
    minutesToExpire: 30,
    externalReference: refFor(order.request_id),
    callback: { successUrl: path, cancelUrl: path, expiredUrl: path },
    items: [
      {
        name: 'Pedido ' + order.request_id.slice(0, 8),
        description: 'Produtos e frete da loja',
        quantity: 1,
        value: order.total,
      },
    ],
  };
}
export async function paymentState(api, order, customer, escrows = new Map()) {
  const card = order.method === 'CREDIT_CARD';
  let payment;
  if (card) {
    const payments = await api(
      '/payments?checkoutSession=' + encodeURIComponent(order.provider_id) + '&limit=13',
    );
    if (payments.hasMore || !Array.isArray(payments.data) || payments.data.length > order.max_installments)
      return 'review';
    if (!payments.data.length) return 'pending';
    if (payments.data.length > 1) {
      const group = payments.data;
      const installment = group[0].installment;
      if (
        !installment ||
        new Set(group.map((p) => p.id)).size !== group.length ||
        group.some(
          (p) =>
            p.checkoutSession !== order.provider_id ||
            p.billingType !== 'CREDIT_CARD' ||
            p.installment !== installment ||
            p.deleted ||
            !(p.value > 0),
        ) ||
        group.reduce((sum, p) => sum + cents(p.value), 0) !== cents(order.total)
      )
        return 'review';
      if (group.every((p) => p.status === 'REFUNDED')) return 'refunded';
      if (group.some((p) => p.refunds?.length || p.chargeback)) return 'review';
      if (!group.every((p) => ['CONFIRMED', 'RECEIVED'].includes(p.status))) return 'review';
      const states = [];
      for (const p of group) states.push(await escrowState(api, p.id, order, escrows));
      if (order.release_escrows?.length && escrows.size !== order.release_escrows.length) return 'review';
      if (states.every((s) => s === 'held')) return 'held';
      if (states.every((s) => s === 'released')) return 'released';
      if (states.every((s) => ['releasing', 'released'].includes(s))) return 'releasing';
      if (states.every((s) => s === 'received')) return 'received';
      return 'review';
    }
    payment = await api('/payments/' + encodeURIComponent(payments.data[0].id));
    if (payment.checkoutSession !== order.provider_id || payment.id !== payments.data[0].id) return 'review';
  } else {
    payment = await api('/payments/' + encodeURIComponent(order.provider_id));
    if (
      payment.id !== order.provider_id ||
      payment.customer !== customer ||
      payment.externalReference !== refFor(order.request_id)
    )
      return 'review';
  }
  if (!sameMoney(payment.value, order.total) || payment.billingType !== order.method) return 'review';
  if (payment.status === 'REFUNDED') return 'refunded';
  if (
    payment.deleted ||
    payment.refunds?.length ||
    payment.chargeback ||
    [
      'REFUND_REQUESTED',
      'REFUND_IN_PROGRESS',
      'CHARGEBACK_REQUESTED',
      'CHARGEBACK_DISPUTE',
      'PARTIALLY_REFUNDED',
    ].includes(payment.status)
  )
    return 'review';
  if (['PENDING', 'AWAITING_RISK_ANALYSIS'].includes(payment.status)) return 'pending';
  if (payment.status === 'OVERDUE') return 'review';
  if (!['RECEIVED', 'CONFIRMED'].includes(payment.status)) return 'review';
  if (order.release_escrows?.length > 1) return 'review';
  return await escrowState(api, payment.id, order, escrows);
}
async function escrowState(api, id, order, escrows) {
  try {
    const escrow = await api('/payments/' + encodeURIComponent(id) + '/escrow');
    if (typeof escrow.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(escrow.id)) return 'review';
    escrows.set(escrow.id, escrow.expirationDate);
    const claimed = order.delivery_state === 'complete' && order.release_escrows?.includes(escrow.id);
    if (order.release_escrows?.length && !claimed) return 'review';
    if (escrow.status === 'DONE')
      return claimed && escrow.finishReason === 'REQUESTED_BY_CUSTOMER' ? 'released' : 'review';
    if (
      escrow.status === 'ACTIVE' &&
      /^\d{4}-\d{2}-\d{2}$/.test(escrow.expirationDate) &&
      escrow.expirationDate > new Date().toISOString().slice(0, 10)
    )
      return claimed ? 'releasing' : 'held';
    return 'review';
  } catch (e) {
    if (e.httpStatus === 404) return 'received';
    throw e;
  }
}

// No scheduler, seller action, shipping label or elapsed date can initiate this call.
export async function receiveOrder(api, row, customer, result, claim, release) {
  if (!['complete', 'partial', 'damaged', 'missing'].includes(result)) throw Error('Confira a entrega.');
  if (row.delivery_state !== 'awaiting') return;
  if (result !== 'complete') {
    await claim(result, []);
    return;
  }
  if (!release) throw Error('Conta principal de teste indisponível.');
  const escrows = new Map();
  if (row.state !== 'held' || (await paymentState(api, row, customer, escrows)) !== 'held')
    throw Error('Confira a situação da garantia antes de confirmar a entrega.');
  if (!(await claim(result, [...escrows.keys()]))) return;
  // Timeouts and partial installment releases are reconciled by reading the provider.
  // The reservation is never replayed blindly.
  for (const id of escrows.keys()) await release(id);
}
