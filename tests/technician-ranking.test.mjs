import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {rankingFilters,meetsRanking,compareRanking,rankingViewportKey} from '../src/lib/technician-ranking.ts';

test('optional ranking combines preferences, requires real reviews, and keeps ties in proximity order',()=>{
  const f=rankingFilters(new URLSearchParams('nota=5&resposta=1h&inicio=24h'));
  const tech={stars:5,reviews_count:1,resposta_1h_pct:80,inicio_24h_pct:100};
  assert.equal(meetsRanking(tech,f),true);
  for(const change of [{stars:4.99},{reviews_count:0},{resposta_1h_pct:79},{inicio_24h_pct:null}]) assert.equal(meetsRanking({...tech,...change},f),false);
  const missing={stars:null,reviews_count:0};
  assert.equal(meetsRanking(missing,rankingFilters(new URLSearchParams())),true);
  assert.ok(compareRanking(tech,missing,'resposta')<0);
  assert.equal(compareRanking(tech,tech,'nota'),0);
  assert.ok(compareRanking({...tech,reviews_count:5},tech,'nota')<0);
  assert.equal(rankingViewportKey('cidade=Joinville&nota=5&resposta=1h&estado=SC&ordenar=inicio&inicio=24h'),'cidade=Joinville&estado=SC');
});

test('decimal ratings and a minimum review count are optional and require a real sample',()=>{
  const f=rankingFilters(new URLSearchParams('nota=4.7&min_avaliacoes=8'));
  assert.equal(meetsRanking({stars:4.75,reviews_count:8},f),true);
  assert.equal(meetsRanking({stars:5,reviews_count:7},f),false);
  assert.equal(meetsRanking({stars:4.69,reviews_count:30},f),false);
  assert.equal(rankingFilters(new URLSearchParams('min_avaliacoes=-8&nota=6')).minReviews,0);
});

test('published speed aggregates count each matured order once and suppress small samples independently',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;create schema instalei_private;grant usage on schema instalei_private to anon,authenticated;
    create table tecnicos(id uuid primary key,ativo boolean);
    create view tecnicos_public as select id from tecnicos where ativo; grant select on tecnicos_public to anon,authenticated;
    create table cobertura_tecnicos(tecnico_id uuid,cobertura_modo text,cobertura_estados text[],cobertura_raio_km integer);
    grant select on cobertura_tecnicos to anon,authenticated;
    create table instalei_private.reviews(subject uuid,role text,score integer,hidden boolean default false,sandbox boolean default false);
    create function instalei_private.directory_scores() returns table(subject uuid,stars numeric,reviews_count bigint) language sql as $$select null::uuid,null::numeric,0::bigint where false$$;
    create table ordens_servico(id integer,tecnico_id uuid,cliente_id uuid);
    create table mensagens_os(ordem_id integer,tecnico_id uuid,autor_id uuid,criada_em timestamptz);
    create table contratacoes_os(ordem_id integer,tecnico_id uuid,cliente_id uuid,aprovada_em timestamptz);
    create table etapas_ordem_servico(ordem_id integer,autor_id uuid,autor_tipo text,situacao text,registrado_em timestamptz);
    create view tecnicos_reputacao with(security_invoker=true) as
      select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count,c.cobertura_modo,c.cobertura_estados,c.cobertura_raio_km,
      null::text as deslocamento_modo,null::int as deslocamento_gratis_km from tecnicos_public t left join instalei_private.directory_scores() s on s.subject=t.id
      left join cobertura_tecnicos c on c.tecnico_id=t.id;
    grant select on tecnicos_reputacao to anon,authenticated;
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261207191200_ranking_atendimento_tecnicos.sql',import.meta.url),'utf8'));
  const [tech,other,...customers]=Array.from({length:7},()=>randomUUID());
  await db.query('insert into tecnicos values($1,true),($2,true)',[tech,other]);
  for(let i=0;i<5;i++){
    const customer=customers[i];
    await db.query('insert into ordens_servico values($1,$2,$3)',[i,tech,customer]);
    await db.query("insert into mensagens_os values($1,$2,$3,now()-interval '3 days'),($1,$2,$3,now()-interval '2 days')",[i,tech,customer]);
    if(i<4)await db.query("insert into mensagens_os values($1,$2,$2,now()-interval '3 days'+interval '55 minutes')",[i,tech]);
    await db.query("insert into contratacoes_os values($1,$2,$3,now()-interval '3 days')",[i,tech,customer]);
    if(i<3)await db.query("insert into etapas_ordem_servico values($1,$2,'tecnico','em_andamento',now()-interval '3 days'+interval '23 hours'),($1,$2,'tecnico','em_andamento',now()-interval '1 hour')",[i,tech]);
  }
  for(const [i,age] of [[6,'20 minutes'],[7,'91 days']]){
    await db.query('insert into ordens_servico values($1,$2,$3)',[i,tech,customers[0]]);
    await db.query("insert into mensagens_os values($1,$2,$3,now()-$4::interval),($1,$2,$3,now()-interval '10 minutes')",[i,tech,customers[0],age]);
    await db.query('insert into contratacoes_os values($1,$2,$3,now()-$4::interval)',[i,tech,customers[0],age]);
  }
  // A new message in an old conversation and a new order without a response must not be scored as fast.
  await db.query("insert into mensagens_os values(7,$1,$2,now()-interval '2 days'),(7,$1,$1,now()-interval '2 days'+interval '5 minutes')",[tech,customers[0]]);
  for(let i=10;i<14;i++)await db.query("insert into contratacoes_os values($1,$2,$3,now()-interval '4 days')",[i,other,customers[0]]);
  await db.query("insert into instalei_private.reviews(subject,role,score) select $1,'tecnico',5 from generate_series(1,20)",[tech]);
  await db.query("insert into instalei_private.reviews values($1,'tecnico',4,false,false),($1,'tecnico',1,true,false),($1,'tecnico',1,false,true)",[tech]);
  await db.exec('set role anon');
  const {rows}=await db.query('select * from tecnicos_reputacao');
  const measured=rows.find(r=>r.id===tech),low=rows.find(r=>r.id===other);
  assert.equal(measured.resposta_1h_pct,80);assert.equal(measured.resposta_amostra,5);
  assert.equal(measured.inicio_24h_pct,60);assert.equal(measured.inicio_amostra,5);
  assert.equal(measured.reviews_count,21);assert.ok(measured.stars<5 && measured.stars>4.95);
  assert.equal(low.inicio_24h_pct,null);assert.equal(low.inicio_amostra,null);
  assert.equal(low.resposta_1h_pct,null);
  await assert.rejects(db.query('select * from mensagens_os'),/permission denied/);
});
