import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = name => readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
const accountMigration = '20261207170000_cadastro_confirmado_por_identidade.sql';
const verificationMigration = '20261207170100_verificacao_documental.sql';
const guardMigration = '20261207170200_ativar_verificacao_nas_operacoes.sql';

test('email confirmation creates exactly the chosen profile, even with conflicting historical contacts', async t => {
  const db=new PGlite(); t.after(()=>db.close());
  await db.exec(`
    create schema auth; create role authenticated; create role anon;
    create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table usuarios(id uuid primary key,email text unique,nome text,tipo_usuario text);
    create table clientes(id uuid primary key,email text unique,nome text,telefone text,cpf_cnpj text,cep text,endereco text,numero text,complemento text,bairro text,cidade text,estado text);
    create table tecnicos(like clientes including all, especialidades text[],experiencia_anos int);
    create table lojas(id uuid primary key,email text unique,nome_empresa text,nome_contato text,telefone text,cnpj text,cep text,endereco text,numero text,complemento text,bairro text,cidade text,estado text,descricao text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
  `);
  const original=await migration('20261201131730_provision_instalei_accounts.sql');
  await db.exec(original.slice(0,original.indexOf('-- Repair only')));
  await db.exec('create trigger signup after insert on auth.users for each row execute function public.handle_new_user()');
  await db.exec(await migration(accountMigration));
  for (const [type,table,kind] of [['customer','clientes','cliente'],['technician','tecnicos','tecnico'],['company','lojas','company']]) {
    const old=randomUUID(),id=randomUUID(),email=type+'@example.invalid';
    await db.query("insert into usuarios values($1,$2,'Histórico',$3)",[old,email,kind]);
    await db.query('insert into '+table+'(id,email) values($1,$2)',[old,email]);
    await db.query('insert into auth.users values($1,$2,null,$3)',[id,email,JSON.stringify({user_type:type,nome:'Conta nova'})]);
    assert.equal((await db.query('select id from usuarios where id=$1',[id])).rows.length,0);
    await db.query('update auth.users set email_confirmed_at=now() where id=$1',[id]);
    await db.query("select set_config('app.uid',$1,false)",[id]);
    await db.query('select create_user_profile($1,$2)',[type,'{}']);
    assert.equal((await db.query('select id from '+table+' where email=$1',[email])).rows.length,2);
    assert.equal((await db.query('select nome,tipo_usuario from usuarios where id=$1',[id])).rows[0].tipo_usuario,kind);
    const others=['clientes','tecnicos','lojas'].filter(x=>x!==table);
    for(const other of others) assert.equal((await db.query('select id from '+other+' where id=$1',[id])).rows.length,0);
  }
  const google=randomUUID();
  await db.query('insert into auth.users values($1,$2,now(),$3)',[google,'oauth@example.invalid','{}']);
  await db.query("select set_config('app.uid',$1,false)",[google]);
  await db.query("select create_user_profile('technician','{}')");
  assert.equal((await db.query('select id from tecnicos where id=$1',[google])).rows.length,1);
});

test('PF and PJ submissions, private evidence, independent review, resubmission and transaction gates', async t=>{
  const db=new PGlite(); t.after(()=>db.close());
  await db.exec(`
    create schema auth;create schema instalei_private;create schema instalei_commerce;create schema cron;
    create role anon;create role authenticated;
    create function cron.schedule(text,text,text) returns int language sql as $$ select 1 $$;
    create table auth.users(id uuid primary key,perfil text,created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
    create function public.instalei_account_role() returns text language sql stable as $$ select perfil from auth.users where id=auth.uid() $$;
    create table public.lojas(id uuid primary key,verificado boolean default false,nome_empresa text,nome_contato text,cnpj text,telefone text,endereco text,numero text,cep text,cidade text,estado text);
    create table public.tecnicos(id uuid primary key,verificado boolean default false,nome text,cpf_cnpj text,telefone text,endereco text,numero text,cep text,cidade text,estado text);
    create table public.clientes(like public.tecnicos including all,empresa text);
    create table public.produtos(loja_id uuid,ativo boolean);
    create table public.orcamentos(tecnico_id uuid);
    create table public.contratacoes_os(cliente_id uuid,tecnico_id uuid);
    create table public.marketplace_requests(buyer_id uuid,shop_id uuid,id uuid default gen_random_uuid());
    create table instalei_commerce.orders(buyer uuid,shop_id uuid,id uuid default gen_random_uuid());
    create schema vault; create table vault.secrets(id uuid primary key default gen_random_uuid(),secret text);
    create function vault.create_secret(text) returns uuid language sql as $$insert into vault.secrets(secret) values($1) returning id$$;
    create function vault.update_secret(uuid,text) returns void language sql as $$update vault.secrets set secret=$2 where id=$1$$;
    create schema storage; create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(name text,bucket_id text);
    alter table storage.objects enable row level security;
    create policy "Responsável anexa documentos da OS" on storage.objects for insert to authenticated with check(false);
    create table public.ordens_servico(id uuid,tecnico_id uuid,cliente_id uuid);
    grant usage on schema storage,auth to authenticated; grant select,insert on storage.objects to authenticated;
    grant select on public.ordens_servico to authenticated;

  `);
  await db.exec(await migration(verificationMigration));await db.exec(await migration(guardMigration));
  for (const file of ['20261207180000_perfis_e_pontos.sql','20261207180100_conta_recebimento.sql','20261207180200_documentos_dos_pedidos.sql','20261207180300_xml_de_nota_fiscal.sql']) await db.exec(await migration(file));
  const buyer=randomUUID(),tech=randomUUID(),shop=randomUUID(),reviewer=randomUUID();
  const as=id=>db.query("select set_config('app.uid',$1,false)",[id]);
  const status=async()=> (await db.query('select cadastro_verificacao() s')).rows[0].s;
  const file=Buffer.from('%PDF-1.4 test file').toString('base64');
  for(const [id,role] of [[buyer,'cliente'],[tech,'tecnico'],[shop,'loja'],[reviewer,'loja']]) {
    await db.query('insert into auth.users(id,perfil) values($1,$2)',[id,role]);
  }
  await db.query('insert into instalei_private.revisores_cadastro values($1)',[reviewer]);
  await db.query('insert into tecnicos(id) values($1)',[tech]);await db.query('insert into lojas(id) values($1)',[shop]);
  await db.query('insert into clientes(id) values($1)',[buyer]);
  for (const table of ['clientes','tecnicos','lojas']) {
    await db.exec("update "+table+" set telefone='4700000000',cep='00000000',endereco='Rua de teste',numero='S/N',cidade='Joinville',estado='SC'");
  }
  await as(buyer);
  assert.equal((await status()).exigida,true);
  await assert.rejects(db.query('select fila_verificacao()'),/restrito/);
  await assert.rejects(db.query('insert into marketplace_requests values($1,$2)',[buyer,shop]),/pendente/);
  await assert.rejects(db.query('insert into instalei_commerce.orders values($1,$2)',[buyer,shop]),/pendente/);
  await assert.rejects(db.query('insert into produtos values($1,true)',[shop]),/pendente/);
  await assert.rejects(db.query('insert into orcamentos values($1)',[tech]),/pendente/);
  await assert.rejects(db.query('insert into contratacoes_os values($1,$2)',[buyer,tech]),/pendente/);
  assert.equal((await db.query("select instalei_private.documento_valido('PJ','12ABC34501DE35') ok")).rows[0].ok,true);
  for (const [id,person,cats] of [[buyer,'PF',['identidade','endereco']],[tech,'PF',['identidade','endereco']],[shop,'PJ',['identidade','endereco','empresa','constitutivo','representacao']]]) {
    await as(id);
    const fields={nome:'Titular fictício',pessoa:person,documento:person==='PF'?'529.982.247-25':'12.ABC.345/01DE-35',constituicao:'sociedade',vinculo:'procurador',cpf_responsavel:'52998224725',responsavel:person==='PJ'?'Representante fictício':'',atividade:'Manutenção',registro:id===tech?'Registro de teste':''};
    if(id===shop) await assert.rejects(db.query('select salvar_identificacao($1,0)',[JSON.stringify({...fields,pessoa:'PF'})]),/CNPJ/);
    await db.query('select salvar_identificacao($1,0)',[JSON.stringify(fields)]);
    let version=(await status()).ficha.versao;
    await assert.rejects(db.query('select encaminhar_cadastro($1,false)',[version]),/obrigatórios/);
    for(const cat of cats) await db.query('select anexar_prova_cadastro($1,$2,$3)',[cat,file,version++]);
    await db.query('select encaminhar_cadastro($1,false)',[version++]);
    assert.equal((await status()).ficha.estado,'analise');
    await as(reviewer);
    const others=(await db.query('select fila_verificacao() q')).rows[0].q;
    assert(others.some(v=>v.conta===id));assert(others.every(v=>v.conta!==reviewer));
    await assert.rejects(db.query('select decidir_verificacao($1,$2,true,$3)',[id,version,'Conferido']),/comprovantes/);
    if (id===tech) {
      await db.query('select decidir_verificacao($1,$2,false,$3)',[id,version++,'Enviar cópia mais legível.']);
      await as(id);
      assert.equal((await status()).ficha.estado,'ajustes');
      await db.query('select anexar_prova_cadastro($1,$2,$3)',['identidade',file,version++]);
      await db.query('select encaminhar_cadastro($1,false)',[version++]);
      await as(reviewer);
    }
    for(const cat of cats) assert.equal((await db.query('select ler_prova_cadastro($1,$2,$3) f',[id,cat,version])).rows[0].f.formato,'pdf');
    await db.query('select decidir_verificacao($1,$2,true,$3)',[id,version,'Titularidade conferida.']);
    await as(id); assert.equal((await status()).ficha.estado,'aprovado'); assert.deepEqual((await status()).arquivos,[]);
    assert.equal((await status()).ficha.pontos,70);
    if(id===tech) {
      version=(await status()).ficha.versao;
      await assert.rejects(db.query('select anexar_prova_cadastro($1,$2,$3)',['selfie',file,version]),/JPG/);
      await db.query('select anexar_prova_cadastro($1,$2,$3)',['selfie',Buffer.from('89504e470d0a1a0a','hex').toString('base64'),version++]);
      await db.query('select anexar_prova_cadastro($1,$2,$3)',['qualificacao',file,version++]);
      await db.query('select encaminhar_cadastro($1,false)',[version++]);
      assert.equal((await status()).ficha.pontos,70);
      await as(reviewer);
      for(const cat of ['selfie','qualificacao']) await db.query('select ler_prova_cadastro($1,$2,$3)',[tech,cat,version]);
      await db.query("select decidir_documentos($1,$2,true,'Complementos conferidos.',array['selfie','qualificacao'])",[tech,version]);
      await as(tech);assert.equal((await status()).ficha.pontos,100);assert.deepEqual((await status()).arquivos,[]);
    }
  }
  await db.query('insert into produtos values($1,true)',[shop]);
  await db.query('insert into contratacoes_os values($1,$2)',[buyer,tech]);
  await db.query('insert into marketplace_requests values($1,$2)',[buyer,shop]);
  await db.query('insert into instalei_commerce.orders values($1,$2)',[buyer,shop]);
  await db.query('insert into orcamentos values($1)',[tech]);
  await as(shop);
  const bank={banco:'001',agencia:'0001',conta:'12345-6',tipo:'corrente',titular_documento:'12ABC34501DE35'};
  await assert.rejects(db.query('select alterar_conta_recebimento($1,null)',[JSON.stringify({...bank,titular_documento:'OUTRO'})]),/titularidade/);
  await db.query('select alterar_conta_recebimento($1,null)',[JSON.stringify(bank)]);
  const summary=(await db.query('select conta_recebimento() s')).rows[0].s;
  assert.equal(summary.conta.final,'3456');assert.equal(JSON.stringify(summary).includes('12345-6'),false);
  await as(buyer);assert.equal((await db.query('select conta_recebimento() s')).rows[0].s.conta,null);
  await as(shop);await db.query('select alterar_conta_recebimento(null,$1)',[summary.conta.versao]);
  assert.equal((await db.query('select count(*)::int n from vault.secrets')).rows[0].n,0);
  for(const [context,table] of [['marketplace','public.marketplace_requests'],['loja','instalei_commerce.orders']]){
    const [{id}]=(await db.query('select id from '+table+' limit 1')).rows;
    const path=context+'/'+id+'/nf-'+randomUUID()+'.pdf';
    await as(shop); await db.exec('set role authenticated');
    await db.query("insert into storage.objects values($1,'documentos-pedido')",[path]);
    await db.query("insert into storage.objects values($1,'documentos-pedido')",[path.replace('.pdf','.xml')]);
    await assert.rejects(db.query("insert into storage.objects values($1,'documentos-pedido')",[path.replace('/nf-','/orcamento-').replace('.pdf','.xml')]),/policy/);
    await db.exec('reset role');await as(buyer);await db.exec('set role authenticated');
    assert.equal((await db.query('select name from storage.objects where name=$1',[path])).rows.length,1);
    await assert.rejects(db.query("insert into storage.objects values($1,'documentos-pedido')",[path]),/policy/);
    await db.exec('reset role');await as(tech);await db.exec('set role authenticated');
    assert.equal((await db.query('select name from storage.objects where name=$1',[path])).rows.length,0);
    await db.exec('reset role');
  }
  await as(tech); await db.query('select encaminhar_cadastro($1,true)',[(await status()).ficha.versao]);
  assert.equal((await db.query('select verificado from tecnicos where id=$1',[tech])).rows[0].verificado,false);
  await assert.rejects(db.query('insert into orcamentos values($1)',[tech]),/pendente/);
  await db.query("update lojas set nome_empresa='Outro nome' where id=$1",[shop]);
  await as(shop); assert.equal((await status()).ficha.estado,'ajustes');
  await assert.rejects(db.query('insert into produtos values($1,true)',[shop]),/pendente/);
  await as(reviewer);await assert.rejects(db.query('select decidir_verificacao($1,1,true,$2)',[reviewer,'Conferido']),/independente/);
  await db.exec('set role authenticated');
  await assert.rejects(db.exec('select conteudo from instalei_private.provas_cadastro'),/permission denied/);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.exec('select cadastro_verificacao()'),/permission denied/);
});
