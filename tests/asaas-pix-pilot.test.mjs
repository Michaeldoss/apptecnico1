import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  sandboxConfigured,
  asaasClient,
  sandboxRelease,
  configurationIssues,
  verifySandbox,
} from '../supabase/functions/asaas-pix-teste/sandbox.mjs';
import { runPilot, daysLeft } from '../supabase/functions/asaas-pix-teste/pilot.mjs';

function fixture(scenario) {
  const issued = new Set(),
    calls = [],
    bodies = new Map(),
    id = randomUUID(),
    customer = 'cus_example',
    pay = 'pay_example';
  let payment = null,
    escrow = null,
    refunds = [];
  async function api(path, body) {
    if (body !== undefined) {
      calls.push(path);
      bodies.set(path, body);
    }
    assert.ok(!path.startsWith('/escrow/'), 'issuer must never finish escrow');
    if (path.startsWith('/payments?')) return { data: payment ? [{ id: pay }] : [], hasMore: false };
    if (path === '/payments') {
      payment = {
        id: pay,
        status: 'PENDING',
        ...body,
        netValue: 618.01,
        split: body.split.map((s) => ({ ...s, id: 'split_1', status: 'PENDING', totalValue: 61.8 })),
      };
      return payment;
    }
    if (path === '/payments/' + pay) return payment;
    if (path.endsWith('/pixQrCode')) return { payload: 'codigo-ficticio', encodedImage: 'YQ==' };
    if (path.endsWith('/refunds?limit=100')) return { data: refunds, hasMore: false };
    if (path.endsWith('/refund/confirm')) {
      refunds[0].status = 'DONE';
      refunds[0].refundedSplits[0].done = true;
      if (refunds[0].value === 620) payment.split[0].status = 'REFUNDED';
      payment.status = refunds[0].value === 620 ? 'REFUNDED' : 'RECEIVED';
      return payment;
    }
    if (path.endsWith('/confirm')) {
      payment.status = 'RECEIVED';
      payment.split[0].status = 'DONE';
      escrow = { id: 'esc_a', status: 'ACTIVE', expirationDate: '2027-01-01' };
      return payment;
    }
    if (path.endsWith('/refund')) {
      refunds.push({
        value: body.value,
        status: 'PENDING',
        refundedSplits: body.splitRefunds.map((r) => ({ ...r, done: false })),
      });
      return {};
    }
    if (path.endsWith('/escrow')) return escrow;
    throw Error('Unexpected endpoint ' + path);
  }
  const ctx = {
    api,
    walletId: 'wallet_instalei',
    async release(id) {
      assert.equal(id, escrow.id);
      calls.push('/escrow/' + id + '/finish');
      escrow.status = 'DONE';
      escrow.finishReason = 'REQUESTED_BY_CUSTOMER';
    },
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
  return { ctx, calls, bodies, refunds, escrow: () => escrow, payment: () => payment };
}
for (const [scenario, refund, released] of [
  ['conclusao', 0, 620],
  ['cancelamento', 620, 0],
  ['diagnostico', 520, 100],
]) {
  test('Asaas sandbox contract: ' + scenario, async () => {
    const { ctx, calls, bodies } = fixture(scenario);
    assert.equal((await runPilot(ctx)).stage, 'novo');
    assert.equal((await runPilot(ctx, 'criar')).qr, 'codigo-ficticio');
    assert.equal((await runPilot(ctx, 'criar')).next, 'pagar');
    const held = await runPilot(ctx, 'pagar');
    assert.equal(held.stage, 'retido');
    assert.deepEqual(bodies.get('/payments').split, [{ walletId: 'wallet_instalei', percentualValue: 10 }]);
    assert.equal(held.fee, 1.99);
    assert.equal(held.commission, 61.8);
    assert.equal(held.daysLeft, 29);
    assert.equal(held.expiry, '2027-01-01');
    if (refund) {
      assert.equal((await runPilot(ctx, 'estornar')).next, 'confirmar_estorno');
      assert.deepEqual(bodies.get('/payments/pay_example/refund').splitRefunds, [
        { id: 'split_1', value: refund === 620 ? 61.8 : 51.83 },
      ]);
      await runPilot(ctx, 'confirmar_estorno');
    }
    if (released) await runPilot(ctx, 'liberar');
    const final = await runPilot(ctx);
    assert.equal(final.stage, 'concluido');
    assert.equal(final.commissionKept, refund === 620 ? 0 : refund === 520 ? 9.97 : 61.8);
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
    await db.query("insert into pix_asaas_testes(admin_id,cenario) values ($1,'conclusao') returning id", [
      actor,
    ])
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

const config = {
  key: '$aact_hmlg_issuer',
  mainKey: '$aact_hmlg_main',
  customer: 'cus_mock',
  account: 'acct_mock',
};

test('issuer and parent are isolated, refusing invalid or duplicate keys before any transfer', async () => {
  const calls = [];
  const send = async (url, opts) => {
    calls.push([url, opts.headers.access_token, opts.method, opts.body]);
    return new Response(null, { status: 204 });
  };
  for (const key of [undefined, '', config.key, '$aact_prod_invalid']) {
    assert.equal(sandboxRelease(config.key, key, send), null);
    assert.ok(configurationIssues({ ...config, mainKey: key }).length);
  }
  const release = sandboxRelease(config.key, config.mainKey, send);
  await assert.rejects(release('../accounts'));
  const api = asaasClient(config.key, config.customer, send);
  await assert.rejects(api('/escrow/esc_a/finish', {}));
  await api('/payments/pay_1');
  await release('esc_a');
  assert.deepEqual(calls, [
    ['https://api-sandbox.asaas.com/v3/payments/pay_1', config.key, 'GET', undefined],
    ['https://api-sandbox.asaas.com/v3/escrow/esc_a/finish', config.mainKey, 'POST', '{}'],
  ]);
});

test('preflight only reads sandbox, checks ownership, payer and time limits, never enables escrow', async () => {
  const owner = { id: config.account, walletId: 'tech' };
  const escrow = { enabled: true, daysToExpire: 45 };
  const payer = { id: config.customer, deleted: false };
  const send = async (url, opts) => {
    const key = opts.headers.access_token;
    assert.equal(opts.method, 'GET');
    assert.equal(opts.body, undefined);
    assert.equal(opts.redirect, 'error');
    const path = url.replace('https://api-sandbox.asaas.com/v3', '');
    if (path === '/wallets/')
      return Response.json({ data: [{ id: key === config.key ? 'tech' : 'platform' }] });
    if (path === '/customers/cus_mock') {
      assert.equal(key, config.key);
      return Response.json(payer);
    }
    assert.equal(key, config.mainKey);
    if (path === '/accounts/acct_mock') return Response.json(owner);
    if (path === '/accounts/acct_mock/escrow') return Response.json(escrow);
    assert.fail('unrecognized verification endpoint');
  };
  const check = () => verifySandbox(config, true, send);
  assert.deepEqual(await check(), { walletId: 'platform', days: 45 });
  for (const days of [0, 46, 1.5]) {
    escrow.daysToExpire = days;
    await assert.rejects(check(), /garantia/);
  }
  escrow.daysToExpire = 30;
  escrow.enabled = false;
  await assert.rejects(check(), /garantia/);
  assert.deepEqual(await verifySandbox(config, false, send), { walletId: 'platform' });
  escrow.enabled = true;
  payer.deleted = true;
  await assert.rejects(check(), /cliente/);
  payer.deleted = false;
  owner.walletId = 'wrong';
  await assert.rejects(check(), /vínculo/);
  await assert.rejects(verifySandbox({ ...config, key: '$aact_prod_invalid' }, true, send), /incompleta/);
});

async function paid(scenario = 'diagnostico') {
  const f = fixture(scenario);
  await runPilot(f.ctx, 'criar');
  await runPilot(f.ctx, 'pagar');
  return f;
}

test('altered destination, fee, value, count or status prevents refund and release', async () => {
  for (const change of [
    (p) => (p.split[0].walletId = 'unknown'),
    (p) => p.split.push({ ...p.split[0] }),
    (p) => (p.split[0].percentualValue = 15),
    (p) => (p.split[0].totalValue = 62),
    (p) => (p.split[0].fixedValue = 1),
    (p) => (p.split[0].status = 'CANCELLED'),
    (p) => (p.split[0].status = 'PENDING'),
    (p) => (p.chargeback = { status: 'REQUESTED' }),
    (p) => (p.value = 620.004),
    (p) => (p.netValue = null),
    (p) => (p.split[0].id = undefined),
    (p) => (p.status = 'PARTIALLY_REFUNDED'),
    (p) => (p.refunds = [{}]),
  ]) {
    const f = await paid();
    change(f.payment());
    assert.equal((await runPilot(f.ctx, 'estornar')).next, undefined);
    assert.equal(f.calls.length, 2);
  }
});

test('unconfirmed split reversal and inconsistent refund history block the remaining diagnostic release', async () => {
  for (const change of [
    (part) => (part.done = false),
    (part) => (part.id = 'unexpected'),
    (part) => (part.value = 51.82),
  ]) {
    const f = await paid();
    await runPilot(f.ctx, 'estornar');
    await runPilot(f.ctx, 'confirmar_estorno');
    change(f.refunds[0].refundedSplits[0]);
    const result = await runPilot(f.ctx, 'liberar');
    assert.equal(result.next, undefined);
    assert.notEqual(result.stage, 'concluido');
    assert.ok(!f.calls.some((p) => p.endsWith('/finish')));
  }
});

test('a release timeout cannot be retried or reported as a completed transfer', async () => {
  const f = await paid('conclusao');
  let count = 0;
  f.ctx.release = async () => {
    count++;
    throw Error('timeout');
  };
  await assert.rejects(runPilot(f.ctx, 'liberar'), /timeout/);
  assert.equal((await runPilot(f.ctx, 'liberar')).stage, 'aguardando');
  assert.equal(count, 1);
  f.escrow().status = 'DONE';
  f.escrow().finishReason = 'EXPIRED';
  assert.equal((await runPilot(f.ctx)).stage, 'revisao');
});

test('calendar dates are interpreted in whole days across month and year boundaries', async () => {
  assert.equal(daysLeft('2027-01-01', '2026-12-31'), 1);
  assert.equal(daysLeft('2027-01-01', '2026-12-29'), 3);
  assert.equal(daysLeft('2027-01-01', '2026-12-25'), 7);
  assert.equal(daysLeft('2027-02-30', '2027-02-27'), null);
  for (const expiry of ['2027-02-01', '2026-12-32', '2026-12-03', 'invalid']) {
    const f = await paid('conclusao');
    f.escrow().expirationDate = expiry;
    assert.equal((await runPilot(f.ctx, 'liberar')).stage, 'revisao');
    assert.equal(f.calls.length, 2);
  }
});

test('simultaneous release clicks can finish the guarantee only once', async () => {
  const f = await paid('conclusao');
  await Promise.all([runPilot(f.ctx, 'liberar'), runPilot(f.ctx, 'liberar')]);
  assert.equal(f.calls.filter((p) => p.endsWith('/finish')).length, 1);
});

test('a confirmed Pix is not yet settled and cannot initiate a release', async () => {
  const f = await paid('conclusao');
  f.payment().status = 'CONFIRMED';
  assert.equal((await runPilot(f.ctx, 'liberar')).stage, 'aguardando');
  assert.equal(f.calls.length, 2);
});

test('the pilot refuses to confirm an unexpected pending reversal or a missing refund record', async () => {
  const f = await paid();
  await runPilot(f.ctx, 'estornar');
  f.refunds[0].refundedSplits[0].value = 51.84;
  assert.equal((await runPilot(f.ctx, 'confirmar_estorno')).stage, 'revisao');
  f.refunds[0] = null;
  assert.equal((await runPilot(f.ctx, 'liberar')).stage, 'revisao');
  assert.equal(f.calls.length, 3);
});
