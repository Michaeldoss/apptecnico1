import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jobGroup,nextVisit,paymentGroup} from '../src/lib/technician-desk.ts';

test('quote decision moves the request into scheduling, except during mediation or after closure',()=>{
  const base={status:'aberta',cotacao:'aprovado'};
  assert.deepEqual([null,'expirado','enviado','aprovado'].map(cotacao=>jobGroup({...base,cotacao})),['orcar','orcar','enviados','agendar']);
  assert.equal(jobGroup({...base,mediacao_ativa:'case'}),'revisao');
  assert.equal(jobGroup({...base,status:'cancelada'}),'encerrados');
});
test('active travel takes priority, excludes cancelled, disputed and past slots',()=>{
  const now=Date.parse('2026-12-10T12:00:00Z');
  const slot=(mins,status='agendada')=>({status,duracao_visita_minutos:60,data_agendada:new Date(now+mins*60000).toISOString()});
  const pool=[slot(-60),slot(15,'cancelada'),{...slot(5),mediacao_ativa:'x'},slot(90),slot(45,'retorno_agendado')];
  assert.equal(nextVisit(pool,now).job,pool[4]);
  assert.equal(nextVisit([slot(-1),...pool],now).start,now-60000);
  assert.equal(nextVisit([...pool,slot(120,'em_deslocamento')],now).active,true);
  assert.equal(nextVisit(pool.slice(0,3),now),undefined);
});
test('authorizations and retained amounts are not released payments',()=>{
  assert.deepEqual(['repasse','retido','aguardando_saldo','em_mediacao','liberado','liquidado_com_taxa','sem_pagamento'].map(financeiro=>paymentGroup({financeiro})),['retidos','retidos','pendentes','revisao','liberados','liberados','sem']);
});
