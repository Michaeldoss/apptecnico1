import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

type Model = {
  id: string; name: string; width: number; height: number; length: number;
  innerWidth?: number; innerHeight?: number; innerLength?: number; tare?: number; maxWeight?: number;
};
const dossModels: Model[] = [
  { id: "doss-1", name: "Caixa 1", width: 26, height: 19, length: 36 },
  { id: "doss-2", name: "Caixa 2", width: 18, height: 18, length: 27 },
];
type Measure = Exclude<keyof Model, "name" | "id">;
const fields: { title: string; fields: [Measure, string][] }[] = [
  { title: "Caixa fechada por fora (cm)", fields: [["width", "Largura"], ["height", "Altura"], ["length", "Comprimento"]] },
  { title: "Espaço útil por dentro (cm)", fields: [["innerWidth", "Largura"], ["innerHeight", "Altura"], ["innerLength", "Comprimento"]] },
  { title: "Peso (kg)", fields: [["tare", "Caixa vazia com proteção e fita"], ["maxWeight", "Peso máximo da caixa cheia"]] },
];
const hasCapacity = (m: Partial<Model>) =>
  !!(m.innerWidth && m.innerHeight && m.innerLength && m.tare && m.maxWeight);

function initialModels(saved: Json | null, legacy: Json | null, doss: boolean): Model[] {
  if (Array.isArray(saved)) return saved as unknown as Model[];
  const rows = legacy && typeof legacy === "object" && !Array.isArray(legacy)
    ? [{ ...legacy, id: "original", name: "Caixa padrão" } as Model] : [];
  return doss ? [...rows, ...dossModels] : rows;
}

export default function StoreCarton({ shop, initial, legacy, doss, reload }: {
  shop: string; initial: Json | null; legacy: Json | null; doss: boolean; reload: () => Promise<unknown>;
}) {
  const models = initialModels(initial, legacy, doss);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const active = models.find(m => m.id === editing);
  async function persist(next: Model[]) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      let update = supabase.from("lojas").update({ caixas_frete: next }).eq("id", shop);
      // A stale editor must not replace another session's changes to the model list.
      update = initial === null ? update.is("caixas_frete", null) : update.eq("caixas_frete", JSON.stringify(initial));
      const { data, error } = await update.select("id").maybeSingle();
      if (error) throw error;
      await reload();
      setEditing(null);
      setNotice(data ? "Modelos de caixa salvos." : "As caixas mudaram em outra sessão. Confira a lista atualizada.");
    } catch {
      setNotice("Não foi possível salvar as caixas. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const model = { id: active?.id ?? crypto.randomUUID(), name: String(data.get("name") ?? "").trim() } as Model;
    if (!model.name) { setNotice("Informe o nome da caixa."); return; }
    for (const section of fields) {
      for (const [key] of section.fields) {
        const v = data.get(key);
        if (typeof v === "string" && v.trim()) model[key] = Number(v);
      }
    }
    if ((model.innerWidth ?? 0) > model.width || (model.innerHeight ?? 0) > model.height ||
      (model.innerLength ?? 0) > model.length) {
      setNotice("Confira as medidas internas. Elas precisam caber nas medidas externas."); return;
    }
    if (model.tare && model.maxWeight && model.maxWeight <= model.tare) {
      setNotice("O peso máximo precisa superar o peso da caixa vazia."); return;
    }
    void persist(active ? models.map(m => m.id === active.id ? model : m) : [...models, model]);
  }
  return <section className="ux-catalog-card">
    <h2>Caixas da loja</h2>
    <p>O carrinho compara as caixas disponíveis e reúne as peças que cabem juntas. As medidas abaixo estão em largura × altura × comprimento.</p>
    {models.map(m => <div key={m.id}>
      <strong>{m.name}</strong> · {m.width} × {m.height} × {m.length} cm
      <p>{hasCapacity(m) ? "Disponível para calcular volumes" : "Medidas externas registradas. Falta conferir a capacidade."}</p>
      <button className="ux-link" type="button" disabled={busy} onClick={() => { setEditing(m.id); setNotice(""); }}>
        {hasCapacity(m) ? "Editar " : "Completar "}{m.name}
      </button>
    </div>)}
    {!editing && models.length < 12 && <button className="ux-link" type="button" disabled={busy}
      onClick={() => { setEditing("new"); setNotice(""); }}>Adicionar modelo de caixa</button>}
    {editing && <form className="ux-form" key={editing} onSubmit={submit}>
      <label>Nome da caixa<input name="name" required maxLength={60} defaultValue={active?.name ?? ""}/></label>
      <p>Você pode salvar as medidas externas agora. Para usar esta caixa no cálculo, complete as medidas internas e os dois pesos.</p>
      {fields.map((section, index) => <fieldset key={section.title}><legend>{section.title}</legend>
        {section.fields.map(([key, label]) => {
          const step = key === "tare" || key === "maxWeight" ? ".001" : ".01";
          return <label key={key}>{label}<input type="number" name={key} required={index === 0}
            min={step} step={step} max="10000" defaultValue={active?.[key] ?? ""}/></label>;
        })}
      </fieldset>)}
      <div className="ux-inline">
        <button className="ux-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar caixa"}</button>
        <button className="ux-link" disabled={busy} type="button" onClick={() => setEditing(null)}>Cancelar</button>
        {active && <button className="ux-link" disabled={busy} type="button" onClick={() => {
          if (window.confirm("Remover " + active.name + " das caixas desta loja?")) void persist(models.filter(m => m.id !== active.id));
        }}>Remover modelo</button>}
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
