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
