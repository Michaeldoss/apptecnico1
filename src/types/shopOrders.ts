export interface StoreOrder {
  id: string;
  created_at: string;
  stage: string;
  total: number;
  refunded: number;
  freight: number;
  address: string;
  method: string;
  buyer_name: string;
  shop: string;
  items: { name: string; price: number; qty: number }[];
}
export interface StoreParcel {
  tracking: string | null;
  delivered_at: string | null;
  events: { event: string; received_at: string }[];
}
