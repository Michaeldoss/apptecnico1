import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupKey,registryLookup} from '../src/lib/brasil-cadastro.ts';

test('CEP and CNPJ lookups accept formatted and alphanumeric identifiers and never consult a CPF',async t=>{
  assert.equal(lookupKey('cep','01001-000'),'01001000');
  assert.equal(lookupKey('cnpj','00.000.000/0001-91'),'00000000000191');
  assert.equal(lookupKey('cnpj','12.abc.345/01de-35'),'12ABC34501DE35');
  for (const bad of ['529.982.247-25','12ABC34501DE34','11111111111111']) assert.equal(lookupKey('cnpj',bad),'');
  const hit=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    hit.push(url);assert.equal(options.credentials,'omit');
    const body=url.includes('viacep')?{localidade:'Joinville',uf:'SC',bairro:'Centro',logradouro:'Rua de teste'}:
      {cnpj:'00000000000191',razao_social:'Empresa de teste',logradouro:'das Flores',descricao_tipo_de_logradouro:'Rua',municipio:'Joinville',uf:'SC',cep:'89201000'};
    return Response.json(body);
  });
  const signal=new AbortController().signal;
  const postal=await registryLookup('cep','89201000',signal);
  assert.equal(postal.local,'Rua de teste, Centro, Joinville/SC');
  const company=await registryLookup('cnpj','00000000000191',signal);
  assert.equal(company.razao,'Empresa de teste');assert.equal(company.endereco,'Rua das Flores');assert.equal(company.cep,'89201000');
  await assert.rejects(registryLookup('cnpj','52998224725',signal));
  assert.equal(hit.length,2);
});
test('missing postal codes and mismatched company records cannot populate forms',async t=>{
 const signal=new AbortController().signal;
 t.mock.method(globalThis,'fetch',async()=>Response.json({erro:'true',razao_social:'Empresa diferente',cnpj:'19131243000197'}));
 await assert.rejects(registryLookup('cep','99999999',signal));
 await assert.rejects(registryLookup('cnpj','00000000000191',signal));
});
