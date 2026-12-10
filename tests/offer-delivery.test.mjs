import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveryChoices,deliveryTime,lineValue} from '../src/lib/offer-delivery.ts';
test('pickup never wins freight and a missing estimate never wins fastest',()=>{
  const rates=[{service:'Retirada na loja',price:0,days:null},{service:'Expresso',price:24,days:1},{service:'Normal',price:11,days:4},{service:'Sem prazo',price:8,days:null}];
  const {cheapest,fastest}=deliveryChoices(rates);
  assert.equal(cheapest.price,8);
  assert.equal(fastest.service,'Expresso');
  assert.equal(deliveryChoices(rates.slice(0,1)).cheapest,undefined);
  assert.equal(deliveryChoices([{price:-1,days:0},{price:NaN,days:1}]).fastest,undefined);
});
test('ties favor faster or cheaper service and dispatch is counted once',()=>{
  const options=[{price:12,days:4},{price:12,days:2},{price:15,days:2}];
  assert.deepEqual(deliveryChoices(options),{cheapest:options[1],fastest:options[1]});
  assert.equal(deliveryTime(2,1),'3 dias úteis incluindo a postagem');
  assert.equal(deliveryTime(1,null),'1 dia útil após a postagem');
  assert.equal(deliveryTime(null,1),'Prazo não informado');
  assert.equal(lineValue(19.90,3),59.70);
});
