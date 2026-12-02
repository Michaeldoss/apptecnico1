export type Box = {
  units: number;
  weight: number;
  width: number;
  height: number;
  length: number;
};
export type Pack = Omit<Box, "units"> & {
  id: string;
  name: string;
  insurance_value: number;
  quantity: number;
  boxes: Box[];
};

// Prefer the fewest measured cartons. On ties, prefer the largest measured batch.
export function packingPlan(products: Pack[]) {
  const summary: {
    product: string;
    units: number;
    count: number;
    weight: number;
    width: number;
    length: number;
    height: number;
  }[] = [];
  const volumes: {
    weight: number;
    width: number;
    length: number;
    height: number;
    insurance: number;
  }[] = [];
  for (const p of products) {
    const choices: Box[] = [
      ...p.boxes,
      {
        units: 1,
        width: p.width,
        height: p.height,
        length: p.length,
        weight: p.weight,
      },
    ]
      .filter((b) =>
        [b.width, b.height, b.length, b.weight].every((x) => x > 0),
      )
      .sort((a, b) => b.units - a.units);
    const best = Array<number>(p.quantity + 1).fill(Infinity),
      selected: (Box | undefined)[] = Array(p.quantity + 1);
    best[0] = 0;
    for (let n = 1; n <= p.quantity; n++)
      for (const b of choices) {
        if (b.units <= n && best[n - b.units] + 1 < best[n]) {
          best[n] = best[n - b.units] + 1;
          selected[n] = b;
        }
      }
    if (!Number.isFinite(best[p.quantity]))
      throw Error("A loja precisa informar uma embalagem para " + p.name + ".");
    const counts = new Map<Box, number>();
    for (let n = p.quantity; n > 0; ) {
      const b = selected[n]!;
      counts.set(b, (counts.get(b) ?? 0) + 1);
      n -= b.units;
    }
    for (const [b, count] of counts) {
      const { units, ...size } = b;
      summary.push({ product: p.name, units, count, ...size });
      for (let j = 0; j < count; j++)
        volumes.push({
          ...size,
          insurance: (Math.round(p.insurance_value * 100) * units) / 100,
        });
    }
  }
  return { volumes, summary };
}
