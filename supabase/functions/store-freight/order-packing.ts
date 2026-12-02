import { packingPlan, type Pack } from "./packing.ts";

type Size = { width: number; height: number; length: number };
export type Carton = Size & {
  innerWidth: number; innerHeight: number; innerLength: number;
  tare: number; maxWeight: number;
};
type Content = { id: string; name: string; quantity: number };
type Parcel = Size & { weight: number; insurance: number; items: Content[] };
type Bin = {
  spaces: Size[];
  grams: number;
  cents: number;
  items: Map<string, Content>;
};
const cm100 = (n: number) => Math.round(n * 100);
const grams = (kg: number) => Math.round(kg * 1000);
const validUnit = (p: Pack) => [p.width, p.height, p.length, p.weight].every(n => Number.isFinite(n) && n > 0);

// Every cut leaves three disjoint spaces. Keep pieces upright, allowing a turn on the base.
function place(spaces: Size[], piece: Size) {
  let best: { index: number; width: number; length: number; waste: number } | undefined;
  for (let i = 0; i < spaces.length; i++) {
    const s = spaces[i];
    if (piece.height > s.height) continue;
    for (const [width, length] of [[piece.width, piece.length], [piece.length, piece.width]]) {
      if (width > s.width || length > s.length) continue;
      const waste = s.width * s.height * s.length - width * piece.height * length;
      if (!best || waste < best.waste) best = { index: i, width, length, waste };
    }
  }
  if (!best) return false;
  const { width, length, index } = best;
  const s = spaces[index];
  const rest = [
    { width: s.width - width, length: s.length, height: s.height },
    { width, length: s.length - length, height: s.height },
    { width, length, height: s.height - piece.height },
  ];
  spaces.splice(index, 1, ...rest.filter(r => r.width && r.height && r.length));
  return true;
}

function fillCartons(products: Pack[], box: Carton): Parcel[] | null {
  const bins: Bin[] = [];
  const inner = { width: cm100(box.innerWidth), length: cm100(box.innerLength), height: cm100(box.innerHeight) };
  const tare = grams(box.tare), max = grams(box.maxWeight);
  const sorted = [...products].sort((a, b) =>
    b.height - a.height || b.width * b.length - a.width * a.length || a.id.localeCompare(b.id));
  // Large wholesale baskets can be estimated by the carrier without blocking an edge worker.
  let work = 0;
  for (const p of sorted) {
    const piece = { width: cm100(p.width), length: cm100(p.length), height: cm100(p.height) };
    const weight = grams(p.weight);
    if (weight + tare > max) return null;
    for (let n = 0; n < p.quantity; n++) {
      let bin: Bin | undefined;
      for (const current of bins) {
        work += 1 + current.spaces.length;
        if (work > 120000) return null;
        if (current.grams + weight <= max && place(current.spaces, piece)) {
          bin = current;
          break;
        }
      }
      if (!bin) {
        bin = { spaces: [{ ...inner }], grams: tare, cents: 0, items: new Map() };
        if (!place(bin.spaces, piece)) return null;
        bins.push(bin);
      }
      bin.grams += weight;
      bin.cents += Math.round(p.insurance_value * 100);
      const item = bin.items.get(p.id);
      if (item) item.quantity++;
      else bin.items.set(p.id, { id: p.id, name: p.name, quantity: 1 });
    }
  }
  return bins.map(b => ({
    width: box.width, length: box.length, height: box.height,
    weight: b.grams / 1000, insurance: b.cents / 100, items: [...b.items.values()],
  }));
}

export function orderPacking(products: Pack[], box: Carton | null) {
  const single = products.length === 1 ? products[0] : null;
  const measured = single?.boxes.find(b => b.units === single.quantity);
  // A physically measured carton for precisely this whole order is authoritative.
  if (single && measured) {
    return [{ width: measured.width, length: measured.length, height: measured.height,
      weight: measured.weight, insurance: Math.round(single.insurance_value * 100) * single.quantity / 100,
      items: [{ id: single.id, name: single.name, quantity: single.quantity }] }];
  }
  if (products.every(validUnit)) {
    if (box) return fillCartons(products, box);
    if (!single || single.quantity > 1) return null;
  } else if (!single) {
    throw Error("A loja precisa informar o peso e as medidas de cada peça para cotar o pedido junto.");
  }
  // Older products may have only measured batches and no unit dimensions.
  if (!single) return null;
  const plan = packingPlan(products);
  return plan.summary.flatMap(s => Array.from({ length: s.count }, () => ({
    width: s.width, length: s.length, height: s.height, weight: s.weight,
    insurance: Math.round(single.insurance_value * 100) * s.units / 100,
    items: [{ id: single.id, name: single.name, quantity: s.units }],
  })));
}

export function carrierPayload(products: Pack[], parcels: ReturnType<typeof orderPacking>) {
  if (parcels) return { volumes: parcels.map(({ items: _items, ...volume }) => volume) };
  return { products: products.map(({ id, width, length, height, weight, insurance_value, quantity }) =>
    ({ id, width, length, height, weight, insurance_value, quantity })) };
}
