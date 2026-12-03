import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  sandboxConfigured,
  asaasClient,
  runPilot,
} from '../supabase/functions/asaas-pix-teste/pilot.mjs';

function fixture(scenario) {
  const issued = new Set(),
    calls = [],
    id = randomUUID(),
    customer = 'cus_example',
    pay = 'pay_example';
  let payment = null,
    escrow = null,
    refunds = [];
  async function api(path, body) {
    if (body !== undefined) calls.push(path);
    if (path.startsWith('/payments?')) return { data: payment ? [{ id: pay }] : [], hasMore: false };
    if (path === '/payments') {
      payment = { id: pay, status: 'PENDING', ...body };
      return payment;
    }
    if (path === '/payments/' + pay) return payment;
    if (path.endsWith('/pixQrCode')) return { payload: 'codigo-ficticio', encodedImage: 'YQ==' };
    if (path.endsWith('/refunds?limit=100')) return { data: refunds, hasMore: false };
    if (path.endsWith('/refund/confirm')) {
      refunds[0].status = 'DONE';
      payment.status = refunds[0].value === 620 ? 'REFUNDED' : 'RECEIVED';
      return payment;
    }
    if (path.endsWith('/confirm')) {
      payment.status = 'RECEIVED';
      escrow = { id: 'esc_a', status: 'ACTIVE', expirationDate: '2027-02-01' };
      return payment;
    }
    if (path.endsWith('/refund')) {
      refunds.push({ value: body.value, status: 'PENDING' });
      return {};
    }
    if (path.endsWith('/escrow')) return escrow;
    if (path === '/escrow/esc_a/finish') {
      escrow.status = 'DONE';
      escrow.finishReason = 'REQUESTED_BY_CUSTOMER';
      return {};
    }
    throw Error('Unexpected endpoint ' + path);
  }
  const ctx = {
    api,
    customer,
    id,
    scenario,
    today: '2026-12-03',
    issued,
    async claim(action) {
      if (issued.has(action)) return false;
      issued.add(action);
      return true;
    },
    async reject(action) {
      issued.delete(action);
    },
  };
  return { ctx, calls, escrow: () => escrow, payment: () => payment };
}
for (const [scenario, refund, released] of [
  ['conclusao', 0, 620],
  ['cancelamento', 620, 0],
  ['diagnostico', 520, 100],
]) {
  test('Asaas sandbox contract: ' + scenario, async () => {
    const { ctx, calls } = fixture(scenario);
    assert.equal((await runPilot(ctx)).stage, 'novo');
    assert.equal((await runPilot(ctx, 'criar')).qr, 'codigo-ficticio');
    assert.equal((await runPilot(ctx, 'criar')).next, 'pagar');
    const held = await runPilot(ctx, 'pagar');
    assert.equal(held.stage, 'retido');
    assert.equal(held.expiry, '2027-02-01');
    if (refund) {
      assert.equal((await runPilot(ctx, 'estornar')).next, 'confirmar_estorno');
      await runPilot(ctx, 'confirmar_estorno');
    }
    if (released) await runPilot(ctx, 'liberar');
    const final = await runPilot(ctx);
    assert.equal(final.stage, 'concluido');
    assert.equal(final.refunded ?? 0, refund);
    assert.equal(final.releasedGross ?? 0, released);
    await runPilot(ctx, 'liberar');
    await runPilot(ctx, 'estornar');
    assert.equal(new Set(calls).size, calls.length);
  });
}
test('expired or unexpectedly released guarantees never lead to a new release', async () => {
  const f = fixture('conclusao');
  await runPilot(f.ctx, 'criar');
  await runPilot(f.ctx, 'pagar');
  f.escrow().expirationDate = f.ctx.today;
  assert.equal((await runPilot(f.ctx, 'liberar')).stage, 'revisao');
  f.escrow().status = 'DONE';
  f.escrow().finishReason = 'EXPIRED';
  assert.equal((await runPilot(f.ctx)).stage, 'revisao');
  assert.ok(!f.calls.some((p) => p.includes('finish')));
});
test('a Pix already paid without confirmed escrow does not enable settlement', async () => {
  const f = fixture('diagnostico');
  await runPilot(f.ctx, 'criar');
  await runPilot(f.ctx, 'pagar');
  const api = f.ctx.api;
  f.ctx.api = (path, ...rest) => {
    if (path.endsWith('/escrow')) throw Object.assign(Error(), { httpStatus: 404 });
    return api(path, ...rest);
  };
  assert.equal((await runPilot(f.ctx, 'estornar')).stage, 'sem_garantia');
  assert.ok(!f.calls.some((p) => p.endsWith('refund')));
});
test('timeout after a refund request cannot duplicate it, and a definitive balance refusal can be retried', async () => {
  const f = fixture('diagnostico');
  await runPilot(f.ctx, 'criar');
  await runPilot(f.ctx, 'pagar');
  const api = f.ctx.api;
  f.ctx.api = (path, ...rest) => {
    if (path.endsWith('/refund')) throw Object.assign(Error('saldo'), { httpStatus: 400 });
    return api(path, ...rest);
  };
  await assert.rejects(runPilot(f.ctx, 'estornar'));
  assert.ok(!f.ctx.issued.has('estornar'));
  f.ctx.api = (path, ...rest) => {
    if (path.endsWith('/refund')) throw Error('timeout');
    return api(path, ...rest);
  };
  await assert.rejects(runPilot(f.ctx, 'estornar'));
  f.ctx.api = api;
  assert.equal((await runPilot(f.ctx, 'estornar')).stage, 'aguardando');
  assert.ok(!f.calls.some((p) => p.endsWith('/refund')));
});
test('only a sandbox credential and fixed API origin can be used', async () => {
  const key = '$aact_hmlg_example';
  assert.equal(sandboxConfigured('$aact_prod_example', 'cus_demo'), false);
  assert.throws(() => asaasClient('', 'cus_demo'));
  let dest, settings;
  const api = asaasClient(key, 'cus_demo', async (u, s) => {
    dest = u;
    settings = s;
    return Response.json({ ok: true });
  });
  assert.deepEqual(await api('/payments/pay_a'), { ok: true });
  assert.equal(dest, 'https://api-sandbox.asaas.com/v3/payments/pay_a');
  assert.equal(settings.redirect, 'error');
  assert.equal(settings.method, 'GET');
  assert.equal(settings.body, undefined);
});
test('sandbox journal is server-only, accepts a single reservation per case and a single command per operation', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    'create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);',
  );
  const dir = new URL('../supabase/migrations/', import.meta.url),
    file = (await readdir(dir)).find((f) => f.endsWith('_piloto_pix_asaas.sql'));
  await db.exec(await readFile(new URL(file, dir), 'utf8'));
  const actor = randomUUID();
  const [row] = (
    await db.query(
      "insert into pix_asaas_testes(admin_id,cenario) values ($1,'conclusao') returning id",
      [actor],
    )
  ).rows;
  await assert.rejects(
    db.query("insert into pix_asaas_testes(admin_id,cenario) values($1,'conclusao')", [actor]),
  );
  await db.query("insert into pix_asaas_operacoes(teste_id,operacao) values($1,'liberar')", [row.id]);
  await assert.rejects(
    db.query("insert into pix_asaas_operacoes(teste_id,operacao) values($1,'liberar')", [row.id]),
  );
  assert.deepEqual(
    (
      await db.query(
        "select has_table_privilege('authenticated','pix_asaas_operacoes','insert') escrita,has_table_privilege('anon','pix_asaas_testes','select') leitura",
      )
    ).rows,
    [{ escrita: false, leitura: false }],
  );
});
