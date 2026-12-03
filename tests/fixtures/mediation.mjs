import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function testMediation(
  t,
  {
    db,
    migrate,
    as,
    step,
    summary,
    prepare,
    hold,
    pending,
    settle,
    quote,
    c,
    p,
    admin,
    outside,
  },
) {
  const second = randomUUID();
  await db.exec(`create or replace function public.instalei_account_role() returns text language sql stable as $$select case when auth.uid() in ('${admin}','${second}','${c}') then 'admin' else 'cliente' end$$;
    create table auth.users(id uuid primary key, email text, phone text, email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
    create table auth.identities(user_id uuid,provider text,identity_data jsonb);
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.amr',true),''),'{}')::jsonb$$;
    alter table mensagens_os add column tecnico_id uuid,add column criada_em timestamptz default now(),add column texto text,add column foto bytea,add column audio bytea,add column audio_tipo text;`);
  await migrate('mediacao_bilateral_os');
  for (const [id, email] of [
    [admin, 'a@example.invalid'],
    [second, 'b@example.invalid'],
    [c, 'participant@example.invalid'],
  ]) {
    await db.query(
      'insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',
      [id, email],
    );
    await db.query(
      'insert into instalei_private.revisores_mediacao_os(email,conta_id) values($1,$2)',
      [email, id],
    );
  }

  const open = async (who, order, type = 'tecnico_ausente', message = null) =>
    (
      await as(who, 'select abrir_mediacao_os($1,$2,$3,$4) id', [
        order,
        type,
        'Informo o ocorrido para conferência das duas partes.',
        message,
      ])
    )[0].id;
  const reply = (who, id, msg = null) =>
    as(who, 'select responder_mediacao_os($1,$2,$3)', [
      id,
      'Minha versão do ocorrido está registrada no chamado.',
      msg,
    ]);
  const decide = (who, id, version, outcome) =>
    as(who, 'select decidir_mediacao_os($1,$2,$3,$4)', [
      id,
      version,
      outcome,
      'Registros e manifestação conferidos para esta decisão.',
    ]);
  const reserve = async (key, leg, amount) =>
    (
      await db.query('select reservar_liquidacao_os($1,$2,$3) id', [
        key,
        leg,
        amount,
      ])
    ).rows[0].id;
  await t.test(
    'a claim alone preserves the job, freezes both directions and cannot be resolved by either participant',
    async () => {
      const { os } = await quote(),
        [entry] = (await prepare(os, 'entrada')).rows;
      await as(c, 'select informar_ausencia_os($1,$2)', [
        os,
        'O técnico não estava no horário agendado.',
      ]);
      const [{ id }] = await as(
        p,
        'select id from mediacoes_os where ordem_id=$1',
        [os],
      );
      await hold(entry.chave, 'durante-revisao', 460);
      assert.equal((await summary(c, os)).status, 'agendada');
      assert.equal((await summary(c, os)).financeiro, 'em_mediacao');
      assert.deepEqual(await pending(entry.chave), []);
      await assert.rejects(
        step(c, os, 0, 'cancelada', 'Cancelar após a hora marcada.'),
      );
      await assert.rejects(reply(c, id));
      await assert.rejects(decide(admin, id, 1, 'devolucao'), /prazo/);
      await reply(p, id);
      await reply(p, id);
      await assert.rejects(decide(c, id, 2, 'devolucao'));
      await assert.rejects(decide(p, id, 2, 'devolucao'));
      await decide(admin, id, 2, 'devolucao');
      await assert.rejects(decide(admin, id, 3, 'devolucao'), /outro/);
      assert.deepEqual(await pending(entry.chave), []);
      await decide(second, id, 3, 'devolucao');
      assert.deepEqual(await pending(entry.chave), [
        { operacao: 'devolucao', valor: '460.00' },
      ]);
      await assert.rejects(
        settle(entry.chave, 'durante-revisao', 'devolucao', 460),
      );
      const token = await reserve(entry.chave, 'devolucao', 460);
      assert.equal(await reserve(entry.chave, 'devolucao', 460), token);
      await settle(entry.chave, 'durante-revisao', 'devolucao', 460);
      assert.equal((await summary(c, os)).financeiro, 'estornado');
    },
  );
  await t.test(
    'a rejected allegation preserves delivery and requires the actual customer’s final acceptance and the agreed balance',
    async () => {
      const { os } = await quote(),
        [entry] = (await prepare(os, 'entrada')).rows;
      await hold(entry.chave, 'servico-feito', 460);
      await step(p, os, 0, 'em_andamento');
      await step(
        p,
        os,
        1,
        'aguardando_aceite',
        'Serviço entregue para o cliente testar.',
      );
      const id = await open(c, os);
      await reply(p, id);
      await decide(admin, id, 2, 'retomada');
      assert.equal((await summary(p, os)).status, 'aguardando_aceite');
      assert.deepEqual(await pending(entry.chave), []);
      await assert.rejects(step(p, os, 2, 'concluida'));
      await step(c, os, 2, 'concluida');
      const [bal] = (await prepare(os, 'saldo')).rows;
      await hold(bal.chave, 'saldo-servico', 160, 'cartao_credito', 3);
      assert.deepEqual(await pending(entry.chave), [
        { operacao: 'repasse', valor: '460.00' },
      ]);
      const id2 = await open(p, os, 'cobranca');
      await assert.rejects(reserve(entry.chave, 'repasse', 460));
      assert.deepEqual(await pending(bal.chave), []);
      await reply(c, id2);
      await decide(second, id2, 2, 'retomada');
      await reserve(entry.chave, 'repasse', 460);
      const post = await open(c, os, 'outro');
      assert.equal(
        (
          await as(c, 'select pos_envio from mediacoes_os where id=$1', [post])
        )[0].pos_envio,
        true,
      );
      await reply(p, post);
      await assert.rejects(decide(second, post, 2, 'devolucao'));
      assert.deepEqual(await pending(bal.chave), []);
      await settle(entry.chave, 'servico-feito', 'repasse', 460);
      await decide(second, post, 2, 'retomada');
      assert.deepEqual(await pending(bal.chave), [
        { operacao: 'repasse', valor: '160.00' },
      ]);
    },
  );
  await t.test(
    'the technician can report an absent customer and relevant evidence is restricted to its case',
    async () => {
      const { os } = await quote(),
        other = (await quote()).os,
        cited = randomUUID(),
        foreign = randomUUID();
      await db.query(
        "insert into mensagens_os(id,ordem_id,tecnico_id,autor_id,texto) values($1,$2,$3,$3,'Cheguei para a visita agendada.'),($4,$5,$3,$3,'Outra conversa.')",
        [cited, os, p, foreign, other],
      );
      await assert.rejects(open(outside, os, 'outro'));
      await assert.rejects(open(p, os, 'tecnico_ausente'));
      await assert.rejects(open(p, os, 'cliente_ausente', foreign));
      const id = await open(p, os, 'cliente_ausente', cited);
      assert.equal(await open(p, os, 'cliente_ausente', cited), id);
      const [{ id: record }] = await as(
        admin,
        'select id from manifestacoes_mediacao_os where mediacao_id=$1',
        [id],
      );
      assert.deepEqual(
        await as(outside, 'select * from prova_mediacao_os($1)', [record]),
        [],
      );
      assert.equal(
        (
          await as(admin, 'select texto from prova_mediacao_os($1)', [record])
        )[0].texto,
        'Cheguei para a visita agendada.',
      );
      await assert.rejects(
        as(
          p,
          "update manifestacoes_mediacao_os set descricao='Alterar a prova' where id=$1",
          [record],
        ),
      );
      await db.query(
        "update mediacoes_os set prazo_resposta=now()-interval '1 minute' where id=$1",
        [id],
      );
      await decide(admin, id, 1, 'devolucao');
      await reply(c, id);
      await assert.rejects(decide(second, id, 2, 'devolucao'), /mudou/);
      assert.equal(
        (await as(c, 'select estado from mediacoes_os where id=$1', [id]))[0]
          .estado,
        'aberta',
      );
      await decide(admin, id, 3, 'retomada');
      assert.equal((await summary(c, os)).status, 'agendada');
    },
  );
  await t.test(
    'one designated independent reviewer can decide, while an administrator without designation cannot',
    async () => {
      await db.query(
        'update instalei_private.revisores_mediacao_os set ativo=false where conta_id=$1',
        [second],
      );
      const { os } = await quote(),
        id = await open(p, os, 'cliente_ausente');
      await reply(c, id);
      await assert.rejects(decide(second, id, 2, 'devolucao'));
      await assert.rejects(decide(c, id, 2, 'devolucao'));
      await decide(admin, id, 2, 'devolucao');
      assert.equal((await summary(c, os)).status, 'cancelada');
    },
  );
  await t.test(
    'a refund by agreement needs two distinct and matching participant declarations',
    async () => {
      const { os } = await quote(),
        [entry] = (await prepare(os, 'entrada')).rows;
      await hold(entry.chave, 'acordo', 460);
      const id = await open(c, os);
      const agree = (actor, v, option) =>
        as(actor, 'select acordar_mediacao_os($1,$2,$3)', [id, v, option]);
      await agree(c, 1, 'devolucao');
      await agree(c, 2, 'devolucao');
      assert.deepEqual(await pending(entry.chave), []);
      await assert.rejects(agree(outside, 2, 'devolucao'));
      await assert.rejects(agree(p, 1, 'devolucao'));
      await agree(p, 2, 'devolucao');
      assert.deepEqual(await pending(entry.chave), [
        { operacao: 'devolucao', valor: '460.00' },
      ]);
    },
  );
  await t.test(
    'the mailbox invitation binds once after a verified session and does not grant any platform role',
    async () => {
      const me = randomUUID(),
        email = 'case-review@example.invalid';
      await db.query(
        'insert into instalei_private.revisores_mediacao_os(email) values($1)',
        [email],
      );
      await db.query(
        'insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',
        [me, email],
      );
      await assert.rejects(as(me, 'select ativar_revisao_os()'));
      await db.transaction(async (tx) => {
        await tx.exec('set local role authenticated');
        await tx.query(
          "select set_config('request.jwt.claim.sub',$1,true),set_config('test.amr',$2,true)",
          [
            me,
            JSON.stringify({
              amr: [
                {
                  method: 'magiclink',
                  timestamp: Math.floor(Date.now() / 1000),
                },
              ],
            }),
          ],
        );
        await tx.query('select ativar_revisao_os()');
        assert.equal(
          (await tx.query('select pode_revisar_mediacao_os() ok')).rows[0].ok,
          true,
        );
      });
      assert.ok((await as(me, 'select id from mediacoes_os')).length > 0);
      assert.deepEqual(await as(second, 'select id from mediacoes_os'), []);
      assert.equal(
        (await as(me, 'select instalei_account_role() role'))[0].role,
        'cliente',
      );
      assert.equal(
        (await as(outside, 'select pode_revisar_mediacao_os() ok'))[0].ok,
        false,
      );
      await db.query(
        "update auth.users set email='changed@example.invalid' where id=$1",
        [me],
      );
      assert.equal(
        (await as(me, 'select pode_revisar_mediacao_os() ok'))[0].ok,
        false,
      );
    },
  );
}
