import test from 'node:test';
import assert from 'node:assert/strict';
import { servicePoint, summarizeVisits, withinArea } from '../src/lib/service-location.ts';

test('only valid published coordinates become pins, including points on an axis', () => {
  for (const [lat, lng] of [
    [null, null],
    [0, 0],
    [91, 12],
    [4, -181],
    [NaN, 4],
  ])
    assert.equal(servicePoint(lat, lng), null);
  assert.deepEqual(servicePoint(0, -48), [0, -48]);
  assert.deepEqual(servicePoint('-26.30000', '-48.84000'), [-26.3, -48.84]);
  assert.equal(servicePoint(' ', '-48.84'), null);
});
test('panning limits results to the visible area, including a wrapped longitude', () => {
  const area = { north: -25, south: -27, west: -49, east: -48 };
  assert.equal(withinArea([-26.3, -48.85], area), true);
  assert.equal(withinArea([-23.5, -46.63], area), false);
  assert.equal(withinArea([0, -179], { south: -5, north: 5, west: 175, east: 185 }), true);
});
test('repeat visits show one technician and the most recent recorded date', () => {
  const rows = [
    { tecnico_id: 'a', created_at: '2026-04-10', updated_at: '2026-05-03', data_conclusao: null },
    { tecnico_id: 'b', created_at: '2026-02-10', updated_at: null, data_conclusao: null },
    { tecnico_id: 'a', created_at: '2026-01-01', updated_at: '2026-06-18', data_conclusao: '2026-04-20' },
    { tecnico_id: null, created_at: '2026-06-01', updated_at: null, data_conclusao: null },
  ];
  assert.deepEqual(
    [...summarizeVisits(rows)],
    [
      ['a', { count: 2, last: '2026-05-03' }],
      ['b', { count: 1, last: '2026-02-10' }],
    ],
  );
});

import { cityKey, distanceKm } from '../src/lib/service-location.ts';
test('municipal fallback is state-specific and distance orders nearby bases', async () => {
  const {readFile} = await import('node:fs/promises');
  const sc = JSON.parse(await readFile(new URL('../public/mapa/SC.json', import.meta.url), 'utf8'));
  const joinville = sc[cityKey(' Joinville ')];
  const jaragua = sc[cityKey('Jaraguá do Sul')];
  const saoJose = sc[cityKey('São José')];
  assert.ok(joinville && jaragua && saoJose);
  assert.equal(distanceKm(joinville, joinville), 0);
  assert.ok(distanceKm(joinville, jaragua) < distanceKm(joinville, saoJose));
  assert.ok(distanceKm([0,179.9],[0,-179.9]) < 23);
});

import { cityCandidates, nearbyTechnicians, parseCityRegion } from '../src/lib/service-location.ts';

test('a municipality or a resolved CEP provides a regional origin independently of technician locations', () => {
  const reference = {SC:{joinville:[-26.30,-48.85],bomjesus:[-26.7,-52.4]},RS:{bomjesus:[-28.7,-50.4]}};
  assert.deepEqual(parseCityRegion(' Joinville / sc '),{city:'Joinville',state:'SC'});
  assert.deepEqual(parseCityRegion('Não-Me-Toque'),{city:'Não-Me-Toque',state:''});
  assert.equal(cityCandidates(reference,'Joinville','').length,1);
  assert.deepEqual(cityCandidates(reference,'Bom Jesus','').map(c=>c.state),['SC','RS']);
  assert.equal(cityCandidates(reference,'Bom Jesus','RS')[0].state,'RS');
  assert.deepEqual(cityCandidates(reference,'Outra cidade','SC'),[]);
});

test('ranks neighbouring municipalities and explicit bases without inventing coordinates', () => {
  const catalog = {SC:{joinville:[-26.30,-48.85],araquari:[-26.37,-48.72]}};
  const tech=(nome,cidade,latitude=null,longitude=null)=>({nome,cidade,latitude,longitude,estado:'SC'});
  const rows=nearbyTechnicians([tech('Sem base',null),tech('Vizinho','Araquari'),tech('Base local',null,-26.30,-48.85)],catalog,
    {point:catalog.SC.joinville,label:'Joinville',kind:'city'});
  assert.deepEqual(rows.map(r=>r.tech.nome),['Base local','Vizinho','Sem base']);
  assert.equal(rows[0].distance,0);
  assert.equal(rows[1].regional,true);
  assert.ok(rows[1].distance>0 && rows[1].distance<30);
  assert.equal(rows[2].point,null);
  assert.equal(rows[2].distance,null);
});

import { homeDirectoryParams, directoryFilters, openVisit, previousVisit, resultsFor, serviceRequestUrl } from '../src/lib/directory-visit.ts';

test('expanding and returning keep the active search, pin and viewport in distinct history entries', () => {
  const query = directoryFilters(new URLSearchParams('equipamento=eco-solvent&cidade=Joinville'));
  assert.equal(query, directoryFilters(new URLSearchParams('cidade=Joinville&equipamento=eco-solvent')));
  const home = openVisit('home',query);
  home.viewport = {center:[-26.31,-48.86],zoom:12};
  home.origin = {kind:'device',point:[-26.32,-48.87],label:'Sua localização'};
  home.pin = 'pin-a';
  const expanded = openVisit('directory',query,home);
  assert.deepEqual(expanded,home);
  expanded.viewport = {center:[-26.37,-48.72],zoom:13};
  assert.equal(previousVisit('home').viewport.zoom,12);
  assert.equal(openVisit('return',query,expanded).viewport.zoom,13);
  assert.equal(query.includes('-26'),false);
});

test('home keeps the location and machine when returning from the directory',()=>{
  const params=homeDirectoryParams('cidade=Joinville&equipamento=eco-solvent&estado=SC&aba=avaliacoes&nome=Ana&nota=5&resposta=1h&min_avaliacoes=10');
  assert.equal(directoryFilters(params),'cidade=Joinville&equipamento=eco-solvent&estado=SC');
});

test('request from a technician profile keeps the service destination and equipment, independent of the profile tab', () => {
  const search = new URLSearchParams({cidade:'Joinville', estado:'SC', equipamento:'eco-solvent', aba:'avaliacoes', tecnico:'outro', tipo:'visita'});
  const url = new URL(serviceRequestUrl('tecnico-escolhido', 'orcamento', search), 'https://instalei.example');
  assert.equal(url.pathname, '/cliente/solicitar-servico');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    tecnico:'tecnico-escolhido', tipo:'orcamento', cidade:'Joinville', estado:'SC', equipamento:'eco-solvent',
  });
  assert.equal(search.get('aba'), 'avaliacoes');
  assert.equal(serviceRequestUrl('A', 'orcamento', new URLSearchParams()), '/cliente/solicitar-servico?tecnico=A&tipo=orcamento');
});

test('changing the submitted city discards the previous zoom, pin and geographic origin', () => {
  const previous = openVisit('draft','cidade=Joinville');
  previous.viewport = {center:[-26.3,-48.84],zoom:14};
  previous.pin = 'old';
  previous.origin = {kind:'map',point:[-26.3,-48.84],label:'Centro escolhido no mapa'};
  assert.deepEqual(openVisit('draft','cidade=Araquari',previous),{filters:'cidade=Araquari'});
});

test('changing machine preserves the chosen location without carrying a mismatched technician forward',()=>{
  const previous=openVisit('machine','cidade=Joinville&equipamento=dtf-textile&estado=SC');
  previous.origin={kind:'device',point:[-26.30,-48.85],label:'Sua localização'};
  previous.pin='textile';
  previous.viewport={center:[-26.3,-48.8],zoom:12};
  const filtered=openVisit('machine','cidade=Joinville&equipamento=dtf-uv&estado=SC');
  assert.deepEqual(filtered,{filters:'cidade=Joinville&equipamento=dtf-uv&estado=SC',origin:previous.origin});
  assert.equal(openVisit('next-machine','cidade=Joinville&estado=PR',filtered).origin,undefined);
  assert.equal(openVisit('clear-location','',filtered).origin,undefined);
  const deviceOnly=openVisit('device-only','');
  deviceOnly.origin=previous.origin;
  assert.deepEqual(openVisit('device-next','categoria=printers',deviceOnly).origin,deviceOnly.origin);
});

test('back restores expanded results only for the original search entry',()=>{
  const visit=openVisit('list','cidade=Joinville');
  const view=resultsFor(visit);
  view.pages.set('Sul',2);
  view.open=true;
  view.limit=8;
  view.returnTo={section:'cards',href:'/perfil/tecnico/A',index:0};
  const another=resultsFor(openVisit('other-tab','cidade=Joinville',visit));
  assert.equal(another.open,false);
  assert.equal(another.pages.size,0);
  assert.equal(another.limit,3);
  assert.equal(another.returnTo,undefined);
  assert.equal(resultsFor(previousVisit('list')).pages.get('Sul'),2);
  assert.equal(resultsFor(previousVisit('list')).open,true);
  assert.equal(resultsFor(openVisit('list','cidade=Blumenau')).pages.size,0);
});

test('deferred technician selection keeps only the service context in the request URL',()=>{
  const search=new URLSearchParams('cidade=Joinville&estado=SC&equipamento=dtf-uv&aba=mapa&nota=4&lat=-26&lng=-48');
  const url=new URL(serviceRequestUrl('depois','assistencia',search),'https://instalei.example');
  assert.deepEqual(Object.fromEntries(url.searchParams),{
    tecnico:'depois',tipo:'assistencia',cidade:'Joinville',estado:'SC',equipamento:'dtf-uv'
  });
});

import { groupMapBubbles } from '../src/lib/map-bubbles.ts';

test('zoom resolves nearby technicians and keeps people at the same public base together', () => {
  const rows = [{id:'A',point:[-26.30,-48.84]}, {id:'B',point:[-26.30,-48.84]}, {id:'C',point:[-26.30,-48.85]}];
  const groups = zoom => groupMapBubbles(rows,zoom).map(group=>group.members.map(row=>row.id));
  assert.deepEqual(groups(10),[['A','B','C']]);
  assert.deepEqual(groups(17),[['A','B'],['C']]);
  assert.deepEqual(groups(19),[['A','B'],['C']]);
});

test('panning counts only professionals whose public point is inside the new viewport', () => {
  const rows = [{id:'A',point:[-26.3,-48.84]}, {id:'B',point:[-26.3,-48.85]}, {id:'C',point:[-26.3,-48.85]}];
  const area = {north:-26.29,south:-26.31,west:-48.86,east:-48.845};
  const visible = rows.filter(row=>withinArea(row.point,area));
  const groups = groupMapBubbles(visible,16);
  assert.deepEqual(groups.map(g=>g.members.map(m=>m.id)),[['B','C']]);
  assert.deepEqual(groupMapBubbles([],16),[]);
});
