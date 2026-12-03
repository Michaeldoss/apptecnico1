import { testMediation } from './mediation.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function negotiatedPayments(
  t,
  { db, migrate, as, step, summary, fee, c, p, outside },
) {
  const admin = randomUUID();
  await db.exec(`
    create function public.instalei_account_role() returns text language sql stable as $$select case when auth.uid()='${admin}' then 'admin' else 'cliente' end$$;
    alter table orcamentos add column valor_deslocamento numeric(10,2),add column valor_total_mao_obra numeric(10,2),add column valor_total_pecas numeric(10,2);
    create policy cliente_decide on orcamentos for update to authenticated using(cliente_id=auth.uid());
    grant update on orcamentos to authenticated;
  `);
  await migrate('condicoes_de_pagamento_os');
  await db.exec(
    'create trigger check_quote_decision before insert or update or delete on orcamentos for each row execute function public.check_quote_decision()',
  );
  const prepare = (id, phase) =>
    db.query('select * from preparar_etapa_pagamento_os($1,$2,$3)', [
      id,
      c,
      phase,
    ]);
  const hold = (id, pay, amount, method = 'pix', n = 1) =>
    db.query(
      "select conciliar_etapa_pagamento_os($1,'homologacao','recebedor-teste',$2,$3,'BRL',$4,$5,clock_timestamp())",
      [id, pay, amount, method, n],
    );
  const pending = async (key) =>
    (
      await db.query(
        'select operacao,valor::numeric::text from liquidacoes_pendentes_os() where chave=$1 order by operacao',
        [key],
      )
    ).rows;
  const settle = (key, pay, op, amount) =>
    db.query(
      "select confirmar_liquidacao_os($1,'homologacao','recebedor-teste',$2,$3,$4,'BRL',$5,clock_timestamp())",
      [key, pay, op, amount, 'rec-' + key + '-' + op],
    );
  const accept = (actor, id, method) =>
    as(actor, 'select aceitar_condicoes_os($1,$2)', [id, method]);
  let slot = 0;
  async function quote({
    rates = [50, 50, 100],
    amounts = [120, 200, 300],
    options = [0, 1, 3, 12],
    approve = true,
    days = -1,
  } = {}) {
    const os = randomUUID(),
      q = randomUUID();
    const total = amounts.reduce((a, b) => a + b, 0);
    await db.query(
      "insert into ordens_servico(id,cliente_id,tecnico_id,status,data_agendada,valor_total) values($1,$2,$3,'agendada',$4,$5)",
      [
        os,
        c,
        p,
        new Date(Date.now() + days * 86400000 + ++slot * 60000),
        total,
      ],
    );
    await db.query(
      `insert into orcamentos(id,ordem_servico_id,cliente_id,tecnico_id,status,valor_total,
      valor_deslocamento,valor_total_mao_obra,valor_total_pecas,pct_entrada_deslocamento,pct_entrada_mao_obra,pct_entrada_pecas,formas_propostas)
      values($1,$2,$3,$4,'enviado',$5,$6,$7,$8,$9,$10,$11,$12)`,
      [q, os, c, p, total, ...amounts, ...rates, options],
    );
    if (approve) await accept(c, q, 3);
    return { os, q };
  }
  await t.test(
    'only the customer accepts an offered option and monetary terms are immutable',
    async () => {
      const { os, q } = await quote({ approve: false });
      await assert.rejects(
        as(c, "update orcamentos set status='aprovado' where id=$1", [q]),
      );
      await assert.rejects(
        as(
          c,
          "update orcamentos set valor_total=1,status='aprovado' where id=$1",
          [q],
        ),
      );
      await assert.rejects(accept(p, q, 3));
      await assert.rejects(accept(outside, q, 3));
      await assert.rejects(accept(c, q, 2));
      await accept(c, q, 3);
      await accept(c, q, 3);
      await assert.rejects(accept(c, q, 12));
      assert.deepEqual(
        await as(
          c,
          'select forma,entrada::int,saldo::int from aceites_pagamento_os where orcamento_id=$1',
          [q],
        ),
        [{ forma: 3, entrada: 460, saldo: 160 }],
      );
      assert.deepEqual(
        await as(outside, 'select * from aceites_pagamento_os'),
        [],
      );
      await assert.rejects(
        db.query('select * from preparar_cobranca_protegida_os($1,$2)', [
          os,
          c,
        ]),
        /checkout/,
      );
      const rejected = await quote({ approve: false });
      await as(c, "update orcamentos set status='rejeitado' where id=$1", [
        rejected.q,
      ]);
      assert.equal(
        (
          await db.query('select status from orcamentos where id=$1', [
            rejected.q,
          ])
        ).rows[0].status,
        'rejeitado',
      );
    },
  );
  await t.test(
    'split deposit, final balance and installments settle only against verified receipts',
    async () => {
      const { os } = await quote();
      await assert.rejects(prepare(os, 'saldo'));
      const [entry] = (await prepare(os, 'entrada')).rows;
      assert.equal(Number(entry.valor), 460);
      assert.equal(entry.forma, 0);
      assert.deepEqual((await prepare(os, 'entrada')).rows, [entry]);
      await assert.rejects(
        step(p, os, 0, 'em_andamento'),
        /pagamento protegido/,
      );
      await assert.rejects(hold(entry.chave, 'entry', 620));
      await assert.rejects(
        hold(entry.chave, 'entry', 460, 'cartao_credito', 3),
      );
      await hold(entry.chave, 'entry', 460);
      await hold(entry.chave, 'entry', 460);
      await step(p, os, 0, 'em_andamento');
      await step(
        p,
        os,
        1,
        'aguardando_aceite',
        'Manutenção e teste concluídos.',
      );
      assert.deepEqual(await pending(entry.chave), []);
      await step(c, os, 2, 'concluida');
      assert.equal((await summary(c, os)).financeiro, 'aguardando_saldo');
      assert.deepEqual(await pending(entry.chave), []);
      const [balance] = (await prepare(os, 'saldo')).rows;
      assert.equal(Number(balance.valor), 160);
      assert.equal(balance.forma, 3);
      await assert.rejects(
        hold(balance.chave, 'bal', 160, 'cartao_credito', 12),
      );
      await hold(balance.chave, 'bal', 160, 'cartao_credito', 3);
      for (const [charge, amount, ref] of [
        [entry, 460, 'entry'],
        [balance, 160, 'bal'],
      ]) {
        assert.deepEqual(await pending(charge.chave), [
          { operacao: 'repasse', valor: amount + '.00' },
        ]);
        await settle(charge.chave, ref, 'repasse', amount);
        await settle(charge.chave, ref, 'repasse', amount);
      }
      assert.equal((await summary(c, os)).financeiro, 'liberado');
    },
  );
  const report = (who, os) =>
    as(who, 'select informar_ausencia_os($1,$2)', [
      os,
      'O horário combinado passou e ninguém compareceu.',
    ]);
  await t.test(
    'a missed visit returns exactly the deposit, including a late confirmation from the provider',
    async () => {
      const { os } = await quote();
      const [entry] = (await prepare(os, 'entrada')).rows;
      await assert.rejects(report(p, os));
      await report(c, os);
      await report(c, os);
      await hold(entry.chave, 'tarde', 460);
      assert.deepEqual(await pending(entry.chave), [
        { operacao: 'devolucao', valor: '460.00' },
      ]);
      await settle(entry.chave, 'tarde', 'devolucao', 460);
      assert.equal((await summary(c, os)).financeiro, 'estornado');
      await assert.rejects(prepare(os, 'saldo'));
    },
  );
  await t.test(
    'a disputed check-in or claimed delivery blocks release until reviewed',
    async () => {
      const { os } = await quote();
      const [entry] = (await prepare(os, 'entrada')).rows;
      await hold(entry.chave, 'disputa', 460);
      await step(p, os, 0, 'em_diagnostico');
      await step(p, os, 1, 'em_andamento');
      await step(
        p,
        os,
        2,
        'aguardando_aceite',
        'Técnico informou que concluiu o reparo.',
      );
      await report(c, os);
      assert.equal((await summary(c, os)).financeiro, 'revisao');
      assert.deepEqual(await pending(entry.chave), []);
      await assert.rejects(
        as(
          p,
          "select revisar_ausencia_os($1,true,'Admitir a ausência do técnico.')",
          [os],
        ),
      );
      assert.deepEqual(
        await as(outside, 'select * from ocorrencias_comparecimento_os()'),
        [],
      );
      assert.equal(
        (await as(admin, 'select * from ocorrencias_comparecimento_os()'))[0]
          .ordem_id,
        os,
      );
      await assert.rejects(
        as(
          c,
          "select analisar_comparecimento_os($1,true,'Tentar decidir sobre o próprio caso.')",
          [os],
        ),
      );
      await as(
        admin,
        "select analisar_comparecimento_os($1,true,'A equipe verificou e confirmou a ausência.')",
        [os],
      );
      assert.deepEqual(await pending(entry.chave), [
        { operacao: 'devolucao', valor: '460.00' },
      ]);
    },
  );
  await t.test(
    'parts shortage cannot pay a visit solely on the technician’s check-in',
    async () => {
      const { os } = await quote();
      const [entry] = (await prepare(os, 'entrada')).rows;
      await hold(entry.chave, 'visita', 460);
      await fee(
        p,
        os,
        'propor',
        null,
        'visita',
        90,
        'Taxa de visita incluída no orçamento.',
      );
      const [{ id }] = await as(
        c,
        'select id from taxas_visita_os where ordem_id=$1',
        [os],
      );
      await fee(c, os, 'aprovar', id);
      await step(p, os, 0, 'em_diagnostico');
      await step(
        p,
        os,
        1,
        'encerrada_sem_pecas',
        'Peça de reposição indisponível.',
      );
      assert.deepEqual(await pending(entry.chave), []);
      await assert.rejects(
        as(p, 'select confirmar_execucao_taxa_os($1)', [id]),
      );
      await as(c, 'select confirmar_execucao_taxa_os($1)', [id]);
      assert.deepEqual(await pending(entry.chave), [
        { operacao: 'devolucao', valor: '370.00' },
        { operacao: 'repasse', valor: '90.00' },
      ]);
    },
  );
  await t.test(
    'zero or full advance, rounding and invalid percentage boundaries',
    async () => {
      const all = await quote({ rates: [100, 100, 100] });
      const [first] = (await prepare(all.os, 'entrada')).rows;
      assert.equal(Number(first.valor), 620);
      assert.equal(first.forma, 3);
      const none = await quote({ rates: [0, 0, 0] });
      await assert.rejects(prepare(none.os, 'entrada'));
      const rounded = await quote({
        rates: [50, 50, 0],
        amounts: [1.01, 1.03, 10],
      });
      assert.equal(
        Number((await prepare(rounded.os, 'entrada')).rows[0].valor),
        1.03,
      );
      await assert.rejects(quote({ rates: [101, 50, 100] }));
      await assert.rejects(quote({ options: [15] }));
      const future = await quote({ days: 1 });
      await assert.rejects(report(c, future.os), /horário/);
    },
  );
  await t.test(
    'a customer counteroffer withdraws the prior offer but cannot set a charge or create an approval',
    async () => {
      const { os, q } = await quote({ approve: false });
      const propose = (who, ref) =>
        as(who, 'select sugerir_valor_os($1,$2,410,$3)', [
          os,
          ref,
          'Valor acertado pela troca da peça.',
        ]);
      await assert.rejects(propose(p, q));
      await assert.rejects(propose(outside, q));
      await assert.rejects(propose(c, null));
      await propose(c, q);
      await propose(c, q);
      await assert.rejects(accept(c, q, 3));
      assert.equal(
        (
          await as(
            p,
            'select valor::int from sugestoes_orcamento_os where ordem_id=$1',
            [os],
          )
        )[0].valor,
        410,
      );
      assert.deepEqual(
        await as(outside, 'select * from sugestoes_orcamento_os'),
        [],
      );
      assert.deepEqual(
        await as(c, 'select * from contratacoes_os where ordem_id=$1', [os]),
        [],
      );
    },
  );
  await t.test('bilateral mediation', sub => testMediation(sub,{db,migrate,as,step,summary,prepare,hold,pending,settle,quote,c,p,admin,outside}));

}
