import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { validPaymentSignature } from '../supabase/functions/_shared/payment-signature.ts';
import { serviceSettlementPaused } from '../supabase/functions/_shared/service-settlement-paused.ts';

test('signed provider event binds the payment to the URL and request', async () => {
  const key = 'test-fixture-only';
  const timestamp = '1700000000';
  const digest = createHmac('sha256', key)
    .update('id:123;request-id:req;ts:' + timestamp + ';')
    .digest('hex');
  const req = new Request('https://example.invalid/?data.id=123', {
    headers: { 'x-signature': 'ts=' + timestamp + ', v1=' + digest, 'x-request-id': 'req' },
  });
  assert.equal(await validPaymentSignature(req, '123', key), true);
  assert.equal(await validPaymentSignature(req, '124', key), false);
  assert.equal(await validPaymentSignature(new Request(req.url), '123', key), false);
});
test('service checkout and release report unavailable without writing a transaction', async () => {
  assert.equal(
    serviceSettlementPaused(new Request('https://example.invalid/', { method: 'POST' })).status,
    409,
  );
  assert.equal(
    serviceSettlementPaused(new Request('https://example.invalid/', { method: 'OPTIONS' })).status,
    200,
  );
});
