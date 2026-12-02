export interface PartnerShop {
  shop_id: string;
  shop: string;
  city: string | null;
  state: string | null;
  products: number;
}
export interface PartnerOffer extends Omit<PartnerShop, 'products'> {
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
  product_id: string;
  product: string;
  price: number;
  listed: boolean;
  active: boolean;
  rate: number | null;
}
export interface SellerQuote {
  affiliate: string;
  id: string;
  product: string;
  buyer: string;
  email: string;
  date: string;
  rate: number;
  order: string | null;
  commission: number | null;
}
export interface SellerProgram {
  enabled: boolean;
  products: SellerProduct[];
  quotes: SellerQuote[];
}
