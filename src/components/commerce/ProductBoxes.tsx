import { useState } from "react";
import type { Json } from "@/integrations/supabase/types";
export type ProductBox = {
  units: number;
  weight: number;
  width: number;
  height: number;
  length: number;
};
const fields = [
  ["units", "Peças na caixa", "1"],
  ["weight", "Peso bruto (kg)", "0.001"],
  ["length", "Comprimento (cm)", "0.01"],
  ["width", "Largura (cm)", "0.01"],
  ["height", "Altura (cm)", "0.01"],
] as const;
export function readBoxes(form: FormData): ProductBox[] {
  const rows = form
    .getAll("box-units")
    .map(
      (_, i) =>
        Object.fromEntries(
          fields.map(([k]) => [k, Number(form.getAll("box-" + k)[i])]),
        ) as ProductBox,
    );
  if (new Set(rows.map((b) => b.units)).size !== rows.length)
    throw Error("Use uma única caixa para cada quantidade de peças.");
  const net = Number(form.get("peso_liquido_kg"));
  if (rows.some((b) => b.weight + 0.0000001 < net * b.units))
    throw Error(
      "O peso bruto da caixa deve incluir todas as peças e a embalagem.",
    );
  return rows;
}
export default function ProductBoxes({
  initial,
  net,
}: {
  initial?: Json;
  net?: number | null;
}) {
  const [rows, setRows] = useState<{ id: string; box?: ProductBox }[]>(() =>
    Array.isArray(initial)
      ? initial.map((b, i) => ({
          id: String(i),
          box: b as unknown as ProductBox,
        }))
      : [],
  );
  return (
    <div>
      <label>
        Peso líquido de uma peça (kg, opcional)
        <input
          type="number"
          name="peso_liquido_kg"
          min=".001"
          step=".001"
          defaultValue={net ?? ""}
        />
      </label>
      <h3>Caixas com várias unidades</h3>
      <p>
        Pese cada caixa fechada com a quantidade exata de peças, proteção e
        fita. Meça o comprimento, a largura e a altura por fora. Para 5 e 10
        peças, cadastre duas opções.
      </p>
      {rows.map(({ id, box }, i) => (
        <fieldset key={id}>
          <legend>Caixa {i + 1}</legend>
          <div className="ux-inline">
            {fields.map(([k, label, step]) => (
              <label key={k}>
                {label}
                <input
                  name={"box-" + k}
                  type="number"
                  step={step}
                  min={k === "units" ? 2 : step}
                  max={k === "units" ? 999 : undefined}
                  defaultValue={box?.[k]}
                  required
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="ux-link"
            onClick={() => setRows(rows.filter((r) => r.id !== id))}
          >
            Remover caixa
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="ux-link"
        onClick={() =>
          setRows([...rows, { id: crypto.randomUUID(), box: undefined }])
        }
      >
        Adicionar caixa por quantidade
      </button>
      {rows.length > 0 && (
        <p>
          Para quantidades intermediárias, o Instalei combina as caixas
          cadastradas usando o menor número de volumes. Se cadastrar a caixa de
          15 peças, ela terá preferência sobre uma de 10 mais uma de 5.
        </p>
      )}
    </div>
  );
}
