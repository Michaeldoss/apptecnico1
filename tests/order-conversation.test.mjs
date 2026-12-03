import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('private conversations belong to one order and its assigned participants', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create schema instalei_private;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table clientes(id uuid primary key, nome text, telefone text);
    create table ordens_servico(id uuid primary key, cliente_id uuid, tecnico_id uuid,
      titulo text, status text, created_at timestamptz not null default now());
    alter table ordens_servico enable row level security;
    create policy participants on ordens_servico for select to authenticated
      using (auth.uid() in (cliente_id, tecnico_id));
    grant select on ordens_servico to authenticated;
    create table whatsapp_config(id uuid); grant insert,update on whatsapp_config to authenticated;
  `);
  await db.exec(
    await readFile(
      new URL('../supabase/migrations/20261203134431_conversa_interna_dos_chamados.sql', import.meta.url),
      'utf8',
    ),
  );
  const customer = randomUUID(),
    tech = randomUUID(),
    other = randomUUID(),
    newTech = randomUUID();
  const order = randomUUID(),
    waiting = randomUUID(),
    another = randomUUID();
  await db.query("insert into clientes values ($1,'Cliente','privado')", [customer]);
  await db.query(
    `insert into ordens_servico(id,cliente_id,tecnico_id,titulo,status)
      values ($1,$2,$3,'Troca de cabeça','aberta'),($4,$2,null,'Sem técnico','aberta'),($5,$6,$3,'Outra OS','aberta')`,
    [order, customer, tech, waiting, another, other],
  );
  function as(actor, sql, args = []) {
    return db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
      return (await tx.query(sql, args)).rows;
    });
  }
  const send = (actor, orderId, techId, id, message, photo = null) =>
    as(actor, 'insert into mensagens_os(id,ordem_id,tecnico_id,texto,foto) values($1,$2,$3,$4,$5)', [
      id,
      orderId,
      techId,
      message,
      photo,
    ]);
  const a = randomUUID(),
    b = randomUUID();
  const photo = Buffer.from('524946460c0000005745425056503820', 'hex');
  await send(customer, order, tech, a, 'Pode verificar o teste?');
  await send(tech, order, tech, b, 'Foto do teste', photo);
  const list = 'select id, autor_id, tem_foto from mensagens_os where ordem_id=$1 order by criada_em,id';
  for (const actor of [customer, tech]) {
    assert.deepEqual(await as(actor, list, [order]), [
      { id: a, autor_id: customer, tem_foto: false },
      { id: b, autor_id: tech, tem_foto: true },
    ]);
    assert.equal(
      (await as(actor, "select encode(foto,'hex') as bytes from mensagens_os where id=$1", [b]))[0].bytes,
      photo.toString('hex'),
    );
    assert.equal(
      (await as(actor, 'select ultima_mensagem from conversas_os where id=$1', [order]))[0].ultima_mensagem,
      'Foto do teste',
    );
  }
  assert.deepEqual(await as(other, list, [order]), []);
  assert.deepEqual(await as(other, 'select foto from mensagens_os where id=$1', [b]), []);
  assert.deepEqual(await as(other, 'select id from conversas_os where id=$1', [order]), []);
  assert.deepEqual(await as(customer, 'select id from conversas_os where id=$1', [waiting]), []);
  await assert.rejects(send(other, order, tech, randomUUID(), 'Outra conta'));
  await assert.rejects(send(customer, waiting, tech, randomUUID(), 'Sem técnico'));
  await assert.rejects(send(tech, order, newTech, randomUUID(), 'Outro técnico'));
  await assert.rejects(send(customer, order, tech, a, 'Repetida'), (e) => e.code === '23505');
  await assert.rejects(send(customer, order, tech, randomUUID(), '  '));
  await assert.rejects(send(customer, order, tech, randomUUID(), 'Foto inválida', Buffer.from('texto')));
  await assert.rejects(as(customer, 'update mensagens_os set texto=$1 where id=$2', ['Editar', a]));
  await assert.rejects(as(tech, 'delete from mensagens_os where id=$1', [a]));
  await assert.rejects(
    as(customer, 'insert into mensagens_os(id,ordem_id,tecnico_id,autor_id,texto) values($1,$2,$3,$4,$5)', [
      randomUUID(),
      order,
      tech,
      tech,
      'Outra autoria',
    ]),
  );
  await assert.rejects(as(tech, 'insert into whatsapp_config(id) values($1)', [randomUUID()]));
  assert.equal(
    (await db.query("select has_table_privilege('anon','public.mensagens_os','select') as allowed")).rows[0]
      .allowed,
    false,
  );
  assert.equal(
    (await db.query("select has_table_privilege('anon','public.conversas_os','select') as allowed")).rows[0]
      .allowed,
    false,
  );
  await db.query('update ordens_servico set tecnico_id=$2 where id=$1', [order, newTech]);
  assert.deepEqual(await as(tech, list, [order]), []);
  assert.deepEqual(await as(newTech, list, [order]), []);
});
