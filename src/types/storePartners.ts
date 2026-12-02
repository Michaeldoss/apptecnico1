export interface PartnerShop {
  shop_id: string;
  shop: string;
  city: string | null;
  state: string | null;
  products: number;
}
export interface PartnerOffer extends Omit<PartnerShop, 'products'> {
  invite_only: boolean;
  product_id: string;
  product: string;
  price: number;
  description: string | null;
  photo: string | null;
  rate: number;
}
export interface PartnerLink {
  link_id: string;
  shop_id: string;
  shop: string | null;
  product_id: string;
  product: string;
  rate: number | null;
  active: boolean;
}
export interface SellerProduct {
  private: boolean;
  invites: string[];
  product_id: string;
  product: string;
  price: number;
  listed: boolean;
  active: boolean;
  rate: number | null;
}
export interface QuoteProgress {
  id: string;
  product: string;
  date: string;
  order: string | null;
  rate: number;
  commission: number | null;
  amount: number | null;
  stage: string;
  credited: number;
  refunded: number;
  protected_until: string | null;
  paid_at: string | null;
  source: string | null;
}
export interface SellerQuote extends QuoteProgress {
  reference: string | null;
  affiliate: string;
  buyer: string;
  email: string;
}
export interface SellerProgram {
  reserve: number;
  has_key: boolean;
  topups: {
    id: string;
    amount: number;
    checkout: string | null;
    credited: number;
    created_at: string;
    reconciled: boolean;
  }[];
  enabled: boolean;
  products: SellerProduct[];
  quotes: SellerQuote[];
}
