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
