import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {negotiatedPayments} from './fixtures/negotiated-payments.mjs';
import {fixture} from './fixtures/service-order-schema.mjs';

test('customer and technician follow the same visit, quotes, returns and settlement decision',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const dir=new URL('../supabase/migrations/',import.meta.url);
  async function migrate(name){const f=(await readdir(dir)).find(f=>f.endsWith('_'+name+'.sql'));await db.exec(await readFile(new URL(f,dir),'utf8'));}
  await db.exec(fixture);
  await migrate('service_order_acceptance');await migrate('assign_order_technician');
  await db.exec(`
    alter table ordens_servico add column updated_at timestamptz,add column valor_servico numeric,add column titulo text,add column descricao text,add column endereco_servico text,add column categoria text,add column avaliacao integer,add column created_at timestamptz default now();
    alter table orcamentos add column valor_total numeric default 620,add column id uuid primary key default gen_random_uuid(),add column created_at timestamptz default now(),add column updated_at timestamptz default now(),add column data_validade timestamptz;
    alter table transacoes add column created_at timestamptz default now(),add constraint transacoes_status_check check(status in ('retido','liberado','pago','pendente','falhado','cancelado'));
    create table mensagens_os(id uuid primary key,ordem_id uuid,autor_id uuid);
    create table leituras_mensagens_os(mensagem_id uuid,lida_em timestamptz);
    alter table transacoes enable row level security;alter table orcamentos enable row level security;
    create policy participantes_orc on orcamentos for select to authenticated using(auth.uid() in(cliente_id,tecnico_id) and status<>'rascunho');
    create policy participantes_pag on transacoes for select to authenticated using(auth.uid() in(cliente_id,tecnico_id));
    grant select on transacoes,orcamentos to authenticated;
  `);
  await migrate('avisos_do_atendimento');
  const c=randomUUID(),p=randomUUID(),outside=randomUUID();
  async function create(){const id=randomUUID();await db.query("insert into ordens_servico(id,cliente_id,tecnico_id,status,valor_total,titulo) values($1,$2,$3,'aberta',620,'Troca de cabeça')",[id,c,p]);return id;}
  const old=await create();
  await db.query("insert into orcamentos(ordem_servico_id,cliente_id,tecnico_id,status,data_aprovacao) values($1,$2,$3,'aprovado',now())",[old,c,p]);
  await migrate('rastreamento_compartilhado_os');
  await migrate('taxa_avulsa_do_atendimento');
  const as=(actor,sql,args=[])=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);return (await tx.query(sql,args)).rows;});
  const step=(who,id,v,s,n=null,d=null)=>as(who,'select registrar_etapa_os($1,$2,$3,$4,$5)',[id,v,s,n,d]);
  const summary=async(who,id)=>(await as(who,'select cotacao,financeiro,status from rastreio_os where id=$1',[id]))[0];
  const fee=(user,id,action,tx=null,type=null,value=null,note=null)=>as(user,'select taxa_avulsa_os($1,$2,$3,$4,$5,$6)',[id,action,tx,type,value,note]);
  const historic=(who,id)=>as(who,'select evento,autor,visita_em from rastreio_eventos_os where ordem_id=$1 order by ordenacao,chave',[id]);
  let seq=11000;
  const retain=async id=>{const trans=randomUUID();await db.query("insert into transacoes(id,servico_id,cliente_id,tecnico_id,valor_total,status,mercadopago_payment_id,data_pagamento) values($1,$2,$3,$4,620,'retido',$5,now())",[trans,id,c,p,String(++seq)]);return trans;};
  await t.test('historical acceptance is visible to both roles while the visit is still open',async()=>{
    for(const who of [c,p]){
      assert.deepEqual(await summary(who,old),{cotacao:'aprovado',financeiro:'sem_pagamento',status:'aberta'});
      assert.deepEqual((await historic(who,old)).map(x=>x.evento),['abertura','orcamento_enviado','orcamento_aprovado']);
    }
    assert.equal(await summary(outside,old),undefined);assert.deepEqual(await historic(outside,old),[]);
  });
  await t.test('missing part, a return, delivery and mutual acceptance preserve the timeline and release only once',async()=>{
    const tx=await retain(old);const note='Aguardando reposição da cabeça.';
    await assert.rejects(step(c,old,0,'em_diagnostico'));
    await step(p,old,0,'em_espera',note);await step(p,old,1,'em_deslocamento');
    await step(p,old,2,'em_diagnostico');await step(p,old,3,'nao_concluido',note);
    await step(p,old,4,'aguardando_pecas',note);
    assert.equal((await summary(c,old)).financeiro,'retido');
    const tomorrow=new Date(Date.now()+86400000).toISOString();
    await step(p,old,5,'retorno_agendado',null,tomorrow);
    assert.ok((await historic(p,old)).some(x=>x.evento==='retorno_agendado'&&x.visita_em));
    await assert.rejects(step(p,old,5,'em_deslocamento'));
    await step(p,old,6,'em_deslocamento');await step(p,old,7,'em_diagnostico');
    await step(p,old,8,'em_andamento');await step(p,old,9,'aguardando_aceite','Manutenção concluída e testada.');
    await assert.rejects(db.query("update transacoes set status='liberado' where id=$1",[tx]));
    await step(c,old,10,'contestada','O teste ainda apresentou falha.');
    assert.equal((await summary(c,old)).financeiro,'retido');
    await step(p,old,11,'aguardando_aceite','Nova conferência e correção registradas.');await step(c,old,12,'concluida');
    assert.equal((await summary(p,old)).financeiro,'repasse');
    await db.query("update transacoes set status='liberado',repasse_provedor_id='teste-repasse',repasse_confirmado_em=now() where id=$1",[tx]);
    assert.equal((await summary(c,old)).financeiro,'liberado');
    assert.deepEqual(await as(outside,'select * from instrucoes_liquidacao_os'),[]);
  });
  await t.test('cancellation before arrival authorizes a refund only on a verified retained transaction',async()=>{
    const id=await create();await assert.rejects(step(c,id,0,'cancelada',''));
    await step(c,id,0,'cancelada','Cliente desistiu antes da visita.');
    assert.equal((await summary(c,id)).financeiro,'sem_pagamento');
    const tx=await retain(id);assert.equal((await summary(c,id)).financeiro,'devolucao');
    await assert.rejects(db.query("update transacoes set status='estornado' where id=$1",[tx]));
    await db.query("update transacoes set status='estornado',estorno_provedor_id='teste-devolucao',estorno_confirmado_em=now() where id=$1",[tx]);
    assert.equal((await summary(c,id)).financeiro,'estornado');
    await assert.rejects(step(p,id,1,'em_diagnostico'));
    await assert.rejects(db.query("update transacoes set status='liberado' where id=$1",[tx]));
  });
  await t.test('closing an interrupted service with no part never releases the full payment to the technician',async()=>{
    const id=await create();await retain(id);
    await step(p,id,0,'em_diagnostico');await step(p,id,1,'aguardando_pecas','Reposição aguardada da fábrica.');
    await step(p,id,2,'encerrada_sem_pecas','Peça descontinuada pelo fabricante.');
    assert.equal((await summary(c,id)).financeiro,'devolucao');
    await assert.rejects(db.query("update transacoes set status='liberado' where servico_id=$1",[id]));
    await assert.rejects(db.query("insert into orcamentos(ordem_servico_id,cliente_id,tecnico_id,status) values($1,$2,$3,'enviado')",[id,c,p]));
  });
  await t.test('only an individually accepted and performed fee may be retained on a no-parts closure',async()=>{
    for(const [kind,decision,performed,expected] of [
      ['visita','aprovar',true,100],['diagnostico','aprovar',true,100],['diagnostico','aprovar',false,0],
      ['visita','recusar',true,0],['diagnostico',null,true,0],
    ]) {
      const id=await create(), payment=await retain(id);
      await fee(p,id,'propor',null,kind,100,'Análise no local e teste de impressão.');
      const [{id:proposal}]=await as(c,'select id from taxas_visita_os where ordem_id=$1',[id]);
      await assert.rejects(fee(p,id,'aprovar',proposal));
      await assert.rejects(fee(outside,id,'aprovar',proposal));
      if(decision) await fee(c,id,decision,proposal);
      await step(p,id,0,'em_diagnostico');
      if(kind==='diagnostico' && decision==='aprovar' && performed)
        await fee(p,id,'registrar',proposal,null,null,'Diagnóstico realizado no local.');
      await step(p,id,1,'encerrada_sem_pecas','Reposição indisponível para este modelo.');
      const [split]=await as(c,'select financeiro,valor_cliente::int,valor_tecnico::int from rastreio_os where id=$1',[id]);
      assert.deepEqual(split,{financeiro:expected?'devolucao_com_taxa':'devolucao',valor_cliente:620-expected,valor_tecnico:expected});
      await assert.rejects(fee(c,id,'aprovar',proposal));
      if(expected){
        await assert.rejects(db.query("update transacoes set status='liquidado_com_taxa' where id=$1",[payment]));
        await db.query("update transacoes set status='liquidado_com_taxa',estorno_provedor_id=$2,repasse_provedor_id=$3,estorno_confirmado_em=now(),repasse_confirmado_em=now() where id=$1",[payment,'refund-'+payment,'repasse-'+payment]);
        assert.equal((await summary(c,id)).financeiro,'liquidado_com_taxa');
      }
    }
  });
  await t.test('the contract, custody and two settlement receipts follow the same order end to end',async()=>{
    await db.exec(`create role service_role;alter table transacoes add column meio_pagamento text,add column data_liberacao timestamptz;
      insert into tecnicos(id,nome,ativo) values('${p}','Técnico de homologação',true);`);
    await migrate('contratacao_protegida_os');
    assert.equal((await as(c,'select count(*)::int n from contratacoes_os where ordem_id=$1',[old]))[0].n,1);
    const prepare=(id)=>db.query('select * from preparar_cobranca_protegida_os($1,$2)',[id,c]);
    const createContract=async()=>{
      const order=await create(), q=randomUUID();
      await db.query("insert into orcamentos(id,ordem_servico_id,cliente_id,tecnico_id,status,data_validade) values($1,$2,$3,$4,'enviado',now()+interval '1 day')",[q,order,c,p]);
      await db.query("update orcamentos set status='aprovado',data_aprovacao=now() where id=$1",[q]);
      return order;
    };
    const id=await createContract();
    await assert.rejects(prepare(id));
    await db.query("select vincular_recebedor_protegido_os($1,'homologacao','recebedor-teste')",[p]);
    const [intent]=(await prepare(id)).rows;
    assert.deepEqual((await prepare(id)).rows,[intent]);assert.equal(Number(intent.valor),620);
    const confirmHold=(key,ref,amount=620,account='recebedor-teste')=>db.query(
      "select conciliar_custodia_os($1,'homologacao',$2,$3,$4,'BRL','pix',clock_timestamp())",[key,account,ref,amount]);
    const settle=(key,ref,leg,value,receipt)=>db.query(
      "select confirmar_liquidacao_os($1,'homologacao','recebedor-teste',$2,$3,$4,'BRL',$5,clock_timestamp())",[key,ref,leg,value,receipt]);
    const pending=async key=>(await db.query('select operacao,valor::int from liquidacoes_pendentes_os() where chave=$1 order by operacao',[key])).rows;
    await assert.rejects(confirmHold(intent.chave,'pay-1',621));
    await assert.rejects(confirmHold(intent.chave,'pay-1',620,'outra-conta'));
    assert.equal((await summary(c,id)).financeiro,'aguardando_custodia');
    await assert.rejects(step(p,id,0,'em_andamento'),/pagamento protegido/);
    await confirmHold(intent.chave,'pay-1');await confirmHold(intent.chave,'pay-1');
    assert.deepEqual(await pending(intent.chave),[]);
    await fee(p,id,'propor',null,'diagnostico',100,'Análise com teste de impressão no local.');
    const [{id:charge}]=await as(c,'select id from taxas_visita_os where ordem_id=$1',[id]);
    await fee(c,id,'aprovar',charge);
    await step(p,id,0,'agendada',null,new Date(Date.now()+86400000).toISOString());await step(p,id,1,'em_deslocamento');
    await step(p,id,2,'em_diagnostico');await fee(p,id,'registrar',charge,null,null,'Diagnóstico comprovado no local.');
    await step(p,id,3,'aguardando_pecas','Aguardando uma nova placa.');await step(p,id,4,'encerrada_sem_pecas','A peça foi descontinuada.');
    assert.deepEqual(await pending(intent.chave),[{operacao:'devolucao',valor:520},{operacao:'repasse',valor:100}]);
    await assert.rejects(settle(intent.chave,'pay-1','repasse',620,'r1'));
    await settle(intent.chave,'pay-1','devolucao',520,'d1');await settle(intent.chave,'pay-1','devolucao',520,'d1');
    assert.deepEqual(await pending(intent.chave),[{operacao:'repasse',valor:100}]);
    assert.equal((await summary(c,id)).financeiro,'devolucao_com_taxa');
    await settle(intent.chave,'pay-1','repasse',100,'r1');
    assert.equal((await summary(c,id)).financeiro,'liquidado_com_taxa');
    assert.deepEqual(await pending(intent.chave),[]);
    for(const outcome of ['entregue','cancelado']){
      const os=await createContract(),[{chave}]=(await prepare(os)).rows,ref='pay-'+outcome;
      if(outcome==='cancelado'){
        await step(c,os,0,'cancelada','Cliente cancelou antes da visita.');
        await confirmHold(chave,ref); // Late notification after cancellation.
        assert.deepEqual(await pending(chave),[{operacao:'devolucao',valor:620}]);
        await settle(chave,ref,'devolucao',620,'dev-total');
        assert.equal((await summary(c,os)).financeiro,'estornado');
      } else{
        await confirmHold(chave,ref);await step(p,os,0,'em_diagnostico');await step(p,os,1,'em_andamento');
        await step(p,os,2,'aguardando_aceite','Serviço concluído e testado.');
        assert.deepEqual(await pending(chave),[]);await step(c,os,3,'contestada','Solicito ajuste do alinhamento.');
        assert.deepEqual(await pending(chave),[]);await step(p,os,4,'aguardando_aceite','Realinhamento concluído e verificado.');
        await step(c,os,5,'concluida');assert.deepEqual(await pending(chave),[{operacao:'repasse',valor:620}]);
        await settle(chave,ref,'repasse',620,'rep-total');
        assert.equal((await summary(c,os)).financeiro,'liberado');
      }
    }
    const renewed=await create();
    await db.query("insert into orcamentos(ordem_servico_id,cliente_id,tecnico_id,status,data_validade) values($1,$2,$3,'enviado',now()-interval '1 day')",[renewed,c,p]);
    await db.query("insert into orcamentos(ordem_servico_id,cliente_id,tecnico_id,status,data_validade) values($1,$2,$3,'enviado',now()+interval '1 day')",[renewed,c,p]);
    assert.deepEqual((await db.query('select status from orcamentos where ordem_servico_id=$1 order by status',[renewed])).rows,[{status:'enviado'},{status:'expirado'}]);
    assert.deepEqual(await as(outside,'select * from contratacoes_os'),[]);
    assert.equal((await db.query("select has_function_privilege('authenticated','public.liquidacoes_pendentes_os(integer)','execute') as cliente,has_function_privilege('service_role','public.liquidacoes_pendentes_os(integer)','execute') as servidor")).rows[0].cliente,false);
  });
  await t.test('service documents are visible to the customer and assigned professional', async()=>{
    await db.exec(`create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(name text,bucket_id text);alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
    await migrate('documentos_privados_os');
    const id=await create(),file=id+'/relatorio-'+randomUUID()+'.pdf';
    await as(p,"insert into storage.objects values($1,'documentos-atendimento')",[file]);
    for(const who of [c,p])assert.deepEqual(await as(who,'select name from storage.objects'),[{name:file}]);
    assert.deepEqual(await as(outside,'select name from storage.objects'),[]);
  });
  await t.test('negotiated payment schedules and attendance', sub=>negotiatedPayments(sub,{db,migrate,as,step,summary,fee,c,p,outside}));
  await t.test('visits and returns reserve the entire selected interval for each professional', async () => {
    // Reproduce the company calendar index used in production with this isolated service fixture.
    const company = await readFile(new URL('20261207194917_assistencia_empresarial.sql',dir),'utf8');
    const companyIndex = company.slice(company.indexOf('create unique index os_reserva_visita_por_integrante'),company.indexOf('create function instalei_private.publicar_assistencia'));
    await db.exec('alter table ordens_servico add column integrante_id uuid;' + companyIndex);
    await migrate('duracao_visitas');
    const first=await create(), second=await create(), other=await create();
    const base = new Date(Date.now()+7*86400000);
    base.setUTCMinutes(0,0,0);
    const at = minutes => new Date(base.getTime()+minutes*60000).toISOString();
    const book = (id, version, time, duration, actor=p) =>
      as(actor,'select agendar_visita_os($1,$2,$3,$4,$5)',[id,version,'agendada',at(time),duration]);
    await assert.rejects(book(first,0,0,0));
    await assert.rejects(book(first,0,0,90,c));
    await book(first,0,0,90);
    await assert.rejects(book(second,0,1,15), err=>err.code==='23P01');
    await assert.rejects(book(second,0,-10,20), err=>err.code==='23P01');
    await book(second,0,90,20);
    await assert.rejects(book(first,1,0,91), err=>err.code==='23P01');
    await book(first,1,0,45);
    const [shortened] = await as(c,'select versao_etapa,duracao_visita_minutos from rastreio_os where id=$1',[first]);
    assert.deepEqual(shortened,{versao_etapa:2,duracao_visita_minutos:45});
    await assert.rejects(book(first,1,5,10), err=>err.code==='40001');
    await step(p,first,2,'agendada',null,at(5)); // Old call keeps the new duration.
    await db.query("update ordens_servico set integrante_id=$1 where id=$2",[randomUUID(),other]);
    await book(other,0,5,45); // Another person in the same organization's team may work in parallel.
    await step(p,other,1,'em_diagnostico');
    await step(p,other,2,'aguardando_pecas','Aguardando retorno da peça.');
    await db.query("update ordens_servico set integrante_id=null where id=$1",[other]);
    const ret = time=>as(p,'select agendar_visita_os($1,3,$2,$3,15)',[other,'retorno_agendado',at(time)]);
    await assert.rejects(ret(49),err=>err.code==='23P01');
    await ret(50);
    await step(c,first,3,'cancelada','Visita cancelada pelo cliente.');
    await book(second,1,5,45);
  });

});
