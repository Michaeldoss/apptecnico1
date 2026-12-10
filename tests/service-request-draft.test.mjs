import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearRequestDraft, newRequestDraft, readRequestDraft, requestDraftKey, submitServiceRequest, writeRequestDraft,
} from '../src/lib/service-request-draft.ts';

const params = new URLSearchParams('tecnico=A&tipo=orcamento&cidade=Joinville&estado=SC&equipamento=dtf-uv');
const key = requestDraftKey('customer', params);
const fresh = () => newRequestDraft(params, 'orcamento', false);
function temporaryStore() {
  const items = new Map();
  return {
    getItem: k => items.get(k) ?? null,
    setItem: (k, value) => items.set(k, value),
    removeItem: k => items.delete(k),
  };
}

test('request drafts are isolated by client, destination, machine, professional and type', () => {
  assert.notEqual(requestDraftKey('another', params), key);
  for (const field of ['tecnico','tipo','cidade','estado','equipamento']) {
    const changed = new URLSearchParams(params);
    changed.set(field, 'different');
    assert.notEqual(requestDraftKey('customer', changed), key);
  }
  const machine = new URLSearchParams(params);
  machine.delete('equipamento');
  machine.set('equipment', 'dtf-uv');
  assert.equal(requestDraftKey('customer', machine), key);
  assert.notEqual(requestDraftKey('customer', params, 'entry-1'), requestDraftKey('customer', params, 'entry-2'));
  assert.notEqual(requestDraftKey('customer', params, 'entry-1'), key);
});

test('a request keeps its id and edited fields after reload and only its own confirmation clears it', () => {
  const store = temporaryStore();
  const draft = {...fresh(), title:'Falha no branco', description:'Falha intermitente', attempted:true, choice:'depois'};
  assert.equal(draft.serviceCity, 'Joinville/SC');
  assert.equal(writeRequestDraft(store,key,draft), true);
  assert.deepEqual(readRequestDraft(store,key),draft);
  const other = fresh();
  assert.notEqual(draft.id,other.id);
  writeRequestDraft(store,key,other);
  clearRequestDraft(store,key,draft.id);
  assert.deepEqual(readRequestDraft(store,key),other);
  clearRequestDraft(store,key,other.id);
  assert.equal(readRequestDraft(store,key),null);
});

test('invalid or inaccessible session storage never prevents opening the order form', () => {
  const store=temporaryStore();
  for (const value of ['{', '[]', '{"id":"wrong"}', JSON.stringify({...fresh(), usePoint:'true'}), JSON.stringify({...fresh(),title:{}})]) {
    store.setItem(key,value);
    assert.equal(readRequestDraft(store,key),null);
  }
  const denied=()=>{throw Error('storage blocked')};
  const blocked = {getItem:denied, setItem:denied, removeItem:denied};
  for(const s of [blocked,null]) {
    assert.equal(readRequestDraft(s,key),null);
    assert.equal(writeRequestDraft(s,key,fresh()),false);
    assert.doesNotThrow(()=>clearRequestDraft(s,key,'anything'));
  }
});

test('a missing insert response resolves to the existing order, including after retry', async () => {
  let count = 0;
  const exists=async()=>count>0;
  const insert=async()=>{count++; throw Error('response lost')};
  assert.equal(await submitServiceRequest(false,exists,insert),'existing');
  assert.equal(await submitServiceRequest(true,exists,insert),'existing');
  assert.equal(count,1);
});

test('unconfirmed read never triggers a second write and a confirmed absence allows retry', async () => {
  let inserts=0;
  const unavailable=async()=>{throw Error('offline')};
  const missing=async()=>false;
  const insert=async()=>{inserts++};
  await assert.rejects(submitServiceRequest(true,unavailable,insert),/offline/);
  assert.equal(inserts,0);
  await assert.rejects(submitServiceRequest(false,missing,unavailable),/offline/);
  assert.equal(await submitServiceRequest(true,missing,insert),'created');
  assert.equal(inserts,1);
});
