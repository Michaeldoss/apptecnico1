import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { statusTone } from '@/lib/status-tone';
import { Package } from "lucide-react";
import Workspace from "@/components/layout/Workspace";
import { areaForRole } from "@/components/layout/navigation";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency } from "@/lib/format";
import { supabase } from "@/integrations/supabase/client";
import type { StoreOrder } from "@/types/shopOrders";

const stages: Record<string, string> = {
  waiting: "Aguardando pagamento",
  expired: "Pagamento expirado",
  paid: "Pagamento confirmado",
  refund_due: "Estorno em andamento",
  refunded: "Estornado",
  cancelled: "Cancelado",
  preparing: "Em separação",
  shipped: "Enviado",
  ready: "Disponível para retirada",
  completed: "Concluído",
};
const shippingEvents: Record<string, string> = {
  created: "Etiqueta criada",
  pending: "Etiqueta pendente",
  released: "Etiqueta paga",
  generated: "Etiqueta emitida",
  received: "Recebido no ponto de distribuição",
  posted: "Postado",
  delivered: "Entregue",
  cancelled: "Etiqueta cancelada",
  undelivered: "Tentativa de entrega sem sucesso",
  paused: "Entrega pausada",
  suspended: "Envio suspenso",
};
const date = (s: string) =>
  new Date(s).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
function Details({ order }: { order: StoreOrder }) {
  const { user } = useAuth();
  const parcels = useQuery({
    queryKey: ["store-parcels", user?.id, order.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("store_parcels", {
        p_order: order.id,
      });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 60000,
  });
  return (
    <div className="ux-records">
      <ul>
        {order.items.map((p, i) => (
          <li key={i}>
            {p.qty} × {p.name} · {formatCurrency(p.price * p.qty)}
          </li>
        ))}
      </ul>
      <p>
        {order.method === "pickup" ? "Retirada" : "Entrega"} · {order.address}
      </p>
      <p>
        Frete {formatCurrency(order.freight)}
        {order.refunded > 0
          ? " · Estornado " + formatCurrency(order.refunded)
          : ""}
      </p>
      {parcels.isPending ? (
        <p>Consultando rastreamento…</p>
      ) : parcels.isError ? (
        <button className="ux-link" onClick={() => void parcels.refetch()}>
          Tentar carregar o rastreamento
        </button>
      ) : parcels.data.length ? (
        parcels.data.map((p, i) => (
          <section key={i}>
            <h3>
              Volume {i + 1}
              {p.tracking ? " · " + p.tracking : ""}
            </h3>
            {p.delivered_at && (
              <p>Entrega registrada em {date(p.delivered_at)}</p>
            )}
            <ul>
              {p.events.map((e, j) => (
                <li key={j}>
                  {shippingEvents[e.event] ?? e.event} · {date(e.received_at)}
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p>Aguardando a primeira etiqueta de envio.</p>
      )}
    </div>
  );
}
export default function CompanyOrders({ buyer = false }: { buyer?: boolean }) {
  const { user, userType } = useAuth();
  const [term, setTerm] = useState(""),
    [open, setOpen] = useState<string | null>(null);
  const orders = useQuery({
    queryKey: ["store-orders", user?.id, buyer],
    enabled: !!user,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("store_orders", {
        p_seller: !buyer,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = orders.data?.filter((o) =>
    [o.id, buyer ? o.shop : o.buyer_name, ...o.items.map((i) => i.name)]
      .join(" ")
      .toLocaleLowerCase("pt-BR")
      .includes(term.trim().toLocaleLowerCase("pt-BR")),
  );
  return (
    <Workspace
      area={buyer ? (areaForRole(userType) ?? "cliente") : "loja"}
      title={buyer ? "Minhas compras" : "Pedidos da loja"}
      subtitle={
        buyer
          ? "Consulte seus pedidos, produtos e entregas."
          : "Acompanhe as vendas recebidas pelo Instalei e o envio de cada pedido."
      }
    >
      {orders.isLoading ? (
        <p role="status">Consultando pedidos…</p>
      ) : orders.isError ? (
        <div role="alert">
          Não foi possível consultar seus pedidos.{" "}
          <button className="ux-link" onClick={() => void orders.refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : !orders.data?.length ? (
        <section className="ux-order-sheet">
          <Package aria-hidden="true" />
          <h2>
            {buyer
              ? "Você ainda não tem compras"
              : "Sua loja ainda não recebeu pedidos"}
          </h2>
          <p>
            O checkout com pagamento protegido está em preparação. As cotações
            continuam disponíveis no catálogo.
          </p>
          <Link className="ux-link" to={buyer ? "/store" : "/loja/products"}>
            {buyer ? "Ver catálogo" : "Ver meus produtos"}
          </Link>
        </section>
      ) : (
        <>
          <label className="ux-list-filter">
            Buscar pedido
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={
                buyer ? "Número, loja ou produto" : "Número, cliente ou produto"
              }
            />
          </label>
          <div className="ux-records">
            {rows?.map((order) => (
              <section className="ux-order-sheet" key={order.id}>
                <h2>Pedido {order.id.slice(0, 8).toUpperCase()}</h2>
                <p>
                  {buyer ? order.shop : order.buyer_name} ·{" "}
                  {date(order.created_at)}
                </p>
                <p>
                  <span className="portal-status" data-tone={statusTone(order.stage)}>{stages[order.stage] ?? "Em processamento"}</span>{" "}
                  <strong>{formatCurrency(order.total)}</strong>
                </p>
                <button
                  className="ux-link"
                  aria-expanded={open === order.id}
                  onClick={() => setOpen(open === order.id ? null : order.id)}
                >
                  {open === order.id
                    ? "Fechar detalhes"
                    : "Ver itens e rastreamento"}
                </button>
                {open === order.id && <Details order={order} />}
              </section>
            ))}
            {!rows?.length && <p>Nenhum pedido encontrado.</p>}
          </div>
        </>
      )}
    </Workspace>
  );
}
