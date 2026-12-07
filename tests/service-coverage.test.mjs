import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {covers,travelText,orderCity,orderMapOrigin,stateAt,municipalityAt} from '../src/lib/service-coverage.ts';
import {distanceKm} from '../src/lib/service-location.ts';

const tech={cidade:'Joinville',estado:'SC',latitude:-26.30,longitude:-48.85};
const target={city:'Joinville',state:'SC',point:[tech.latitude,tech.longitude]};
const curitiba={city:'Curitiba',state:'PR',point:[-25.43,-49.27]};
test('coverage follows the service destination independently from travel pricing',()=>{
  assert.equal(covers(tech,target),true);
  assert.equal(covers(tech,curitiba),false);
  const south={...tech,cobertura_modo:'estados',cobertura_estados:['SC','RS','PR']};
  assert.equal(covers(south,curitiba),true);
  assert.equal(covers(south,{state:'SP'}),false);
  assert.equal(covers({...tech,cobertura_modo:'brasil'},{state:'AM'}),true);
  assert.equal(covers({...tech,cobertura_modo:'brasil'},{}),false);
  const radius={...tech,cobertura_modo:'raio',cobertura_raio_km:150,deslocamento_modo:'raio',deslocamento_gratis_km:20};
  assert.equal(covers(radius,curitiba),true);
  assert.match(travelText(radius,curitiba),/sob orçamento/);
  assert.match(travelText(radius,target),/gratuito no ponto/);
  assert.equal(covers({...radius,cobertura_raio_km:30},curitiba),false);
  assert.equal(covers({...radius,latitude:null},target),false);
  assert.equal(covers(radius,{state:'SC'}),false);
  assert.equal(covers({...radius,cobertura_raio_km:distanceKm(target.point,curitiba.point)},curitiba),true);
  assert.deepEqual(orderCity('Rua do teste, 40, Centro, Joinville/SC'),{city:'Joinville',state:'SC'});
  assert.deepEqual(orderMapOrigin('Rua 3, Ponto escolhido no mapa (-26.30000 / -48.85000), Joinville/SC').point,target.point);
  assert.equal(orderMapOrigin('Joinville/SC'),undefined);
  const polygon={type:'Polygon',coordinates:[[[-3,-3],[3,-3],[3,3],[-3,3],[-3,-3]],[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]]]};
  const cities={features:[{properties:{name:'A'},geometry:polygon}]};
  assert.equal(municipalityAt([2,2],cities),'A');
  assert.equal(municipalityAt([0,0],cities),undefined);
  assert.deepEqual(orderCity('Joinville, SC'),{city:'Joinville',state:'SC'});
});
test('point search identifies the UF and excludes locations outside Brazil',async()=>{
  const borders=JSON.parse(await readFile(new URL('../public/mapa/limites-estaduais.json',import.meta.url)));
  assert.equal(Object.keys(borders).length,27);
  for(const [point,uf] of [[target.point,'SC'],[curitiba.point,'PR'],[[-30.03,-51.23],'RS'],[[-15.79,-47.88],'DF'],[[-23.55,-46.63],'SP'],[[-34.6,-58.38],undefined],[[-27,-35],undefined]]) assert.equal(stateAt(point,borders),uf);
});
test('only owners publish coverage and validated radii require a published base',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`
    create schema auth; create schema instalei_private; create role anon; create role authenticated;
    grant usage on schema auth,instalei_private to anon,authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    create table tecnicos(id uuid primary key,ativo boolean,latitude numeric,longitude numeric);
    alter table tecnicos enable row level security;
    grant select, update(latitude,longitude) on tecnicos to authenticated;
    create policy own on tecnicos to authenticated using(id=auth.uid()) with check(id=auth.uid());
    create view tecnicos_public as select id from tecnicos where ativo;
    grant select on tecnicos_public to anon,authenticated;
    create function instalei_private.directory_scores() returns table(subject uuid,stars numeric,reviews_count bigint)
      language sql as $$select null::uuid,null::numeric,0::bigint where false$$;
    create table mapa_tecnicos_revisao(id int,revisao bigint); insert into mapa_tecnicos_revisao values(1,0);
    create view tecnicos_reputacao with(security_invoker=true) as select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count
      from tecnicos_public t left join instalei_private.directory_scores() s on s.subject=t.id;
    grant select on tecnicos_reputacao to anon,authenticated;
  `);
  const migrations=new URL('../supabase/migrations/',import.meta.url);
  const name=(await readdir(migrations)).find(s=>s.endsWith('_cobertura_tecnicos.sql'));
  await db.exec(await readFile(new URL(name,migrations),'utf8'));
  const [owner,other]=[randomUUID(),randomUUID()];
  await db.query('insert into tecnicos values($1,true,null,null),($2,false,1,2)',[owner,other]);
  const act=(id,sql,params=[])=>db.transaction(async tx=>{
    await tx.exec(id?'set local role authenticated':'set local role anon');
    if(id) await tx.query("select set_config('app.uid',$1,true)",[id]);
    return (await tx.query(sql,params)).rows;
  });
  const publish=(actor,id,mode,states,radius,travel,free)=>act(actor,'insert into cobertura_tecnicos values($1,$2,$3,$4,$5,$6)',[id,mode,states,radius,travel,free]);
  await assert.rejects(publish(other,owner,'brasil',[],null,'gratis',null));
  await assert.rejects(publish(owner,owner,'estados',[],null,'gratis',null));
  await assert.rejects(publish(owner,owner,'estados',['ZZ'],null,'gratis',null));
  await assert.rejects(publish(owner,owner,'raio',[],30,'raio',10),/Publique a base/);
  await act(owner,'update tecnicos set latitude=-26.3,longitude=-48.85 where id=$1',[owner]);
  await assert.rejects(publish(owner,owner,'raio',[],30,'raio',50));
  await publish(owner,owner,'raio',[],30,'raio',10);
  await publish(other,other,'brasil',[],null,'gratis',null);
  assert.equal((await act(null,'select * from cobertura_tecnicos')).length,1);
  assert.equal((await act(null,'select * from tecnicos_reputacao'))[0].deslocamento_gratis_km,10);
  await assert.rejects(act(owner,'update tecnicos set latitude=null where id=$1',[owner]),/Altere as regras/);
  assert.equal((await act(other,"update cobertura_tecnicos set deslocamento_modo='orcamento',deslocamento_gratis_km=null where tecnico_id=$1 returning *",[owner])).length,0);
  await act(owner,"update cobertura_tecnicos set cobertura_modo='brasil',cobertura_raio_km=null,deslocamento_modo='gratis',deslocamento_gratis_km=null where tecnico_id=$1",[owner]);
  await act(owner,'update tecnicos set latitude=null, longitude=null where id=$1',[owner]);
});
