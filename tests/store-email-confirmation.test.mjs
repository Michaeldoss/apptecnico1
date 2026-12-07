import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const sql = name => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');

test('a confirmed store gets its own profile when the old customer registry has no login', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table public.usuarios(id uuid primary key,email text unique not null,nome text,tipo_usuario text);
    create table public.lojas(id uuid primary key,email text unique not null,nome_empresa text,nome_contato text,telefone text,
      cnpj text,cep text,endereco text,numero text,complemento text,bairro text,cidade text,estado text,descricao text);
    create table public.clientes(id uuid primary key,email text unique);
    create table public.tecnicos(id uuid primary key,email text unique);
  `);
  const original = await sql('20261201131730_provision_instalei_accounts.sql');
  await db.exec(original.slice(0, original.indexOf('-- OAuth')));
  const signup = async (email, linked = false) => {
    const old = randomUUID(), fresh = randomUUID();
    await db.query("insert into usuarios values ($1,$2,'Cliente antigo','cliente')",[old,email]);
    for (const role of ['clientes','tecnicos']) await db.query('insert into '+role+' values ($1,$2)',[old,email]);
    if (linked) await db.query("insert into auth.users values ($1,'outro@example.invalid',now(),'{}')",[old]);
    await db.query(`insert into auth.users values ($1,$2,null,'{"user_type":"company","nome_empresa":"Loja de teste"}')`,[fresh,email]);
    return {old,fresh};
  };
  const confirm = id => db.query('update auth.users set email_confirmed_at=now() where id=$1',[id]);
  const email='loja@example.invalid';
  const account=await signup(email);
  await assert.rejects(confirm(account.fresh),/unique constraint/);
  await db.exec(await sql('20261207160500_confirmar_loja_com_cadastro_legado.sql'));
  assert.equal((await db.query('select email_confirmed_at from auth.users where id=$1',[account.fresh])).rows[0].email_confirmed_at,null);
  await confirm(account.fresh);
  assert.deepEqual((await db.query('select id,email from lojas')).rows,[{id:account.fresh,email}]);
  for (const role of ['clientes','tecnicos']) assert.deepEqual((await db.query('select id,email from '+role)).rows,[{id:account.old,email}]);
  assert.deepEqual((await db.query('select usuario_id,email_original from instalei_private.emails_cadastrais_legados')).rows,[{usuario_id:account.old,email_original:email}]);
  const linked = await signup('segunda@example.invalid',true);
  await assert.rejects(confirm(linked.fresh),/unique constraint/);
  assert.equal((await db.query('select count(*)::int as n from lojas')).rows[0].n,1);
});
