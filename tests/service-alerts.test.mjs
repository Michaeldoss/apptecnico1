import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID, createHmac, webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {makeHandler} from '../supabase/functions/avisos-whatsapp/handler.mjs';

test('service alerts target the other participant; WhatsApp requires possession, consent and unread activity',async(t)=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema instalei_private;
    grant usage on schema auth,instalei_private to authenticated;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table auth.users(id uuid primary key);
    create table ordens_servico(id uuid primary key,cliente_id uuid,tecnico_id uuid);
    grant select on ordens_servico to authenticated;
    create table orcamentos(id uuid primary key,ordem_servico_id uuid,cliente_id uuid,tecnico_id uuid,status text);
    create table etapas_ordem_servico(ordem_id uuid,autor_id uuid,situacao text,versao int);
    create table mensagens_os(id uuid primary key,ordem_id uuid,autor_id uuid);
    create table leituras_mensagens_os(mensagem_id uuid,lida_em timestamptz default now());
  `);
  for(const name of ['20261203162420_avisos_do_atendimento','20261203163001_whatsapp_dos_avisos']){
    await db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  const [cliente,tecnico,outro,ordem,orcamento,msg1,msg2]=Array.from({length:7},randomUUID);
  await db.query('insert into auth.users values ($1),($2),($3)',[cliente,tecnico,outro]);
  await db.query('insert into ordens_servico values ($1,$2,$3)',[ordem,cliente,tecnico]);
  function as(user,sql,args=[]){return db.transaction(async tx=>{
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
    return (await tx.query(sql,args)).rows;
  });}
  const see=(user)=>as(user,'select id,evento from avisos_os order by criado_em');
  await db.query("insert into etapas_ordem_servico values ($1,$2,'tecnico_atribuido',0)",[ordem,cliente]);
  assert.deepEqual((await see(tecnico)).map(a=>a.evento),['tecnico_atribuido']);
  assert.equal((await db.query('select * from instalei_private.envios_wa')).rows.length,0);
  const activate=async (user,phone)=>{
    const [{v}]=await as(user,"select preferencia_avisos_wa('iniciar') v");
    assert.equal(v.final,null);
    await db.query('select confirmar_fone_avisos_wa($1,$2)',[phone,v.codigo]);
  };
  await activate(tecnico,'551100000001');
  await activate(cliente,'551100000002');
  await db.query("insert into orcamentos values ($1,$2,$3,$4,'rascunho')",[orcamento,ordem,cliente,tecnico]);
  assert.deepEqual(await see(cliente),[]);
  await db.exec("update orcamentos set status='enviado';update orcamentos set status='aprovado';update orcamentos set status='aprovado'");
  const alerts=await see(tecnico);
  assert.deepEqual(alerts.map(a=>a.evento),['tecnico_atribuido','orcamento_aprovado']);
  assert.deepEqual((await see(cliente)).map(a=>a.evento),['orcamento_enviado']);
  assert.deepEqual(await see(outro),[]);
  await as(outro,'select ler_aviso_os($1)',[alerts[1].id]);
  await assert.rejects(as(outro,'select * from reservar_avisos_wa()'));
  await assert.rejects(as(outro,'select * from instalei_private.vinculos_wa'));
  const take=async()=>(await db.query('select * from reservar_avisos_wa()')).rows;
  const jobs=await take();
  assert.equal(jobs.length,2);
  assert.deepEqual(jobs.find(r=>r.aviso===alerts[1].id),{aviso:alerts[1].id,fone:'551100000001',
    titulo:'O cliente aprovou o orçamento',caminho:'tecnico/avisos?abrir='+alerts[1].id});
  assert.deepEqual(await take(),[]);
  const id=alerts[1].id;
  for(const state of ['entregue','aceito','lido','falha'])
    await db.query('select resultado_aviso_wa($1,$2,$3,null)',[id,state,'wamid.fixture']);
  assert.equal((await db.query('select estado from instalei_private.envios_wa where aviso=$1',[id])).rows[0].estado,'lido');
  await db.query('insert into mensagens_os values($1,$2,$3),($4,$2,$3)',[msg1,ordem,cliente,msg2]);
  await db.exec("update instalei_private.envios_wa set disponivel_em=now()");
  assert.equal((await take()).length,1);
  await db.query('insert into leituras_mensagens_os(mensagem_id) values($1),($2)',[msg1,msg2]);
  assert.equal((await as(tecnico,"select count(*)::int n from avisos_os where evento='mensagem' and lido_em is null"))[0].n,0);
  await db.query("insert into etapas_ordem_servico values ($1,$2,'concluida',1)",[ordem,cliente]);
  await as(tecnico,"select preferencia_avisos_wa('desativar')");
  assert.deepEqual(await take(),[]);
  assert.equal((await see(tecnico)).at(-1).evento,'concluida');
});

test('signed webhook pairs a number; the worker sends only the approved template and handles uncertain acceptance',async()=>{
  if(!globalThis.crypto) Object.defineProperty(globalThis,'crypto',{value:webcrypto});
  const c={number:'551100000001',id:'1200',template:'aviso_instalei',version:'v25.0',secret:'fixture',verify:'setup',token:'fixture'};
  const id=randomUUID(), ticket=randomUUID(), calls=[], network=[];
  const rpc=async(name,args)=>{calls.push([name,args]); if(name==='consumir_despertador_wa')return args.p_chave===ticket;
    if(name==='reservar_avisos_wa')return [{aviso:id,titulo:'Novo chamado para você atender',fone:'551100000002',caminho:'tecnico/avisos?abrir='+id}];};
  const url='https://example.test/avisos-whatsapp';
  const handler=makeHandler(c,rpc,async(u,options)=>{network.push([u,JSON.parse(options.body)]);return Response.json({messages:[{id:'wamid.test'}]});});
  const post=(path,body,headers={})=>new Request(url+path,{method:'POST',body:JSON.stringify(body),headers});
  const value={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{
    metadata:{phone_number_id:c.id},messages:[{from:'551100000002',type:'text',text:{body:'ATIVAR INSTALEI '+id}}]
  }}]}]};
  assert.equal((await handler(post('',value))).status,403);
  const signature=createHmac('sha256',c.secret).update(JSON.stringify(value)).digest('hex');
  assert.equal((await handler(post('',value,{'x-hub-signature-256':'sha256='+signature}))).status,204);
  assert.deepEqual(calls.pop(),['confirmar_fone_avisos_wa',{p_fone:'551100000002',p_codigo:id}]);
  assert.equal((await handler(post('/despachar',{chave:randomUUID()}))).status,403);
  assert.equal(network.length,0);
  assert.equal((await handler(post('/despachar',{chave:ticket}))).status,204);
  const [endpoint,body]=network[0];
  assert.equal(endpoint,'https://graph.facebook.com/v25.0/1200/messages');
  assert.equal(body.template.components[1].parameters[0].text,'tecnico/avisos?abrir='+id);
  assert.equal(body.type,'template');assert.equal(calls.at(-1)[1].p_estado,'aceito');
  for (const [respond,expected] of [[()=>new Response(null,{status:429}),'limite'],[()=>{throw Error('timeout');},'incerto']]){
    await makeHandler(c,rpc,respond)(post('/despachar',{chave:ticket}));
    assert.equal(calls.at(-1)[1].p_estado,expected);
  }
  assert.deepEqual(await (await makeHandler({...c,token:''},rpc)(new Request(url+'/canal'))).json(),{numero:null});
});
