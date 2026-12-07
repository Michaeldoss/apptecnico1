import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const dir=new URL('../supabase/migrations/',import.meta.url);
const migration=async suffix=>readFile(new URL((await readdir(dir)).find(n=>n.endsWith('_'+suffix+'.sql')),dir),'utf8');
test('store service keeps its primary role and reputation, limits personnel access and schedules each person independently',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create role anon;create role authenticated;create schema auth;create schema instalei_private;create schema instalei_commerce;
    grant usage on schema auth,instalei_private to authenticated,anon;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    create table auth.users(id uuid primary key,created_at timestamptz default now(),email text,email_confirmed_at timestamptz);
    create table usuarios(id uuid primary key,email text,nome text,tipo_usuario text,ativo boolean default true);
    create table admins(id uuid primary key,ativo boolean);create table user_roles(user_id uuid,role text);
    create function public.has_role(u uuid,r text) returns boolean language sql stable as $$select false$$;
    create table lojas(id uuid primary key,nome_empresa text,ativo boolean default true,email text,telefone text,cidade text,estado text,logo_url text,verificado boolean,
      nome_contato text,cnpj text,cep text,endereco text,numero text,complemento text,bairro text,descricao text,created_at timestamptz default now());
    create table tecnicos(id uuid primary key,nome text not null,ativo boolean default true,email text not null,telefone text,cidade text,estado text,foto_perfil_url text,
      verificado boolean,especialidades text[],created_at timestamptz default now());
    create table clientes(id uuid primary key,nome text,ativo boolean default true,cidade text,estado text,empresa text,foto_perfil_url text);
    create view tecnicos_public as select id,nome,ativo from tecnicos where ativo;
    grant select on tecnicos_public to anon,authenticated;grant select on usuarios,user_roles,admins,lojas,tecnicos,clientes to authenticated;
    create table ordens_servico(id uuid primary key,cliente_id uuid,tecnico_id uuid,status text,aceite_final_em timestamptz,data_agendada timestamptz,versao_etapa int default 0);
    create unique index os_reserva_visita_e_retorno on ordens_servico(tecnico_id,data_agendada);
    create table etapas_ordem_servico(ordem_id uuid,autor_id uuid,situacao text,versao int,autor_tipo text,relato text);
    create table instalei_commerce.orders(id uuid,buyer uuid,shop_id uuid,stage text,payment_id text);
    create table marketplace_requests(id uuid,buyer_id uuid,shop_id uuid);
    create table market_checkout_details(request_id uuid,buyer_id uuid,shop_id uuid,delivery_recorded_at timestamptz,delivery_state text,method text);
    create table public.cobertura_tecnicos(tecnico_id uuid,cobertura_modo text,cobertura_estados text[],cobertura_raio_km integer);
    grant select on public.cobertura_tecnicos to anon,authenticated;
    create function instalei_private.desempenho_diretorio() returns table(tecnico uuid,resposta_1h_pct numeric,resposta_amostra integer,inicio_24h_pct numeric,inicio_amostra integer)
      language sql as $$select null::uuid,null::numeric,0,null::numeric,0 where false$$;
    create table instalei_private.verificacoes(conta uuid primary key,perfil text,estado text,complementos_aprovados text[]);
  `);
  const roleFn='create or replace function public.instalei_account_role()';
  await db.exec(roleFn+(await migration('provision_instalei_accounts')).split(roleFn)[1].split('alter policy')[0]);
  for(const name of ['perfis_e_avaliacoes','aparencia_da_vitrine','network_profile_credentials','assign_order_technician','assistencia_empresarial'])await db.exec(await migration(name));
  const [shop,rival,buyer,employee1,employee2,foreignMember,first,second,third]=Array.from({length:9},()=>randomUUID());
  for(const [id,kind] of [[shop,'company'],[rival,'company'],[buyer,'cliente']]){
    const email=id+'@example.invalid';
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email]);
    await db.query("insert into usuarios(id,email,nome,tipo_usuario) values($1,$2,'Teste',$3)",[id,email,kind]);
    if(kind==='company')await db.query("insert into lojas(id,email,nome_empresa,cidade,estado) values($1,$2,'Oficina teste','Joinville','SC')",[id,email]);
    else await db.query("insert into clientes(id,nome) values($1,'Comprador')",[id]);
  }
  const as=(actor,sql,args=[])=>db.transaction(async tx=>{
    await tx.exec('set local role '+(actor?'authenticated':'anon'));
    await tx.query("select set_config('app.uid',$1,true)",[actor??'']);
    return (await tx.query(sql,args)).rows[0]?.r;
  });
  const publish=(id,flag)=>as(id,'select publicar_assistencia($1)',[flag]);
  const roster=(actor,id=shop)=>as(actor,'select equipe_da_loja($1) r',[id]);
  const member=(actor,id,name,publicCard=false,version=0,active=true)=>as(actor,'select salvar_integrante($1,$2,$3)',[id,version,{nome:name,visivel:publicCard,ativo:active,especialidade:'DTF'}]);
  const pick=(actor,order,who,prev=null)=>as(actor,'select escalar_integrante($1,$2,$3)',[order,who,prev]);
  const assigned=(actor,order)=>as(actor,'select responsavel_da_visita($1) r',[order]);
  const social=(role)=>as(null,'select social_profile($1,$2,0) r',[role,shop]);
  assert.equal(await roster(shop),null);
  await assert.rejects(publish(null,true));await assert.rejects(publish(buyer,true));
  await publish(shop,true);await publish(shop,true);await publish(rival,true);
  assert.equal(await as(shop,'select instalei_account_role() r'),'loja');
  await db.query("select instalei_private.provision($1,$2,'company','{}')",[shop,shop+'@example.invalid']);
  assert.equal(await as(null,'select empresarial r from tecnicos_reputacao where id=$1',[shop]),true);
  assert.equal((await social('tecnico')).name,'Oficina teste');
  await member(shop,employee1,'Jonathan');await member(shop,employee2,'Guilherme',true);await member(rival,foreignMember,'Outra loja',true);
  assert.equal((await roster(shop)).membros.length,2);assert.deepEqual((await roster(null)).membros.map(m=>m.nome),['Guilherme']);
  assert.deepEqual((await social('tecnico')).equipe.map(m=>m.nome),['Guilherme']);
  assert.equal((await as(null,'select storefront_profile($1,0) r',[shop])).oferece_assistencia,true);
  await assert.rejects(member(rival,employee1,'Editou',true,1));await assert.rejects(member(shop,employee1,'Desatualizado',true,0));
  for(const order of [first,second,third]){
    await db.query("insert into ordens_servico(id,cliente_id,status) values($1,$2,'aberta')",[order,buyer]);
    await as(buyer,'select atribuir_tecnico_os($1,$2)',[order,shop]);
  }
  await assert.rejects(pick(rival,first,foreignMember));await assert.rejects(pick(shop,first,foreignMember));
  await pick(shop,first,employee1);await pick(shop,second,employee2);
  assert.equal((await assigned(buyer,first)).nome,'Jonathan');assert.equal(await assigned(rival,first),null);
  await assert.rejects(pick(shop,first,employee2));await assert.rejects(pick(buyer,first,null,employee1));
  await db.query("update ordens_servico set status='agendada',data_agendada='2027-01-20 14:00Z' where id in($1,$2)",[first,second]);
  await pick(shop,third,employee1);
  await assert.rejects(db.query("update ordens_servico set status='agendada',data_agendada='2027-01-20 14:00Z' where id=$1",[third]),/unique/);
  await assert.rejects(pick(shop,first,employee2,employee1),/reservado/);
  await member(shop,employee1,'Jonathan',false,1,false);
  assert.equal((await assigned(buyer,first)).nome,'Jonathan');
  await pick(shop,third,null,employee1);await assert.rejects(pick(shop,third,employee1),/ativo/);
  await db.query("update ordens_servico set status='concluida',aceite_final_em=now() where id=$1",[first]);
  await db.query("insert into etapas_ordem_servico(ordem_id,autor_id,situacao) values($1,$2,'concluida'),($1,$3,'aguardando_aceite')",[first,buyer,shop]);
  await as(buyer,"select review_submit('servico',$1,5,'Boa assistência')",[first]);
  assert.equal((await social('tecnico')).count,1);assert.equal((await social('loja')).count,0);
  await assert.rejects(pick(shop,first,null,employee1));
  await publish(shop,false);assert.equal(await roster(null),null);assert.equal(await social('tecnico'),null);
  assert.equal((await assigned(shop,second)).nome,'Guilherme');assert.equal(await as(shop,'select minha_assistencia() r'),true);
  await publish(shop,true);assert.equal((await social('tecnico')).mean,5);
  await db.query("update lojas set nome_empresa='Oficina renovada',cidade='Blumenau' where id=$1",[shop]);
  assert.equal((await social('tecnico')).city,'Blumenau');assert.equal((await social('tecnico')).name,'Oficina renovada');
  await db.query("update lojas set ativo=false where id=$1",[shop]);assert.equal(await social('tecnico'),null);
});
