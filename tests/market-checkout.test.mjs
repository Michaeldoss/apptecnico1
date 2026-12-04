import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addressOf,
  linesOf,
  shopSummary,
  cardBody,
  sandboxUrl,
  paymentState,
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
    url.endsWith('/escrow') ? { status: 'ACTIVE', expirationDate: '2099-12-12' } : p;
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
    path.endsWith('/escrow') ? { status: 'ACTIVE', expirationDate: '2099-12-12' } : { data };
  assert.equal(await paymentState(api, order), 'held');
  data.pop();
  assert.equal(await paymentState(api, order), 'review');
});
