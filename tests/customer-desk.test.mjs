import { test } from 'node:test';
import assert from 'node:assert/strict';
import {customerStep,matchesCustomerSearch} from '../src/lib/customer-desk.ts';
const base={status:'em_diagnostico',tecnico_id:'abc',cotacao:'enviado'};
test('post-diagnosis quotes and separate fees require attention',()=>{
  assert.equal(customerStep(base).action,'Revisar orçamento');
  assert.equal(customerStep({...base,taxa_decisao:'pendente',cotacao:null}).action,'Conferir taxa');
  assert.equal(customerStep({...base,cotacao:'aprovado'}).queue,'andamento');
});
test('mediation, acceptance and closed services take precedence over stale fees',()=>{
  const row={...base,taxa_decisao:'pendente'};
  assert.equal(customerStep({...row,status:'aguardando_aceite'}).action,'Conferir entrega');
  for (const status of ['cancelada','concluida','encerrada_sem_pecas']) {
    assert.equal(customerStep({...row,status}).queue,'encerrados');
    assert.equal(customerStep({...row,status,mediacao_ativa:'m'}).queue,'analise');
  }
});
test('client can find services by partial OS, address or unaccented description',()=>{
  const row={id:'123456789',titulo:'Manutenção',descricao:'Impressão',endereco_servico:'São Paulo'};
  for(const q of ['OS-12345678','manutencao',' impressao ','sao paulo']) assert.ok(matchesCustomerSearch(row,q));
  assert.equal(matchesCustomerSearch(row,'outro'),false);
});
import {nextVisit} from '../src/lib/technician-desk.ts';
test('current travel gets attention before an undated diagnosis when several technicians are assigned',()=>{
  const diagnosis={status:'em_diagnostico',data_agendada:null};
  const travel={status:'em_deslocamento',data_agendada:'2026-12-10T12:00:00Z'};
  assert.equal(nextVisit([diagnosis,travel],Date.parse(travel.data_agendada)).job,travel);
  assert.equal(nextVisit([travel,diagnosis],Date.parse(travel.data_agendada)).job,travel);
});
