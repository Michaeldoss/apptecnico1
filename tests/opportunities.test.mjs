import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(
  new URL('../supabase/migrations/20261203180621_oportunidades_profissionais.sql', import.meta.url),
  'utf8',
);
test('companies publish jobs and participants follow applications and private messages', async () => {
  const db = new PGlite();
  const ids = Array.from({ length: 5 }, (_, i) => '10000000-0000-4000-8000-00000000000' + i);
  const [shop, professional, another, business, individual] = ids;
  async function sign(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? '']);
    await db.exec('set role ' + (id ? 'authenticated' : 'anon'));
  }
  const list = async (sql, params = []) => (await db.query(sql, params)).rows;
  async function publish() {
    const rows = await list(
      "insert into vagas(titulo,vinculo,modalidade,cidade,uf,descricao) values('Operador de impressão','clt','presencial','Joinville','SC','Operar máquinas de impressão digital.') returning id,empresa",
    );
    return rows[0];
  }
  const apply = (id) =>
    list(
      "insert into vaga_candidaturas(vaga_id,nome,apresentacao) values($1,'Profissional','Experiência em operação e impressão.') returning id",
      [id],
    );
  const message = (id, text) =>
    list('insert into vaga_mensagens(candidatura_id,texto) values($1,$2) returning texto', [id, text]);
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;create schema instalei_private;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.lojas(id uuid,nome_empresa text);
      create table public.clientes(id uuid,empresa text);
      create table public.papeis(id uuid,papel text);
      create function public.instalei_account_role() returns text language sql stable as $$select papel from public.papeis where id=auth.uid()$$;
      grant usage on schema auth to anon,authenticated;
      grant select on public.lojas,public.clientes,public.papeis to authenticated;`);
    for (const [i, id] of ids.entries()) {
      await db.query('insert into auth.users values ($1)', [id]);
      await db.query('insert into papeis values ($1,$2)', [
        id,
        ['loja', 'tecnico', 'tecnico', 'cliente', 'cliente'][i],
      ]);
    }
    await db.query('insert into lojas values ($1,$2)', [shop, 'Loja teste']);
    await db.query('insert into clientes values ($1,$2)', [business, 'Gráfica teste']);
    await db.exec(migration);
    await db.exec(`create schema storage;
      create table storage.buckets(id text, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(bucket_id text, name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant insert,select on storage.objects to authenticated;`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261208010000_curriculos_privados.sql', import.meta.url), 'utf8'));
    await sign(shop);
    const job = await publish();
    assert.equal(job.empresa, 'Loja teste');
    await assert.rejects(apply(job.id));
    await sign(business);
    assert.equal((await publish()).empresa, 'Gráfica teste');
    await sign(individual);
    await assert.rejects(publish());
    await sign(null);
    assert.equal((await list('select id,titulo from vagas where aberta')).length, 2);
    await assert.rejects(list('select * from vaga_candidaturas'));
    await assert.rejects(list('select * from vaga_mensagens'));
    await sign(professional);
    const [{ id: a }] = await apply(job.id);
    const resume = a + '/curriculo.pdf';
    const attach = (path) => list("insert into storage.objects values ('curriculos-vagas',$1)", [path]);
    await attach(resume);
    await assert.rejects(attach(a + '/outro.pdf'));
    await sign(another);
    await assert.rejects(attach(resume));
    assert.equal((await list('select name from storage.objects')).length, 0);
    await sign(shop);
    assert.deepEqual(await list('select name from storage.objects'), [{ name: resume }]);
    await sign(professional);
    await assert.rejects(apply(job.id));
    await sign(shop);
    await list("update vaga_candidaturas set situacao='entrevista' where id=$1", [a]);
    assert.equal(
      (await message(a, 'Podemos conversar sobre a vaga?'))[0].texto,
      'Podemos conversar sobre a vaga?',
    );
    await sign(professional);
    assert.equal((await list('select situacao from vaga_candidaturas'))[0].situacao, 'entrevista');
    assert.equal((await list('select texto from vaga_mensagens')).length, 1);
    await message(a, 'Estou disponível para conversar.');
    await assert.rejects(list("update vaga_candidaturas set situacao='selecionada' where id=$1", [a]));
    await sign(business);
    assert.equal((await list('select id from vaga_candidaturas')).length, 0);
    assert.equal((await list('select texto from vaga_mensagens')).length, 0);
    assert.equal(
      (await list('update vagas set aberta=false where id=$1 returning id', [job.id])).length,
      0,
    );
    await sign(shop);
    await list('update vagas set aberta=false where id=$1', [job.id]);
    assert.equal((await list('select texto from vaga_mensagens')).length, 2);
    await sign(another);
    await assert.rejects(apply(job.id));
    assert.equal((await list('select id from vagas where id=$1', [job.id])).length, 0);
    await sign(null);
    assert.equal((await list('select id from vagas where id=$1', [job.id])).length, 0);
    await sign(professional);
    assert.equal((await list('select titulo from vagas where id=$1', [job.id])).length, 1);
    await list("update vaga_candidaturas set situacao='retirada' where id=$1", [a]);
    await sign(shop);
    assert.equal((await list('select name from storage.objects')).length, 0);
    await assert.rejects(message(a, 'Outra mensagem'));
    await assert.rejects(list("update vaga_candidaturas set situacao='entrevista' where id=$1", [a]));
    await list('update vagas set aberta=true where id=$1', [job.id]);
    await sign(another);
    assert.equal((await apply(job.id)).length, 1);
  } finally {
    await db.close();
  }
});
