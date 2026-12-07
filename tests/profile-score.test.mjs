import test from 'node:test';
import assert from 'node:assert/strict';
import { profileScore } from '../src/components/verification/profileScore.ts';

const pf = {pessoa:'PF', nome:'Pessoa de teste', documento:'529.982.247-25'};
const pj = {pessoa:'PJ', nome:'Empresa de teste', documento:'12.ABC.345/01DE-35', responsavel:'Representante',
  cpf_responsavel:pf.documento, constituicao:'sociedade', vinculo:'titular'};
const contact = {email:'perfil@example.invalid', telefone:'+55 (47) 99999-0000', cep:'89200-000', endereco:'Rua A',
  numero:'S/N', bairro:'Centro', cidade:'Joinville', estado:'SC'};
const requiredPF = ['identidade','endereco'];
const requiredPJ = [...requiredPF,'empresa','constitutivo'];

test('cadastros novos ou existentes pontuam por campo, antes de ter ficha ou comprovantes', () => {
  const score = (c,i) => profileScore(c,i,requiredPF,[]).total;
  assert.equal(score({},{}),0);
  assert.equal(score({email:contact.email},{}),4);
  assert.equal(score({nome:pf.nome,email:contact.email},{pessoa:'PF'}),12);
  assert.equal(score({nome:pf.nome,documento:pf.documento,email:contact.email},{pessoa:'PF'}),24);
  assert.equal(score({email:contact.email},pj),24);
  assert.equal(score({...contact, nome:pj.nome, documento:pj.documento},pj),40);
  assert.equal(score({telefone:'abc',cep:'1234'}, {pessoa:'PF',nome:' ',documento:'11111111111'}),0);
  assert.equal(score({}, {...pj, documento:'12ABC34501DE00', cpf_responsavel:'123'}),11);
});

test('anexos pontuam por categoria aplicável, a revisão e os opcionais têm limites próprios', () => {
  for (const [identity,required] of [[pf,requiredPF],[pj,requiredPJ],[{...pj,vinculo:'procurador'},[...requiredPJ,'representacao']]]) {
    const score=(files,estado, extras=[])=>profileScore(contact,identity,required,files,{estado,complementos_aprovados:extras}).total;
    assert.equal(score([], 'rascunho'),40);
    for (let n=1;n<=required.length;n++) {
      assert.equal(score(required.slice(0,n), 'rascunho'),40+Math.floor(10*n/required.length));
    }
    assert.equal(score([required[0],required[0],'selfie'], 'analise'),40+Math.floor(10/required.length));
    assert.equal(score(required,'ajustes',['selfie','registro']),50);
    assert.equal(score([],'aprovado'),70);
    assert.equal(score([],'aprovado',['registro','qualificacao']),85);
    assert.equal(score([],'aprovado',['selfie','qualificacao','registro']),100);
    assert.equal(score([],'ajustes'),40);
  }
});
