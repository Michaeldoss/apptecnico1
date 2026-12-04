import type { ProductCategory } from '@/types/marketplace';
export const categoryOptions: { value: ProductCategory; label: string }[] = [
  { value: 'tintas', label: 'Tintas' },
  { value: 'damper', label: 'Dampers' },
  { value: 'capping', label: 'Cappings' },
  { value: 'wiper', label: 'Wipers' },
  { value: 'flat-cable', label: 'Flat Cables' },
  { value: 'cabeca-impressao', label: 'Cabeças de Impressão' },
  { value: 'filtros', label: 'Filtros' },
  { value: 'rolos', label: 'Rolos' },
  { value: 'placas', label: 'Placas' },
  { value: 'motores', label: 'Motores' },
  { value: 'sensores', label: 'Sensores' },
  { value: 'fusores', label: 'Fusores' },
  { value: 'bombas', label: 'Bombas' },
  { value: 'correias', label: 'Correias' },
  { value: 'pecas-uv', label: 'Peças UV' },
  { value: 'pecas-dtf', label: 'Peças DTF' },
  { value: 'eco-solvente', label: 'Eco-solvente' },
  { value: 'sublimacao', label: 'Sublimação' },
  { value: 'cnc', label: 'CNC' },
  { value: 'equipamento-usado', label: 'Máquina usada' },
  { value: 'outros', label: 'Outros' },
];
export const categoryLabel = (value: string | null) =>
  categoryOptions.find((category) => category.value === value)?.label ?? (value || 'Outros');
export const validProductId = (value: string | null): value is string =>
  !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const publicPhoto = (value: unknown): value is string =>
  typeof value === 'string' && /^(https:\/\/|data:image\/(png|webp|jpeg);base64,)/i.test(value);
export const normalizeSearch = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
export type MarketOffer = {
  id: string;
  loja_id: string;
  loja: string;
  cidade: string | null;
  estado: string | null;
  nome: string;
  marca: string | null;
  modelo: string | null;
  categoria: string | null;
  capa: string | null;
  preco: number;
  estoque: number | null;
  created_at: string;
  busca: string;
  modelos_compativeis: string[];
  modelos_busca: string[];
  preco_anterior: number | null;
};
export type RequestStatus = 'requested' | 'available' | 'cancelled' | 'unavailable';
export type MarketRequest = {
  id: string;
  batch_id: string;
  buyer_id: string;
  shop_id: string;
  buyer_name: string;
  shop_name: string;
  items: { id: string; name: string; price: number; quantity: number; referral?: string | null }[];
  subtotal: number;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
  fingerprint: string;
};

export type DeliveryState = 'awaiting' | 'complete' | 'partial' | 'damaged' | 'missing';
export type CheckoutDetail = {
 delivery_state: DeliveryState; delivery_recorded_at: string | null; escrow_until: string | null;
 request_id:string; buyer_id:string; shop_id:string; address:{cep:string;endereco:string;numero:string;complemento:string;bairro:string;cidade:string;estado:string};
 shipping:string; freight:number|null; days:number|null;total:number|null;method:'PIX'|'CREDIT_CARD'|'NONE';state:string;max_installments:number;preferred_method:'PIX'|'CREDIT_CARD'|'NONE';
};
