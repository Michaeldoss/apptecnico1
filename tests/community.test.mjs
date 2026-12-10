import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';

test('community publishes media for all three roles and expires stories and comments together',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`create schema auth;create schema storage;create schema instalei_private;create role authenticated;create role anon;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.user',true),'')::uuid $$;
 create function public.instalei_account_role() returns text language sql stable as $$ select current_setting('app.role',true) $$;
 create table produtos(id uuid primary key,loja_id uuid,ativo boolean);
 create table lojas(id uuid,nome_empresa text,ativo boolean);create table tecnicos(id uuid,nome text,ativo boolean);create table clientes(id uuid,nome text);
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema storage,auth to anon,authenticated;
 grant insert,select,delete on storage.objects to authenticated;grant select on storage.objects to anon;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261208090000_comunidade.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261208100000_painel_comunidade.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261208110000_comunidade_videos_curtidas.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261208120000_comunidade_salvos.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261210130000_interacoes_previa.sql',import.meta.url),'utf8'));
 await db.exec('grant usage on schema instalei_private to authenticated');
 let previous;
 for(const [role,table] of [['cliente','clientes'],['tecnico','tecnicos'],['loja','lojas']]){
 const user=randomUUID(),post=randomUUID(),story=role==='loja';
 await db.exec('reset role');await db.query('insert into auth.users values ($1)',[user]);await db.query('insert into '+table+' values ($1,$2'+(table==='clientes'?'':',true')+')',[user,'Nome Teste']);
 await db.query("select set_config('app.user',$1,false),set_config('app.role',$2,false)",[user,role]);await db.exec('set role authenticated');
 const likeDemo="insert into comunidade_previa_curtidas(post) values('demo-loja')";
 if(previous){
   assert.equal((await db.query("delete from comunidade_previa_curtidas where autor=$1 returning post",[previous])).rows.length,0);
   assert.equal((await db.query("select nome from comunidade_previa_comentarios where autor=$1",[previous])).rows.length,1);
 }
 await db.exec(likeDemo);
 await assert.rejects(db.exec(likeDemo));
 await db.exec("insert into comunidade_previa_comentarios(post,texto) values('demo-loja','Teste público')");
 await db.exec("reset role;set role anon");
 assert.equal((await db.query("select * from comunidade_previa_curtidas where autor=$1",[user])).rows.length,1);
 assert.equal((await db.query("select nome from comunidade_previa_comentarios where autor=$1",[user])).rows[0].nome,role==='cliente'?'Nome':'Nome Teste');
 await assert.rejects(db.exec(likeDemo));
 await db.exec('reset role;set role authenticated');
 const upload=async f=>db.query("insert into storage.objects values ('comunidade',$1)",[user+'/'+post+'/'+f]);
 await upload('0.jpg');if(!story)await upload('1.mp4');
 const add=files=>db.query('insert into comunidade_posts(id,story,arquivos,legenda) values ($1,$2,$3,$4) returning nome,papel',[post,story,files,'Teste']);
 await assert.rejects(add(['9.png']));const result=await add(story?['0.jpg']:['0.jpg','1.mp4']);assert.equal(result.rows[0].papel,role);
 assert.equal((await db.query('select * from comunidade_salvos')).rows.length,0);
 const save=()=>db.query('insert into comunidade_salvos(chave,post) values($1,$2)',[post,post]);
 if(story)await assert.rejects(save());else await save();
 await db.query("insert into comunidade_salvos(chave) values('demo-loja')");
 assert.equal((await db.query("delete from comunidade_salvos where chave='demo-loja' returning chave")).rows.length,1);
 const clips=await db.query('select arquivo from comunidade_videos where id=$1',[post]);
 assert.deepEqual(clips.rows,story?[]:[{arquivo:'1.mp4'}]);
 await db.query('insert into comunidade_curtidas(post) values($1)',[post]);
 await assert.rejects(db.query('insert into comunidade_curtidas(post) values($1)',[post]));
 const removed=await db.query('delete from comunidade_curtidas where post=$1 and autor=$2 returning post',[post,user]);
 assert.equal(removed.rows.length,1);
 if(previous){
   await db.query('insert into comunidade_seguidos(perfil) values ($1)',[previous]);
   assert.equal((await db.query('select * from comunidade_seguindo')).rows.length,1);
   await assert.rejects(db.query('insert into comunidade_seguidos(perfil) values ($1)',[user]));
 }
 assert.equal((await db.query('select * from preferencias_comunidade')).rows.length,0);
 await db.query('insert into preferencias_comunidade(exibir) values(false)');
 assert.equal((await db.query('select count(*)::int as n from comunidade_posts where autor=$1',[user])).rows[0].n,1);
 const counts=(await db.query('select meus_numeros_comunidade() as n')).rows[0].n;
 assert.equal(counts.posts,story?0:1);
 assert.equal(counts.seguindo,previous?1:0);
 if(previous)await assert.rejects(db.query('insert into preferencias_comunidade(usuario,exibir) values($1,true)',[previous]));
 await db.query('update preferencias_comunidade set exibir=true');
 previous=user;
 await db.query("insert into comunidade_comentarios(post,texto) values ($1,'Comentário')",[post]);
 await db.exec('reset role;set role anon');assert.equal((await db.query('select id from comunidade_posts where id=$1',[post])).rows.length,1);
 await assert.rejects(db.query("insert into comunidade_comentarios(post,texto) values ($1,'Sem conta')",[post]));
 if(story){await db.exec('reset role');await db.query("update comunidade_posts set criado=now()-interval '25 hours' where id=$1",[post]);await db.exec('set role anon');assert.equal((await db.query('select id from comunidade_posts where id=$1',[post])).rows.length,0);assert.equal((await db.query('select id from comunidade_comentarios where post=$1',[post])).rows.length,0);}
 }
 }finally{await db.close();}
});
