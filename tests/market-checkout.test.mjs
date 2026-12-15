import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addressOf,
  linesOf,
  shopSummary,
  cardBody,
  sandboxUrl,
  paymentState,
  receiveOrder,
  refFor,
} from '../supabase/functions/market-checkout/checkout.mjs';
const id = '5efbd62f-fbc1-4503-9fbb-c06fbc217ae0',
  shop = 'b6375157-4bd0-4155-903b-cb00f575f72b';
const lines = [{ id, quantity: 2, price: 30 }];
const offers = [{ id, preco: 30, estoque: 2, loja_id: shop }];
const choices = { [shop]: { service: 'Expresso', days: 2, freight: 12.75, method: 'PIX' } };
const rates = [{ shopId: shop, options: [{ service: 'Expresso', days: 2, price: 12.75 }] }];
test('delivery quote binds items, transport, term, amount and eligible shop', () => {
  assert.equal(linesOf(lines)[0].referral, null);
  assert.equal(shopSummary(lines, offers, choices, rates, () => true)[shop].subtotal, 60);
  assert.throws(() => shopSummary(lines, offers, choices, [], () => true), /frete mudou/);
  assert.throws(() => shopSummary(lines, offers, choices, rates, () => false), /indisponível/);
  assert.throws(
    () => shopSummary(lines, [{ ...offers[0], preco: 31 }], choices, rates, () => true),
    /estoque/,
  );
  assert.throws(() => addressOf({ cep: '12345' }), /endereço/);
  assert.equal(
    shopSummary(lines, offers, { [shop]: { service: null, method: 'NONE' } }, [], () => false)[shop].freight,
    null,
  );
});
test('checkout accepts free pickup only when quoted by that shop and records no delivery date', () => {
  const pickup = { service: 'Retirada na loja', days: null, price: 0 };
  const selected = { [shop]: { service: pickup.service, freight: 0, days: null, method: 'NONE' } };
  const quote = shopSummary(lines, offers, selected, [{ shopId: shop, options: [pickup] }], () => false)[
    shop
  ];
  assert.equal(quote.freight, 0);
  assert.equal(quote.days, null);
  assert.equal(quote.service, pickup.service);
  assert.throws(() => shopSummary(lines, offers, selected, rates, () => false), /frete mudou/);
});
test('hosted card uses only its seller installment limit and a sandbox link for this session', () => {
  const order = { request_id: id, total: 72.75, max_installments: 3 };
  const payload = cardBody(order, 'https://instalei.com.br');
  assert.deepEqual(payload.installment, { maxInstallmentCount: 3 });
  assert.equal(cardBody({ ...order, max_installments: 1 }, 'https://instalei.com.br').installment, undefined);
  assert.equal(payload.items[0].value, 72.75);
  assert.equal(payload.externalReference, refFor(id));
  assert.equal(sandboxUrl('https://example.com/' + id, id), null);
  assert.ok(sandboxUrl('https://sandbox.asaas.com/checkoutSession/show?id=' + id, id));
});
test('Pix requires the right buyer, amount, reference and active guarantee', async () => {
  const order = { request_id: id, method: 'PIX', provider_id: 'pay_1', total: 72.75 };
  const pay = {
    id: 'pay_1',
    customer: 'cus_test',
    externalReference: refFor(id),
    billingType: 'PIX',
    status: 'RECEIVED',
    value: 72.75,
  };
  const api = (p) => async (url) =>
    url.endsWith('/escrow') ? { id: 'esc_1', status: 'ACTIVE', expirationDate: '2099-12-12' } : p;
  assert.equal(await paymentState(api(pay), order, 'cus_test'), 'held');
  assert.equal(await paymentState(api({ ...pay, value: 72 }), order, 'cus_test'), 'review');
  assert.equal(await paymentState(api(pay), order, 'cus_other'), 'review');
  assert.equal(await paymentState(api({ ...pay, status: 'REFUNDED' }), order, 'cus_test'), 'refunded');
});
test('card reconciliation verifies every installment and its full order value', async () => {
  const order = {
    request_id: id,
    method: 'CREDIT_CARD',
    provider_id: 'session',
    total: 72.75,
    max_installments: 3,
  };
  const data = [24.25, 24.25, 24.25].map((value, i) => ({
    id: 'pay_' + i,
    checkoutSession: 'session',
    installment: 'inst',
    value,
    billingType: 'CREDIT_CARD',
    status: 'CONFIRMED',
  }));
  const api = async (path) =>
    path.endsWith('/escrow') ? { id: 'esc_1', status: 'ACTIVE', expirationDate: '2099-12-12' } : { data };
  assert.equal(await paymentState(api, order), 'held');
  data.pop();
  assert.equal(await paymentState(api, order), 'review');
});

test('only an authenticated full receipt with an active matching guarantee can request release once', async () => {
  const row = {
    request_id: id,
    method: 'PIX',
    provider_id: 'pay_1',
    total: 72.75,
    state: 'held',
    delivery_state: 'awaiting',
  };
  const payment = {
    id: 'pay_1',
    customer: 'cus_1',
    externalReference: refFor(id),
    value: 72.75,
    billingType: 'PIX',
    status: 'RECEIVED',
  };
  let guarantee = { id: 'esc_1', status: 'ACTIVE', expirationDate: '2099-12-12' };
  const sent = [];
  const release = async (id) => sent.push('/escrow/' + id + '/finish');
  const api = async (path, body) => {
    if (body) {
      assert.fail('subaccount must not release escrow');
      return {};
    }
    return path.endsWith('/escrow') ? guarantee : payment;
  };
  const claims = [];
  const claim = async (type, ids) => {
    claims.push([type, ids]);
    return true;
  };
  for (const type of ['missing', 'partial', 'damaged']) {
    await receiveOrder(api, row, 'cus_1', type, claim);
    assert.deepEqual(claims.at(-1), [type, []]);
    await receiveOrder(api, { ...row, delivery_state: type }, 'cus_1', 'complete', claim, release);
  }
  const before = claims.length;
  await assert.rejects(receiveOrder(api, row, 'cus_1', 'complete', claim), /principal/);
  assert.equal(claims.length, before);
  await receiveOrder(api, row, 'cus_1', 'complete', async () => false, release);
  assert.deepEqual(sent, []);
  guarantee.expirationDate = '2020-01-01';
  await assert.rejects(receiveOrder(api, row, 'cus_1', 'complete', claim, release));
  guarantee.expirationDate = '2099-12-12';
  payment.refunds = [{ status: 'PENDING' }];
  await assert.rejects(receiveOrder(api, row, 'cus_1', 'complete', claim, release));
  delete payment.refunds;
  await assert.rejects(receiveOrder(api, row, 'cus_other', 'complete', claim, release));
  await receiveOrder(api, row, 'cus_1', 'complete', claim, release);
  assert.deepEqual(claims.at(-1), ['complete', ['esc_1']]);
  assert.deepEqual(sent, ['/escrow/esc_1/finish']);
  const accepted = { ...row, delivery_state: 'complete', release_escrows: ['esc_1'] };
  assert.equal(await paymentState(api, accepted, 'cus_1'), 'releasing');
  guarantee = { ...guarantee, status: 'DONE', finishReason: 'REQUESTED_BY_CUSTOMER' };
  assert.equal(await paymentState(api, accepted, 'cus_1'), 'released');
  assert.equal(await paymentState(api, row, 'cus_1'), 'review');
  guarantee.finishReason = 'EXPIRED';
  assert.equal(await paymentState(api, accepted, 'cus_1'), 'review');
});

test('installment release checks all pieces of the charge, deduplicates a shared escrow and handles partial completion', async () => {
  const row = {
    request_id: id,
    method: 'CREDIT_CARD',
    provider_id: 'session',
    max_installments: 3,
    total: 60,
    state: 'held',
    delivery_state: 'awaiting',
  };
  const payments = [0, 1, 2].map((i) => ({
    id: 'pay_' + i,
    installment: 'inst',
    billingType: 'CREDIT_CARD',
    checkoutSession: 'session',
    value: 20,
    status: 'CONFIRMED',
  }));
  const base = { status: 'ACTIVE', expirationDate: '2099-12-12' };
  const escrows = [
    { ...base, id: 'esc_a' },
    { ...base, id: 'esc_a' },
    { ...base, id: 'esc_b' },
  ];
  const sent = [];
  const release = async (id) => sent.push('/escrow/' + id + '/finish');
  const api = async (path, body) => {
    if (body) {
      assert.fail('subaccount must not release escrow');
      return {};
    }
    return path.includes('?') ? { data: payments } : escrows[Number(path.split('/')[2].slice(-1))];
  };
  await receiveOrder(
    api,
    row,
    null,
    'complete',
    async (_, ids) => {
      assert.deepEqual(ids, ['esc_a', 'esc_b']);
      return true;
    },
    release,
  );
  assert.deepEqual(sent, ['/escrow/esc_a/finish', '/escrow/esc_b/finish']);
  Object.assign(row, { delivery_state: 'complete', release_escrows: ['esc_a', 'esc_b'] });
  for (const escrow of escrows.slice(0, 2))
    Object.assign(escrow, { status: 'DONE', finishReason: 'REQUESTED_BY_CUSTOMER' });
  assert.equal(await paymentState(api, row), 'releasing');
  escrows[2].id = 'esc_unknown';
  assert.equal(await paymentState(api, row), 'review');
  escrows[2] = { ...escrows[0] };
  assert.equal(await paymentState(api, row), 'review');
});
