import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('marketplace groups listings and purchase requests by seller and keeps the conversation between participants', async (t) => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const sql = await readFile(
    new URL(
      (await readdir(dir)).find((f) => f.endsWith('_marketplace_vitrine_pedidos.sql')),
      dir,
    ),
    'utf8',
  );
  const db = new PGlite();
  const [shopA, shopB, buyer, other, a, b, paused, link, profile] = Array.from({ length: 9 }, () =>
    randomUUID(),
  );
  const read = async (q, args = []) => (await db.query(q, args)).rows;
  async function sign(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
    await db.exec('set role ' + (id ? 'authenticated' : 'anon'));
  }
  const send = (id, lines) => read('select public.marketplace_request($1,$2)', [id, JSON.stringify(lines)]);
  const change = (id, status) => read('select public.marketplace_request_update($1,$2)', [id, status]);
  const lines = [
    { id: a, quantity: 3, price: 35.5, referral: link },
    { id: b, quantity: 1, price: 22, referral: link },
  ];
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;create schema cron;create function cron.schedule(text,text,text) returns integer language sql as $$select 1$$;create schema auth;create schema instalei_commerce;create schema instalei_partners;
    create table auth.users(id uuid primary key);create table public.usuarios(id uuid,nome text,papel text);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.instalei_account_role() returns text language sql stable as $$select papel from public.usuarios where id=auth.uid()$$;
    create table public.lojas(id uuid primary key,nome_empresa text,ativo boolean,cidade text,estado text);
    create view public.lojas_public as select * from public.lojas where ativo;
    create table public.produtos(id uuid primary key,loja_id uuid,nome text,preco numeric,estoque integer,categoria text,marca text,modelo text,created_at timestamptz default now(),imagens_url jsonb,ativo boolean);
    create table instalei_partners.product_partners(link_id uuid,affiliate_id uuid,shop_id uuid,product_id uuid);
    create table public.affiliate_profiles(id uuid,user_id uuid,is_active boolean);
    create table instalei_partners.partner_offers(shop_id uuid,product_id uuid);
    grant usage on schema auth to anon,authenticated; grant select on public.produtos,public.lojas_public to anon,authenticated;`);
    for (const [id, role] of [
      [shopA, 'loja'],
      [shopB, 'loja'],
      [buyer, 'cliente'],
      [other, 'tecnico'],
    ]) {
      await db.query('insert into auth.users values($1)', [id]);
      await db.query('insert into usuarios values($1,$2,$3)', [id, role + ' QA', role]);
    }
    for (const [id, name] of [
      [shopA, 'Loja A'],
      [shopB, 'Loja B'],
    ])
      await db.query("insert into lojas values($1,$2,true,'Joinville','SC')", [id, name]);
    for (const [id, shop, name, price, active] of [
      [a, shopA, 'Cabeça', 35.5, true],
      [b, shopB, 'Damper', 22, true],
      [paused, shopA, 'Pausado', 1, false],
    ])
      await db.query(
        "insert into produtos(id,loja_id,nome,preco,estoque,categoria,ativo) values($1,$2,$3,$4,20,'pecas-dtf',$5)",
        [id, shop, name, price, active],
      );
    await db.query('insert into affiliate_profiles values($1,$2,true)', [profile, other]);
    await db.query('insert into instalei_partners.product_partners values($1,$2,$3,$4)', [
      link,
      profile,
      shopA,
      a,
    ]);
    await db.query('insert into instalei_partners.partner_offers values($1,$2)', [shopA, a]);
    await db.exec(sql);
    const discovery = (await readdir(dir)).find((f) =>
      f.endsWith('_marketplace_ofertas_compatibilidade.sql'),
    );
    await db.exec(await readFile(new URL(discovery, dir), 'utf8'));
    const catalog = (await readdir(dir)).find(f => f.endsWith('_marketplace_categorias_pecas.sql'));
    await db.exec(await readFile(new URL(catalog, dir), 'utf8'));
    const checkout = (await readdir(dir)).find((f) => f.endsWith('_marketplace_checkout_asaas.sql'));
    await db.exec(await readFile(new URL(checkout, dir), 'utf8'));
    const delivery = (await readdir(dir)).find((f) => f.endsWith('_marketplace_recebimento_pecas.sql'));
    await db.exec(await readFile(new URL(delivery, dir), 'utf8'));
    const financial = (await readdir(dir)).find((f) => f.endsWith('_marketplace_estoque_financeiro.sql'));
    await db.exec(await readFile(new URL(financial, dir), 'utf8'));
    let reqA, reqB;
    await t.test('visitors browse only active listings and search without accents', async () => {
      await sign(null);
      assert.equal((await read('select * from marketplace_offers')).length, 2);
      assert.equal(
        (await read("select nome from marketplace_offers where busca like '%cabeca%'"))[0].nome,
        'Cabeça',
      );
    });
    await t.test('category spans stores, separates codes and compatibility, and offers only published subtypes', async () => {
      await db.exec('reset role; begin');
      try {
        await db.query("update produtos set categoria='sensores', tipo_peca='Fim de curso', codigo_peca='LC-042', retirada_local=true, prazo_postagem_dias=3 where id=$1", [a]);
        await db.query("update produtos set categoria='sensores', tipo_peca='Óptico',modelo='LC-HR',modelos_compativeis=array['Polar 1801'],prazo_postagem_dias=0 where id=$1", [b]);
        await db.query("update produtos set categoria='sensores',tipo_peca='Pausado' where id=$1",[paused]);
        await db.exec('set role anon');
        assert.deepEqual((await read("select id from marketplace_offers where categoria='sensores' and busca like '%sensor%' and busca like '%lc%' order by preco")).map(x=>x.id), [b,a]);
        assert.deepEqual((await read("select id from marketplace_offers where categoria='sensores' order by prazo_postagem_dias nulls last")).map(x=>x.id),[b,a]);
        assert.deepEqual(await read("select id from marketplace_offers where retirada_local and busca like '%lc042%' and busca like '%final de curso%'"),[{id:a}]);
        assert.deepEqual(await read("select id from marketplace_offers where tipo_busca='optico' and busca like '%lchr%' and modelos_busca @> array['polar1801']"),[{id:b}]);
        assert.deepEqual((await read("select tipo_busca from marketplace_offer_types where categoria='sensores' order by tipo_busca")).map(x=>x.tipo_busca),['fim de curso','optico']);
      } finally { await db.exec('rollback'); }
    });
    await t.test(
      'multi-shop review stores server-checked prices, quantities and eligible referral once',
      async () => {
        await sign(buyer);
        const key = randomUUID();
        await send(key, lines);
        await send(key, lines);
        const requests = await read('select * from marketplace_requests');
        assert.equal(requests.length, 2);
        reqA = requests.find((r) => r.shop_id === shopA);
        reqB = requests.find((r) => r.shop_id === shopB);
        assert.equal(Number(reqA.subtotal), 106.5);
        assert.equal(Number(reqB.subtotal), 22);
        assert.equal(reqA.items[0].referral, link);
        assert.equal(reqB.items[0].referral, null);
        assert.equal(reqA.status, 'requested');
        await assert.rejects(send(key, lines.slice(1)), /Revise a solicitação/);
        await assert.rejects(send(randomUUID(), [lines[0], { ...lines[1], price: 21 }]), /preço mudou/);
        await assert.rejects(send(randomUUID(), [{ ...lines[1], quantity: 21 }]), /estoque mudou/);
        await assert.rejects(send(randomUUID(), [{ ...lines[0], id: paused }]), /saiu de venda/);
        assert.equal((await read('select * from marketplace_requests')).length, 2);
        assert.equal(
          (await read('select estoque from marketplace_offers where id=$1', [a]))[0].estoque,
          20,
        );
      },
    );
    await t.test(
      'seller confirms availability and buyer may cancel without touching funds or fulfillment',
      async () => {
        await sign(shopA);
        assert.equal((await read('select id from marketplace_requests')).length, 1);
        await change(reqA.id, 'available');
        await sign(shopB);
        await change(reqB.id, 'unavailable');
        await sign(other);
        assert.equal((await read('select id from marketplace_requests')).length, 0);
        await sign(buyer);
        await change(reqA.id, 'cancelled');
        assert.deepEqual(
          (await read('select status from marketplace_requests order by status')).map((r) => r.status),
          ['cancelled', 'unavailable'],
        );
      },
    );
    await t.test('buyer and seller exchange private questions on a listing', async () => {
      const id = randomUUID();
      await sign(other);
      for (let i = 0; i < 2; i++)
        await read('select marketplace_ask($1,$2,$3)', [id, a, 'Serve na minha máquina?']);
      await sign(shopB);
      assert.equal((await read('select * from marketplace_questions')).length, 0);
      await sign(shopA);
      assert.equal((await read('select * from marketplace_questions')).length, 1);
      await read('select marketplace_answer($1,$2)', [id, 'Compatível com este modelo.']);
      await sign(other);
      assert.equal(
        (await read('select answer from marketplace_questions'))[0].answer,
        'Compatível com este modelo.',
      );
    });
    await t.test(
      'confirmation rechecks price, ownership, expiry, cancellation and duplicate attempts',
      async () => {
        await db.exec('reset role');
        const id = randomUUID();
        const choices = {
          [shopA]: { subtotal: 106.5, service: 'Transportadora', freight: 11.25, days: 2, method: 'PIX' },
          [shopB]: {
            subtotal: 22,
            service: 'A combinar',
            freight: null,
            days: null,
            method: 'NONE',
            preferred: 'CREDIT_CARD',
          },
        };
        const save = (q, exp = false) =>
          db.query(
            "insert into market_checkout_quotes(id,buyer_id,lines,address,shops,created_at) values($1,$2,$3,'{}',$4,now()-($5::int*interval '1 minute'))",
            [q, buyer, JSON.stringify(lines), JSON.stringify(choices), exp ? 15 : 0],
          );
        await save(id);
        const expired = randomUUID();
        await save(expired, true);
        await sign(other);
        await assert.rejects(read('select market_checkout_confirm($1)', [id]), /indisponível/);
        await sign(buyer);
        await assert.rejects(read('select market_checkout_confirm($1)', [expired]), /expirada/);
        await read('select market_checkout_confirm($1)', [id]);
        await read('select market_checkout_confirm($1)', [id]);
        const mine = await read(
          'select request_id,shop_id,total,preferred_method from market_checkout_details',
        );
        assert.equal(mine.length, 2);
        const order = mine.find((o) => o.shop_id === shopA);
        assert.equal(Number(order.total), 117.75);
        assert.equal(mine.find((o) => o.shop_id === shopB).total, null);
        assert.equal(mine.find((o) => o.shop_id === shopB).preferred_method, 'CREDIT_CARD');
        await sign(shopB);
        assert.equal((await read('select request_id from market_checkout_details')).length, 1);
        await sign(other);
        assert.equal((await read('select request_id from market_checkout_details')).length, 0);
        await db.exec('reset role');
        assert.equal(
          (await read('select market_checkout_claim($1,$2) as ok', [order.request_id, buyer]))[0].ok,
          true,
        );
        assert.equal(
          (await read('select market_checkout_claim($1,$2) as ok', [order.request_id, buyer]))[0].ok,
          false,
        );
        await sign(buyer);
        await assert.rejects(change(order.request_id, 'cancelled'), /pagamento/);
        const record = async (person, result, ids = []) =>
          (
            await read('select market_checkout_delivery($1,$2,$3,$4) as ok', [
              order.request_id,
              person,
              result,
              ids,
            ])
          )[0].ok;
        await assert.rejects(record(buyer, 'complete', ['esc_1']), /permission denied/);
        await db.exec('reset role');
        assert.equal(await record(buyer, 'complete', ['esc_1']), false);
        await db.query("update market_checkout_details set state='held' where request_id=$1", [
          order.request_id,
        ]);
        assert.equal(await record(shopA, 'complete', ['esc_1']), false);
        assert.equal(await record(other, 'missing'), false);
        assert.equal(await record(buyer, 'complete'), false);
        assert.equal(await record(buyer, 'complete', ['esc_1', 'esc_1']), false);
        await db.exec('begin');
        assert.equal(await record(buyer, 'partial'), true);
        assert.equal(await record(buyer, 'complete', ['esc_1']), false);
        await db.exec('rollback');
        assert.equal(await record(buyer, 'complete', ['esc_1']), true);
        assert.equal(await record(buyer, 'complete', ['esc_1']), false);
        await sign(buyer);
        assert.equal(
          (
            await read('select delivery_state from market_checkout_details where request_id=$1', [
              order.request_id,
            ])
          )[0].delivery_state,
          'complete',
        );
        await assert.rejects(
          read('select release_escrows from market_checkout_details'),
          /permission denied/,
        );
      },
    );
    await t.test('one unit accepts one charge, reopens after expiry and stays isolated from retail stock', async () => {
      await db.exec('reset role');
      const piece = randomUUID();
      await db.query("insert into produtos(id,loja_id,nome,preco,estoque,ativo) values($1,$2,'Último sensor',80,1,true)", [piece, shopA]);
      const requests = [];
      for (const customer of [buyer, other]) {
        const quote = randomUUID();
        await db.query("insert into market_checkout_quotes(id,buyer_id,lines,address,shops) values($1,$2,$3,'{}',$4)", [
          quote, customer, JSON.stringify([{ id: piece, price: 80, quantity: 1 }]),
          JSON.stringify({ [shopA]: { subtotal: 80, service: 'Retirada', freight: 0, method: 'PIX' } }),
        ]);
        await sign(customer);
        await read('select market_checkout_confirm($1)', [quote]);
        requests.push((await read('select id from marketplace_requests where batch_id=$1', [quote]))[0].id);
        await db.exec('reset role');
      }
      const start = (i) => read('select market_checkout_claim($1,$2) as claimed', [requests[i], [buyer, other][i]]);
      assert.equal((await start(0))[0].claimed, true);
      await assert.rejects(start(1), { code: 'PST01' });
      assert.equal((await read('select state from market_checkout_details where request_id=$1', [requests[1]]))[0].state, 'ready');
      assert.equal((await read('select estoque from produtos where id=$1', [piece]))[0].estoque, 1);
      await db.query("update market_checkout_details set state='expired' where request_id=$1", [requests[0]]);
      await db.query("update market_checkout_details set state='expired' where request_id=$1", [requests[0]]);
      assert.equal((await start(1))[0].claimed, true);
      // The provider can report a late payment after the last unit was reassigned.
      await db.query("update market_checkout_details set state='review' where request_id=$1", [requests[0]]);
      assert.equal((await read("update market_checkout_details set state='held' where request_id=$1 returning state", [requests[0]]))[0].state, 'review');
      await db.query("update market_checkout_details set state='refunded' where request_id=$1", [requests[0]]);
      assert.equal(Number((await read('select quantity from instalei_commerce.market_sandbox_stock where product_id=$1', [piece]))[0].quantity), 1);
      await sign(shopA);
      assert.equal((await read('select request_id from market_store_financial where request_id=any($1::uuid[])', [requests])).length, 2);
      for (const person of [buyer, other, shopB]) {
        await sign(person);
        assert.equal((await read('select request_id from market_store_financial where request_id=any($1::uuid[])', [requests])).length, 0);
      }
      await sign(null);
      await assert.rejects(read('select * from market_store_financial'), /permission denied/);
    });
    await t.test(
      'storefront matches declared machines and only displays observed in-stock price drops',
      async () => {
        await db.exec('reset role');
        const previous = async () =>
          (await read('select preco_anterior from marketplace_offers where id=$1', [a]))[0]
            ?.preco_anterior ?? null;
        assert.equal(await previous(), null);
        await db.query(
          "update produtos set modelos_compativeis=array['Pólar-1801'],preco_anterior_publicado=199 where id=$1",
          [a],
        );
        assert.equal(await previous(), null);
        assert.equal(
          (await read("select id from marketplace_offers where modelos_busca @> array['polar1801']"))[0].id,
          a,
        );
        await db.query('update produtos set preco=30 where id=$1', [a]);
        assert.equal(Number(await previous()), 35.5);
        await db.query('update produtos set estoque=1 where id=$1', [a]);
        assert.equal(Number(await previous()), 35.5);
        await db.query('update produtos set estoque=0 where id=$1', [a]);
        assert.equal(await previous(), null);
        await db.query('update produtos set estoque=3,preco=25 where id=$1', [a]);
        assert.equal(await previous(), null);
        await db.query('update produtos set preco=20 where id=$1', [a]);
        assert.equal(Number(await previous()), 25);
        await db.query('update produtos set preco=22 where id=$1', [a]);
        assert.equal(await previous(), null);
        await db.query('update produtos set nome=$1,preco=19 where id=$2', ['Novo produto', a]);
        assert.equal(await previous(), null);
        await assert.rejects(
          db.query("update produtos set modelos_compativeis=array[''] where id=$1", [a]),
          /modelos/,
        );
      },
    );
  } finally {
    await db.close();
  }
});
