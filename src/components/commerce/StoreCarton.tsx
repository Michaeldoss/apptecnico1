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

function initialModels(saved: Json | null, legacy: Json | null): Model[] {
  if (Array.isArray(saved)) return saved as unknown as Model[];
  const rows = legacy && typeof legacy === "object" && !Array.isArray(legacy)
    ? [{ ...legacy, id: "original", name: "Caixa padrão" } as Model] : [];
  return rows;
}

export default function StoreCarton({ shop, initial, legacy, doss, useCartons, reload }: {
  shop: string; initial: Json | null; legacy: Json | null; doss: boolean; useCartons: boolean; reload: () => Promise<unknown>;
}) {
  const models = initialModels(initial, legacy);
  const missingDoss = dossModels.filter(preset => !models.some(m => m.id === preset.id));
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
  async function changeMode(useStoreModels: boolean) {
    if (busy || useCartons === useStoreModels) return;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.from("lojas").update({ usar_caixas_frete: useStoreModels })
        .eq("id", shop).select("id").single();
      if (error) throw error;
      await reload();
      setNotice("Preferência de embalagem salva para sua loja.");
    } catch {
      setNotice("Não foi possível alterar a preferência da loja.");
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
    <h2>Como sua loja calcula os volumes?</h2>
    <label>Forma de cálculo
      <select value={useCartons ? "store" : "carrier"} disabled={busy}
        onChange={e => void changeMode(e.target.value === "store")}>
        <option value="store">Usar as caixas da minha loja</option>
        <option value="carrier">Estimar pelas peças no Melhor Envio</option>
      </select>
    </label>
    <p>{useCartons
      ? "O carrinho compara suas caixas. Enquanto não houver um modelo ou lote medido, os pedidos com várias peças usam a estimativa do Melhor Envio."
      : "O Melhor Envio recebe as medidas, o peso e a quantidade das peças do pedido. O cadastro de caixas é opcional."}</p>
    <h3>Caixas da loja</h3>
    {(models.length > 0 || doss) && <p>Medidas em largura × altura × comprimento.</p>}
    {doss && missingDoss.length > 0 && models.length + missingDoss.length <= 12 && !editing &&
      <div><p>{missingDoss.map(m => m.name + " · " + m.width + " × " + m.height + " × " + m.length + " cm").join(" / ")}</p>
      <button className="ux-link" type="button" disabled={busy}
        onClick={() => void persist([...models, ...missingDoss])}>Usar modelos da Doss</button></div>}
    {models.map(m => <div key={m.id}>
      <strong>{m.name}</strong> · {m.width} × {m.height} × {m.length} cm
      <p>{hasCapacity(m) ? (useCartons ? "Disponível para calcular volumes" : "Modelo salvo") : "Medidas externas registradas. Falta conferir a capacidade."}</p>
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
