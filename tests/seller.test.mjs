import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesQueue, financeSummary, stockGroup} from '../src/lib/seller.ts';

test('separation only includes confirmed orders and distinguishes pickup from shipment',()=>{
  const orders=['waiting','paid','preparing','ready','shipped','completed','refund_due','cancelled','refunded'].map(stage=>({stage}));
  for(const [key,expected] of Object.entries({separar:['paid','preparing'],envio:['shipped'],retirada:['ready'],pagamento:['waiting'],estornos:['refund_due','refunded']})){
    assert.deepEqual(orders.filter(o=>matchesQueue(o,key)).map(o=>o.stage),expected);
  }
});
test('partial refund reduces confirmed value once, excludes unconfirmed sales',()=>{
  const orders=['paid','completed','waiting','expired','cancelled','refund_due','refunded'].map(stage=>({stage,total:50.10,refunded:stage==='completed'?10.01:stage==='refunded'?50.10:0}));
  assert.deepEqual(financeSummary(orders),{confirmed:90.19,waiting:50.1,refunded:60.11});
  assert.ok(matchesQueue(orders[1],'estornos'));
});
test('inactive inventory is separate from active stock warnings',()=>{
  assert.deepEqual([null,0,1,3,4].map(estoque=>stockGroup({estoque,ativo:true})),['zerado','zerado','baixo','baixo','normal']);
  assert.equal(stockGroup({ativo:false,estoque:0}),'inativo');
});
