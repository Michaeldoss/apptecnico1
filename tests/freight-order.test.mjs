import test from "node:test";
import assert from "node:assert/strict";
import { carrierPayload, orderPacking } from "../supabase/functions/store-freight/order-packing.ts";

const carton = {
  width: 17, length: 13, height: 8, innerWidth: 15, innerLength: 10, innerHeight: 5,
  tare: 0.105, maxWeight: 2,
};
const damper = {
  id: "d", name: "Damper DX5", width: 2, length: 2, height: 2, weight: 0.013,
  quantity: 15, insurance_value: 9.99, boxes: [],
};
const capping = {
  id: "c", name: "Capping", width: 5, length: 5, height: 3, weight: 0.080,
  quantity: 1, insurance_value: 15.25, boxes: [],
};

test("fifteen dampers use one carton and one tare, mixed items share that carton", () => {
  assert.equal(orderPacking([damper], carton).length, 1);
  const parcels = orderPacking([damper, capping], carton);
  assert.equal(parcels.length, 1);
  const [{ items, ...volume }] = parcels;
  assert.deepEqual(items.map(i => [i.id, i.quantity]), [["c", 1], ["d", 15]]);
  assert.deepEqual(volume, { width: 17, length: 13, height: 8, weight: 0.380, insurance: 165.10 });
  assert.deepEqual(carrierPayload([damper, capping], parcels), { volumes: [volume] });
});

test("only the units exceeding capacity go in the second carton", () => {
  const grid = { ...carton, innerWidth: 10, innerLength: 6, innerHeight: 2 };
  const exact = orderPacking([damper], grid);
  assert.equal(exact.length, 1);
  const plusOne = orderPacking([{ ...damper, quantity: 16 }], grid);
  assert.deepEqual(plusOne.map(p => p.items[0].quantity), [15, 1]);
  const extra = { ...capping, width: 2, length: 2, height: 2 };
  const mixed = orderPacking([damper, extra], grid);
  assert.equal(mixed.length, 2);
  assert.equal(mixed.flatMap(p => p.items).reduce((total, i) => total + i.quantity, 0), 16);
});

test("gross weight limits split a geometrically fitting order", () => {
  const split = orderPacking([damper], { ...carton, maxWeight: 0.287 });
  assert.deepEqual(split.map(p => p.items[0].quantity), [14, 1]);
  assert.equal(split[0].weight, 0.287);
  assert.equal(split[1].weight, 0.118);
});

test("oversized items and missing cartons go to a single estimate for the whole store", () => {
  const tooTall = { ...capping, height: carton.innerHeight + 1 };
  assert.equal(orderPacking([tooTall, damper], carton), null);
  assert.equal(orderPacking([damper, capping], null), null);
  assert.equal(orderPacking([damper], null), null);
  const { products } = carrierPayload([damper, capping], null);
  assert.deepEqual(products.map(p => [p.id, p.quantity]), [["d", 15], ["c", 1]]);
  assert.throws(() => orderPacking([damper, { ...capping, weight: null }], carton), /cada peça/);
});

test("an existing measured batch applies to the whole order only and keeps its measured gross weight", () => {
  const batch = { ...damper, boxes: [{ units: 15, weight: 0.28, width: 21, length: 10, height: 5 }] };
  assert.equal(orderPacking([batch], null)[0].weight, 0.28);
  const mixed = orderPacking([batch, capping], carton);
  assert.deepEqual(mixed[0].items.map(i => i.id), ["c", "d"]);
  assert.equal(orderPacking([batch, capping], null), null);
  assert.equal(orderPacking([{ ...batch, quantity: 14 }], null), null);
});

test("an item may turn on its base but stays upright", () => {
  const piece = { ...damper, quantity: 1, width: 10, length: 15, height: 5 };
  assert.equal(orderPacking([piece], carton).length, 1);
  assert.equal(orderPacking([{ ...piece, height: 10, width: 5 }], carton), null);
});

const large = { ...carton, name: "Caixa 1", width: 26, height: 19, length: 36,
  innerWidth: 24, innerHeight: 17, innerLength: 34, tare: .2, maxWeight: 3 };
const small = { ...carton, name: "Caixa 2", width: 18, height: 18, length: 27,
  innerWidth: 16, innerHeight: 16, innerLength: 25, tare: .1, maxWeight: 2 };
// Internal measurements and weights here are fixtures, not Doss shipping specifications.
test("a mixed order uses the smaller eligible carton, independent of the order of models", () => {
  for (const models of [[large, small], [small, large]]) {
    const parcels = orderPacking([damper, capping], models);
    assert.deepEqual(parcels.map(p => p.cartonName), ["Caixa 2"]);
    assert.equal(parcels[0].weight, .375);
    assert.equal(parcels[0].items.reduce((sum, i) => sum + i.quantity, 0), 16);
    const { volumes } = carrierPayload([damper, capping], parcels);
    assert.equal(volumes[0].width, 18);
    assert.equal(volumes[0].cartonName, undefined);
  }
});

test("a larger article selects the larger carton, and an order may use both models", () => {
  const part = { ...capping, width: 24, height: 17, length: 34, id: "big" };
  assert.deepEqual(orderPacking([part], [small, large]).map(p => p.cartonName), ["Caixa 1"]);
  const mixed = orderPacking([part, damper], [small, large]);
  assert.deepEqual(mixed.map(p => p.cartonName), ["Caixa 1", "Caixa 2"]);
  assert.deepEqual(mixed.map(p => p.items.map(i => i.quantity)), [[1], [15]]);
});

test("a single large box is preferred to two small boxes, keeping each gross weight within its limit", () => {
  const heavy = { ...damper, weight: .13, quantity: 15 };
  assert.deepEqual(orderPacking([heavy], [small, large]).map(p => p.cartonName), ["Caixa 1"]);
  const split = orderPacking([{...heavy, weight: 1, quantity: 3}], [large, small]);
  assert.deepEqual(split.map(p => p.cartonName), ["Caixa 1", "Caixa 2"]);
  assert.deepEqual(split.map(p => p.weight), [2.2, 1.1]);
});

test("draft models do not generate a measured quote", () => {
  const draft = { name: "Caixa 2", width: 18, height: 18, length: 27 };
  assert.equal(orderPacking([damper, capping], [draft]), null);
  assert.deepEqual(orderPacking([damper, capping], [draft, large]).map(p => p.cartonName), ["Caixa 1"]);
  assert.equal(orderPacking([damper], [{...small, tare: 0}]), null);
});

test("a store can use carrier packing while retaining both its cartons and measured batches", () => {
  const batch = { ...damper, boxes: [{ units: 15, weight: .28, width: 20, length: 10, height: 5 }] };
  assert.equal(orderPacking([batch], [large, small], false), null);
  const mixed = orderPacking([batch, capping], [large, small], false);
  assert.deepEqual(carrierPayload([batch, capping], mixed).products.map(p => p.quantity), [15, 1]);
  assert.equal(orderPacking([batch, capping], [large, small], true)[0].cartonName, "Caixa 2");
  assert.throws(() => orderPacking([{ ...damper, height: null }], [small], false), /medidas/);
});
