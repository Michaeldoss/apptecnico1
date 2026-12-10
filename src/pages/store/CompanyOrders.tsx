import { matchesQueue, queues } from '@/lib/seller';
import './seller.css';
import { ReviewForm } from '@/components/reputation/Reputation';
import OrderDocuments from '@/components/service-orders/OrderDocuments';
import Questions from '@/pages/marketplace/Questions';
import Requests from '@/pages/marketplace/Requests';
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useStoreOrders } from "@/hooks/useStoreOrders";
import { useQuery } from "@tanstack/react-query";
import { statusTone } from '@/lib/status-tone';
import "./purchase-progress.css";
import { Package } from "lucide-react";
import Workspace from "@/components/layout/Workspace";
import { areaForRole } from "@/components/layout/navigation";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency } from "@/lib/format";
import { supabase } from "@/integrations/supabase/client";
import { storeOrderStages as stages, type StoreOrder } from "@/types/shopOrders";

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
function Progress({order}:{order:StoreOrder}){
  const pickup=order.method==='pickup';
  const steps=[['waiting','Pedido'],['paid','Pagamento'],['preparing','Separação'],pickup?['ready','Retirada']:['shipped','Envio'],['completed','Conclusão']];
  const current=steps.findIndex(([stage])=>stage===order.stage);
  if(current<0)return null;
  return <ol className="purchase-progress" aria-label="Andamento do pedido">
    {steps.map(([stage,label],i)=><li key={stage} aria-current={i===current?'step':undefined} data-past={i<current}>
      <span>{i<current?'✓':i+1}</span>{label}
    </li>)}
  </ol>;
}
function Details({ order, buyer }: { order: StoreOrder; buyer:boolean }) {
  const { user } = useAuth();
  const parcels = useQuery({
    queryKey: ["store-parcels", user?.id, order.id],
    enabled: order.method !== "pickup",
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
      {order.stage==="completed" && <ReviewForm context="loja" id={order.id}/>}
      <OrderDocuments order={order.id} technician={!buyer} context="loja"/>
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
      {order.method === "pickup" ? (
        <p>{order.stage === "ready" ? "O pedido está disponível para retirada."
          : order.stage === "completed" ? "Retirada concluída."
          : "Modalidade escolhida: retirada no local."}</p>
      ) : parcels.isPending ? (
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
            <ul className="parcel-events">
              {[...p.events].sort((a,b)=>Date.parse(b.received_at)-Date.parse(a.received_at)).map((e, j) => (
                <li key={j}>
                  {shippingEvents[e.event] ?? e.event} · {date(e.received_at)}
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p>{order.tracking ? "Rastreamento: " + order.tracking
          : ["cancelled", "expired", "refunded", "completed", "refund_due"].includes(order.stage) ? "Nenhuma etiqueta registrada para este pedido."
          : order.stage === "waiting" ? "O envio aguarda a confirmação do pagamento."
          : "Aguardando a primeira etiqueta de envio."}</p>
      )}
    </div>
  );
}
export default function CompanyOrders({ buyer = false }: { buyer?: boolean }) {
  const { userType } = useAuth();
  const [params, setParams] = useSearchParams();
  const filter = params.get('fila') ?? '';
  const queue = !buyer && Object.keys(queues).includes(filter) ? filter : 'todos';
  const open = params.get("pedido");
  const [term, setTerm] = useState("");
  const orders = useStoreOrders(buyer);
  const ready = orders.isSuccess;
  useEffect(() => {
    if (open && ready) document.getElementById('pedido-' + open)?.scrollIntoView({block: 'nearest'});
  }, [open, ready]);
  const rows = orders.data?.filter((o) =>
    matchesQueue(o,queue) && [o.id, buyer ? o.shop : o.buyer_name, ...o.items.map((i) => i.name)]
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
      {!buyer && <nav className="seller-tabs" aria-label="Filtrar pedidos">
        {Object.entries(queues).map(([key,label])=>
          <Link key={key} aria-current={queue===key?'page':undefined}
            onClick={()=>setTerm('')} to={key==='todos'?'/loja/orders':'/loja/orders?fila='+key}>
            {label}
          </Link>)}
      </nav>}
      {(queue==='todos'||queue==='conferir') && <Requests buyer={buyer} pendingOnly={queue==='conferir'}/>}
      {queue==='todos' && <Questions seller={!buyer}/>}
      {queue==='conferir' ? null : orders.isLoading ? (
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
              ? "Nenhuma compra enviada"
              : "Nenhum envio registrado pela loja"}
          </h2>
          <p>
            Pedidos liberados para envio e o histórico de entregas aparecem aqui.
          </p>
          <Link className="ux-link" to={buyer ? "/marketplace" : "/loja/products"}>
            {buyer ? "Explorar Marketplace" : "Ver meus anúncios"}
          </Link>
        </section>
      ) : (
        <>
          <label className="ux-list-filter">
            {buyer ? "Buscar pedido" : "Buscar nos pedidos da loja"}
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={
                buyer ? "Número, loja ou produto" : "Número, cliente ou produto"
              }
            />
          </label>
          {!buyer && <p className="seller-note" role="status">{rows?.length} de {orders.data.length} pedidos da loja · {formatCurrency((rows??[]).reduce((total,o)=>total+(queue==='estornos'?o.refunded||0:o.total),0))} {queue==='estornos'?'em estornos registrados':'em pedidos, incluindo frete'}</p>}
          <div className="ux-records">
            {open && !orders.data.some(o => o.id === open) && <p role="status">Este pedido não está disponível nesta conta.</p>}
            {rows?.map((order) => (
              <section className="ux-order-sheet" id={'pedido-' + order.id} key={order.id}>
                <h2>Pedido {order.id.slice(0, 8).toUpperCase()}</h2>
                <p>
                  {buyer ? order.shop : order.buyer_name} ·{" "}
                  {date(order.created_at)}
                </p>
                <p>
                  <span className="portal-status" data-tone={statusTone(order.stage)}>{stages[order.stage] ?? "Em processamento"}</span>{" "}
                  <strong>{formatCurrency(order.total)}</strong>
                </p>
                {!buyer && <p><strong>{order.method==="pickup" ? "Retirada na loja" : "Entrega"}</strong>{order.tracking && order.method!=="pickup" && <> · Rastreio {order.tracking}</>}</p>}
                <Progress order={order}/>
                <p className="purchase-items">{order.items.map(i=>i.qty+' × '+i.name).join(' · ')}</p>
                <button
                  className="ux-link"
                  aria-expanded={open === order.id}
                  onClick={() => setParams(previous => {
                    const next = new URLSearchParams(previous);
                    if (open === order.id) next.delete("pedido"); else next.set("pedido", order.id);
                    return next;
                  })}
                >
                  {open === order.id
                    ? "Fechar detalhes"
                    : order.method === "pickup" ? "Ver itens e retirada" : "Ver itens e rastreamento"}
                </button>
                {open === order.id && <Details order={order} buyer={buyer} />}
              </section>
            ))}
            {!rows?.length && <p>Nenhum pedido encontrado.</p>}
          </div>
        </>
      )}
    </Workspace>
  );
}
