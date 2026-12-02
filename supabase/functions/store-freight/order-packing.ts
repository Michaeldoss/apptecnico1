import { packingPlan, type Pack } from "./packing.ts";

type Size = { width: number; height: number; length: number };
export type Carton = Size & {
  innerWidth: number; innerHeight: number; innerLength: number;
  tare: number; maxWeight: number; name?: string;
};
type Content = { id: string; name: string; quantity: number };
type Parcel = Size & { weight: number; insurance: number; items: Content[]; cartonName?: string };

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

type Candidate = { parcel: Parcel; filled: number; count: number; outer: number };

// Use confirmed models only. The seller can save outside measurements in advance.
export function completeCartons(models: Partial<Carton>[]): Carton[] {
  return models.filter((box): box is Carton =>
    [box.width, box.height, box.length, box.innerWidth, box.innerHeight, box.innerLength, box.tare, box.maxWeight]
      .every(n => typeof n === "number" && Number.isFinite(n) && n > 0));
}

function tryCarton(products: Pack[], remaining: Map<string, number>, first: string,
  box: Carton, budget: { steps: number }): Candidate | null {
  const spaces = [{ width: cm100(box.innerWidth), length: cm100(box.innerLength), height: cm100(box.innerHeight) }];
  const limit = grams(box.maxWeight);
  let weight = grams(box.tare), cents = 0, filled = 0, count = 0;
  const items: Content[] = [];
  for (const p of products) {
    const wanted = remaining.get(p.id) ?? 0;
    if (!wanted) continue;
    const piece = { width: cm100(p.width), length: cm100(p.length), height: cm100(p.height) };
    const unitWeight = grams(p.weight);
    let quantity = 0;
    while (quantity < wanted && weight + unitWeight <= limit) {
      budget.steps -= 1 + spaces.length;
      if (budget.steps < 0 || !place(spaces, piece)) break;
      quantity++;
      weight += unitWeight;
    }
    if (!quantity && p.id === first) return null;
    if (!quantity) continue;
    items.push({ id: p.id, name: p.name, quantity });
    cents += Math.round(p.insurance_value * 100) * quantity;
    filled += piece.width * piece.length * piece.height * quantity;
    count += quantity;
  }
  return { filled, count, outer: box.width * box.length * box.height, parcel: {
    width: box.width, length: box.length, height: box.height, weight: weight / 1000, insurance: cents / 100,
    items, ...(box.name ? { cartonName: box.name } : {}),
  } };
}

function fillCartons(products: Pack[], models: Carton[]): Parcel[] | null {
  const sorted = [...products].sort((a, b) =>
    b.height - a.height || b.width * b.length - a.width * a.length || a.id.localeCompare(b.id));
  const remaining = new Map(products.map(p => [p.id, p.quantity]));
  const parcels: Parcel[] = [];
  const budget = { steps: 180000 };
  while (remaining.size) {
    const first = sorted.find(p => remaining.has(p.id))!;
    const candidates: Candidate[] = [];
    for (const box of models) {
      const trial = tryCarton(sorted, remaining, first.id, box, budget);
      if (budget.steps < 0) return null;
      if (trial) candidates.push(trial);
    }
    // Prefer fitting more contents, then the smallest outside volume and lowest gross weight.
    candidates.sort((a, b) => b.filled - a.filled || b.count - a.count ||
      a.outer - b.outer || a.parcel.weight - b.parcel.weight);
    const best = candidates[0]?.parcel;
    if (!best) return null;
    parcels.push(best);
    for (const item of best.items) {
      const left = remaining.get(item.id)! - item.quantity;
      if (left) remaining.set(item.id, left);
      else remaining.delete(item.id);
    }
  }
  return parcels;
}

export function orderPacking(products: Pack[], box: Carton | Partial<Carton>[] | null, useCartons = true) {
  if (!useCartons) {
    if (!products.every(validUnit)) throw Error("A loja precisa informar o peso e as medidas de cada peça para a estimativa do Melhor Envio.");
    return null;
  }
  const single = products.length === 1 ? products[0] : null;
  const measured = single?.boxes.find(b => b.units === single.quantity);
  // A physically measured carton for precisely this whole order is authoritative.
  if (single && measured) {
    return [{ width: measured.width, length: measured.length, height: measured.height,
      weight: measured.weight, insurance: Math.round(single.insurance_value * 100) * single.quantity / 100,
      items: [{ id: single.id, name: single.name, quantity: single.quantity }] }];
  }
  if (products.every(validUnit)) {
    const models = completeCartons(Array.isArray(box) ? box : box ? [box] : []);
    if (models.length) return fillCartons(products, models);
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
  if (parcels) return { volumes: parcels.map(({ width, height, length, weight, insurance }) => ({ width, height, length, weight, insurance })) };
  return { products: products.map(({ id, width, length, height, weight, insurance_value, quantity }) =>
    ({ id, width, length, height, weight, insurance_value, quantity })) };
}
