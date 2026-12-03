import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = new URL(
  '../supabase/migrations/20261203011512_service_order_acceptance.sql',
  import.meta.url,
);

// Only the pre-existing objects used by this migration. Each run owns an empty PostgreSQL database.
const fixture = `
  create role anon; create role authenticated; create schema auth; create schema instalei_private;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to authenticated;
  create table public.tecnicos (id uuid primary key,nome text,ativo boolean);
  create table public.clientes (id uuid primary key,nome text,telefone text);
  create table public.ordens_servico (
    id uuid primary key,cliente_id uuid,tecnico_id uuid,status text,data_agendada timestamptz,
    data_conclusao timestamptz,valor_total numeric
  );
  alter table public.ordens_servico enable row level security;
  create policy participants on public.ordens_servico for select to authenticated
    using(auth.uid() in (cliente_id,tecnico_id));
  create policy opens on public.ordens_servico for insert to authenticated with check (cliente_id=auth.uid() and status='aberta');
  grant insert(id,cliente_id,tecnico_id,status) on public.ordens_servico to authenticated;
  grant select,update(status,data_agendada) on public.ordens_servico to authenticated;
  create function public.validate_visit_change() returns trigger language plpgsql as $$begin return new;end$$;
  create trigger os_check_visit before update of status,data_agendada on public.ordens_servico
    for each row execute function public.validate_visit_change();
  create unique index os_one_active_visit_per_minute on public.ordens_servico
    (tecnico_id,data_agendada) where status in ('agendada','em_andamento');
  create table public.orcamentos (
    ordem_servico_id uuid,cliente_id uuid,tecnico_id uuid,status text,data_aprovacao timestamptz
  );
  create table public.transacoes (
    id uuid primary key,servico_id uuid,cliente_id uuid,tecnico_id uuid,valor_total numeric,
    status text,mercadopago_payment_id text,data_pagamento timestamptz
  );
`;

test('service orders require quote approval and a separate customer acceptance', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  await db.exec(await readFile(migration, 'utf8'));
  const assignment = new URL(
    '../supabase/migrations/20261203111133_assign_order_technician.sql',
    import.meta.url,
  );
  await db.exec(await readFile(assignment, 'utf8'));
  const client = randomUUID(),
    tech = randomUUID(),
    other = randomUUID();
  async function order() {
    const id = randomUUID();
    await db.query(
      "insert into ordens_servico(id,cliente_id,tecnico_id,status,valor_total) values ($1,$2,$3,'aberta',250)",
      [id, client, tech],
    );
    return id;
  }
  function as(actor, sql, args = []) {
    return db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
      return tx.query(sql, args);
    });
  }
  const change = (actor, id, ver, status, note = null, date = null) =>
    as(actor, 'select registrar_etapa_os($1,$2,$3,$4,$5)', [id, ver, status, note, date]);
  const quote = (id, status) =>
    db.query("insert into orcamentos values ($1,$2,$3,$4,case when $4='aprovado' then now() end)", [
      id,
      client,
      tech,
      status,
    ]);
  const current = async (id) => (await db.query('select * from ordens_servico where id=$1', [id])).rows[0];

  await t.test('the customer can forward an open order exactly once, keeping its protocol', async () => {
    const id = randomUUID(),
      second = randomUUID(),
      inactive = randomUUID();
    await db.query(
      "insert into tecnicos values ($1,'Técnico A',true),($2,'Técnico B',true),($3,'Inativo',false)",
      [tech, second, inactive],
    );
    const create = (id, technician) =>
      as(client, "insert into ordens_servico(id,cliente_id,tecnico_id,status) values ($1,$2,$3,'aberta')", [
        id,
        client,
        technician,
      ]);
    const assign = (actor, technician) => as(actor, 'select atribuir_tecnico_os($1,$2)', [id, technician]);
    await create(id, null);
    await assert.rejects(assign(other, tech), /indisponível/);
    await assert.rejects(assign(client, inactive), /indisponível/);
    await assert.rejects(assign(client, client), /outro profissional/);
    assert.equal((await current(id)).tecnico_id, null);
    const results = await Promise.allSettled([assign(client, tech), assign(client, second)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const assigned = (await current(id)).tecnico_id;
    await assign(client, assigned);
    const visible = await as(assigned, 'select id from ordens_servico where id=$1', [id]);
    assert.equal(visible.rows[0].id, id);
    const history = await as(client, 'select versao,situacao from etapas_ordem_servico where ordem_id=$1', [
      id,
    ]);
    assert.deepEqual(history.rows, [{ versao: 1, situacao: 'tecnico_atribuido' }]);
    const direct = randomUUID();
    await create(direct, tech);
    const directHistory = await as(
      client,
      'select versao,situacao from etapas_ordem_servico where ordem_id=$1',
      [direct],
    );
    assert.deepEqual(directHistory.rows, [{ versao: 0, situacao: 'tecnico_atribuido' }]);
    await assert.rejects(create(randomUUID(), client), (e) => e.code === '42501');
  });
  await t.test('a missing, pending or rejected quote blocks maintenance and early delivery', async () => {
    for (const status of [null, 'enviado', 'rejeitado']) {
      const id = await order();
      if (status) await quote(id, status);
      await change(tech, id, 0, 'em_diagnostico', 'Inspeção inicial da alimentação de tinta.');
      await assert.rejects(change(tech, id, 1, 'em_andamento'), /orçamento aprovado/);
      await assert.rejects(
        change(tech, id, 1, 'aguardando_aceite', 'Ainda em diagnóstico.'),
        /etapa.*indisponível/,
      );
      assert.equal((await current(id)).status, 'em_diagnostico');
    }
  });
  await t.test('an occupied visit stays reserved during travel and diagnosis', async () => {
    const first = await order(),
      second = await order(),
      date = new Date(Date.now() + 86400000).toISOString();
    await change(tech, first, 0, 'agendada', null, date);
    await change(tech, first, 1, 'em_deslocamento');
    await assert.rejects(change(tech, second, 0, 'agendada', null, date), (e) => e.code === '23505');
    await change(tech, first, 2, 'em_diagnostico');
    await assert.rejects(change(tech, second, 0, 'agendada', null, date), (e) => e.code === '23505');
  });
  await t.test('delivery, dispute, reply and final acceptance stay attached to one order', async () => {
    const id = await order();
    await quote(id, 'aprovado');
    await change(tech, id, 0, 'em_andamento');
    await assert.rejects(change(tech, id, 1, 'concluida'), /Somente o cliente/);
    await assert.rejects(change(tech, id, 1, 'aguardando_aceite'), /10 caracteres/);
    await change(tech, id, 1, 'aguardando_aceite', 'Peça substituída e testes executados.');
    await assert.rejects(change(tech, id, 2, 'concluida'), /Somente o cliente/);
    await assert.rejects(change(other, id, 2, 'concluida'), /indisponível/);
    await assert.rejects(change(client, id, 2, 'contestada', ''), /10 caracteres/);
    await change(client, id, 2, 'contestada', 'Ainda há falhas no teste de impressão.');
    assert.equal((await current(id)).data_conclusao, null);
    await change(tech, id, 3, 'aguardando_aceite', 'Conexão corrigida, novo teste concluído.');
    await assert.rejects(change(client, id, 2, 'concluida'), (e) => e.code === '40001');
    const results = await Promise.allSettled([
      change(client, id, 4, 'concluida'),
      change(client, id, 4, 'contestada', 'Decisão simultânea sobre a entrega.'),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const os = await current(id);
    assert.equal(os.status, 'concluida');
    assert.ok(os.aceite_final_em && os.data_conclusao);
    const history = await as(
      client,
      'select autor_tipo,situacao,relato from etapas_ordem_servico where ordem_id=$1 order by versao',
      [id],
    );
    assert.deepEqual(
      history.rows.map((e) => e.situacao),
      ['em_andamento', 'aguardando_aceite', 'contestada', 'aguardando_aceite', 'concluida'],
    );
    assert.equal(history.rows[2].autor_tipo, 'cliente');
    assert.equal(
      (await as(other, 'select * from etapas_ordem_servico where ordem_id=$1', [id])).rows.length,
      0,
    );
    assert.equal((await db.query('select count(*) as n from transacoes')).rows[0].n, 0);
  });
  await t.test('the ledger requires a retained payment matching an accepted order', async () => {
    const id = await order(),
      payment = randomUUID();
    await quote(id, 'aprovado');
    await change(tech, id, 0, 'em_andamento');
    await change(tech, id, 1, 'aguardando_aceite', 'Limpeza e revisão realizadas.');
    await db.query("insert into transacoes values($1,$2,$3,$4,250,'retido',null,null)", [
      payment,
      id,
      client,
      tech,
    ]);
    const release = () => db.query("update transacoes set status='liberado' where id=$1", [payment]);
    await assert.rejects(release(), /repasse exige/);
    await change(client, id, 2, 'concluida');
    await assert.rejects(release(), /repasse exige/);
    await db.query(
      "update transacoes set mercadopago_payment_id='12345',data_pagamento=now(),valor_total=200 where id=$1",
      [payment],
    );
    await assert.rejects(release(), /repasse exige/);
    await db.query('update transacoes set valor_total=250 where id=$1', [payment]);
    await release();
    assert.equal(
      (await db.query('select status from transacoes where id=$1', [payment])).rows[0].status,
      'liberado',
    );
  });
});
