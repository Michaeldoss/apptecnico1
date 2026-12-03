export interface StoreOrder {
  id: string;
  created_at: string;
  stage: string;
  total: number;
  refunded: number;
  freight: number;
  address: string;
  method: string;
  tracking?: string | null;
  buyer_name: string;
  shop: string;
  items: { name: string; price: number; qty: number }[];
}
export interface StoreParcel {
  tracking: string | null;
  delivered_at: string | null;
  events: { event: string; received_at: string }[];
}

export const storeOrderStages: Record<string, string> = {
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
