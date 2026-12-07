import FormAutofill from '@/components/address/FormAutofill';
import { savePreference, useMarketPreference } from '@/lib/market-preferences';
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { areaForRole, areas } from "@/components/layout/navigation";
import { supabase } from "@/integrations/supabase/client";
import { formatCurrency } from "@/lib/format";

interface Item {
  id: string;
  quantity: number;
}
interface StoreQuote {
  shopId: string;
  shop: string;
  options?: { service: string; price: number; days: number | null; volumeCount?: number }[];
  message?: string;
  estimated?: boolean;
  parcels?: {cartonName?:string; width:number; length:number; height:number; weight:number; items:{id:string;name:string;quantity:number}[]}[];
}
const normalize = (cep: string) => cep.trim().replace(/[\s-]/g, "");
const valid = (cep: string) => /^\d{8}$/.test(cep);
const formatted = (cep: string) =>
  valid(cep) ? cep.slice(0, 5) + "-" + cep.slice(5) : cep;

export default function FreightEstimate({ items }: { items: Item[] }) {
  const { user, userType, isLoading } = useAuth();
  const { pathname, search } = useLocation();
  if (isLoading || (user && !userType))
    return <p role="status">Carregando endereço de entrega…</p>;
  const area = areaForRole(userType);
  if (!user || !area || area === "admin")
    return (
      <section className="ux-order-sheet">
        <h3>Frete e prazo</h3>
        {!user ? (
          <Link className="ux-link" to="/login" state={{ from: { pathname, search } }}>
            Entrar para consultar o frete
          </Link>
        ) : (
          <p>Entre com um perfil de comprador para consultar o frete.</p>
        )}
      </section>
    );
  return (
    <BuyerFreight key={user.id} userId={user.id} area={area} items={items} />
  );
}
function BuyerFreight({
  userId,
  area,
  items,
}: {
  userId: string;
  area: "cliente" | "loja" | "tecnico";
  items: Item[];
}) {
  const [preferred] = useMarketPreference(userId, "cep");
  const [oneTime, setOneTime] = useState<string | undefined>();
  const manual = oneTime ?? preferred;
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState("");
  const table =
    area === "cliente" ? "clientes" : area === "tecnico" ? "tecnicos" : "lojas";
  const address = useQuery({
    queryKey: ["shipping-address", userId, table],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table)
        .select("cep,endereco,numero,complemento,bairro,cidade,estado")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const saved = normalize(address.data?.cep ?? ""),
    cep = manual || saved;
  const lines = items
    .map(({ id, quantity }) => ({ id, quantity }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const quote = useQuery({
    queryKey: ["shipping-estimate", userId, cep, lines],
    enabled: valid(cep) && items.length > 0 && !editing,
    staleTime: 180_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<{
        quotes: StoreQuote[];
      }>("store-freight", { body: { cep, items: lines } });
      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        throw Error(detail?.error ?? "Não foi possível consultar o frete.");
      }
      if (!Array.isArray(data?.quotes))
        throw Error("Resposta de frete indisponível.");
      return data.quotes;
    },
  });
  const a = address.data;
  function apply(e: FormEvent) {
    e.preventDefault();
    const value = normalize(draft);
    if (valid(value)) {
      setOneTime(savePreference(userId, "cep", value) ? undefined : value);
      setEditing(false);
    }
  }
  const formOpen = editing || (!valid(cep) && !address.isPending);
  return (
    <section className="ux-order-sheet" aria-label="Cotação de frete">
      <h3 className="ux-inline">
        <Truck size={20} aria-hidden="true" /> Frete e prazo
      </h3>
      {address.isPending && !manual && (
        <p role="status">Buscando o endereço do seu cadastro…</p>
      )}
      {address.isError && (
        <p role="alert">
          Não foi possível carregar seu endereço.{" "}
          <button
            type="button"
            className="ux-link"
            onClick={() => void address.refetch()}
          >
            Tentar novamente
          </button>
        </p>
      )}
      {valid(cep) && !editing && (
        <>
          <p>
            <strong>
              {manual ? "CEP desta cotação" : "CEP do cadastro"} ·{" "}
              {formatted(cep)}
            </strong>
          </p>
          {!manual && a && (
            <p>
              {[
                a.endereco,
                a.numero,
                a.complemento,
                a.bairro,
                [a.cidade, a.estado].filter(Boolean).join(" / "),
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          )}
          <button
            type="button"
            className="ux-link"
            onClick={() => {
              setDraft(formatted(cep));
              setEditing(true);
            }}
          >
            Consultar outro CEP
          </button>
        </>
      )}
      {formOpen && (
        <form className="ux-form" onSubmit={apply}>
          <label>
            CEP de entrega
            <input
              name="cep"
              autoComplete="postal-code"
              inputMode="numeric"
              placeholder="00000-000"
              pattern="[0-9]{5}-?[0-9]{3}"
              maxLength={9}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              required
            />
          </label>
          <FormAutofill cep="cep" address={false}/>
          <div className="ux-inline">
            <button className="ux-primary">Calcular frete</button>
            {editing && valid(cep) && (
              <button
                type="button"
                className="ux-link"
                onClick={() => setEditing(false)}
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}
      {!!manual && valid(saved) && (
        <button
          type="button"
          className="ux-link"
          onClick={() => {
            setOneTime(savePreference(userId, "cep", "") ? undefined : "");
            setEditing(false);
          }}
        >
          Usar CEP do cadastro
        </button>
      )}
      {!address.isPending && !address.isError && !valid(saved) && (
        <Link className="ux-link" to={areas[area].profile}>
          Completar endereço no perfil
        </Link>
      )}
      {!formOpen && valid(cep) && (
        <div aria-live="polite">
          {quote.isPending ? (
            <p>Calculando frete…</p>
          ) : quote.isError ? (
            <p>
              {quote.error.message}{" "}
              <button
                type="button"
                className="ux-link"
                onClick={() => void quote.refetch()}
              >
                Tentar novamente
              </button>
            </p>
          ) : (
            quote.data?.map((shop) => (
              <section key={shop.shopId}>
                <h4>{shop.shop}</h4>
                {shop.parcels?.length ? <details>
                  <summary><strong>{shop.parcels.length} {shop.parcels.length === 1 ? "volume previsto" : "volumes previstos"}</strong> · Ver peças por caixa</summary>
                  <ol>{shop.parcels.map((p, i) => <li key={i}>
                    <strong>Volume {i + 1}{p.cartonName ? " · " + p.cartonName : ""}</strong> · {p.length} × {p.width} × {p.height} cm · {p.weight.toLocaleString("pt-BR")} kg
                    <ul>{p.items.map(item => <li key={item.id}>{item.quantity} × {item.name}</li>)}</ul>
                  </li>)}</ol>
                </details> : shop.estimated && <p>Volumes estimados pelo Melhor Envio para as peças desta loja.</p>}
                {shop.message && <p>{shop.message}</p>}
                {!!shop.options?.length && (
                  <ul>
                    {shop.options?.map((o) => (
                      <li key={o.service}>
                        {o.service}{o.volumeCount ? " · " + o.volumeCount + (o.volumeCount === 1 ? " volume" : " volumes") : ""} · <strong>{formatCurrency(o.price)}</strong>{" "}
                        ·{" "}
                        {o.days === null ? "Combine o local e o horário com a loja" : o.days === 0
                          ? "no dia da postagem"
                          : o.days +
                            " " +
                            (o.days === 1 ? "dia útil" : "dias úteis") +
                            " após a postagem"}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}
        </div>
      )}
    </section>
  );
}
