import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

const sections: { title: string; fields: [string, string][] }[] = [
  { title: "Espaço disponível por dentro (cm)", fields: [["innerLength", "Comprimento"], ["innerWidth", "Largura"], ["innerHeight", "Altura"]] },
  { title: "Caixa fechada por fora (cm)", fields: [["length", "Comprimento"], ["width", "Largura"], ["height", "Altura"]] },
  { title: "Peso (kg)", fields: [["tare", "Caixa vazia com proteção e fita"], ["maxWeight", "Peso máximo da caixa cheia"]] },
];

export default function StoreCarton({ shop, initial, reload }: {
  shop: string; initial: Json | null; reload: () => Promise<unknown>;
}) {
  const current = initial && typeof initial === "object" && !Array.isArray(initial) ? initial : null;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function persist(box: Record<string, number> | null) {
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.from("lojas").update({ caixa_padrao_frete: box }).eq("id", shop).select("id").single();
      if (error) throw error;
      await reload();
      setNotice(box ? "Caixa salva para os pedidos desta loja." : "Caixa removida.");
    } catch {
      setNotice("Não foi possível salvar a alteração. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const box: Record<string, number> = {};
    for (const section of sections) {
      for (const [key] of section.fields) box[key] = Number(data.get(key));
    }
    if (box.innerWidth > box.width || box.innerHeight > box.height || box.innerLength > box.length) {
      setNotice("Cada medida interna deve caber na medida externa correspondente.");
      return;
    }
    if (box.maxWeight <= box.tare) {
      setNotice("O peso máximo precisa superar o peso da caixa vazia.");
      return;
    }
    void persist(box);
  }
  return <section className="ux-catalog-card">
    <h2>Caixa padrão da loja</h2>
    <p>Meça uma vez a caixa que usa para enviar peças juntas. No cadastro de cada peça, informe o peso e as medidas com a proteção individual.</p>
    {current && <p><strong>{String(current.length)} × {String(current.width)} × {String(current.height)} cm</strong> por fora</p>}
    <details>
      <summary>{current ? "Editar caixa" : "Cadastrar minha caixa"}</summary>
      <form className="ux-form" onSubmit={submit} key={JSON.stringify(current)}>
        {sections.map(section => <fieldset key={section.title}><legend>{section.title}</legend>
          {section.fields.map(([key, label]) => <label key={key}>{label}
            <input type="number" name={key} step={key === "tare" || key === "maxWeight" ? ".001" : ".01"}
              min={key === "tare" || key === "maxWeight" ? ".001" : ".01"} max="10000" required
              defaultValue={typeof current?.[key] === "number" ? Number(current[key]) : ""}/>
          </label>)}
        </fieldset>)}
        <button className="ux-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar caixa"}</button>
        {current && <button className="ux-link" type="button" disabled={busy} onClick={() => void persist(null)}>Remover caixa padrão</button>}
      </form>
    </details>
    {notice && <p role="status">{notice}</p>}
  </section>;
}
