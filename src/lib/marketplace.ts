import type { ProductCategory } from '@/types/marketplace';
export const categoryOptions: { value: ProductCategory; label: string }[] = [
  { value: 'tintas', label: 'Tintas' },
  { value: 'pet-film', label: 'PET film' },
  { value: 'solventes', label: 'Solventes' },
  { value: 'flush', label: 'Flush de limpeza' },
  { value: 'adesivos', label: 'Adesivos' },
  { value: 'lonas', label: 'Lonas' },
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
const materials = new Set(['tintas','pet-film','solventes','flush','adesivos','lonas']);
const equipment = new Set(['eco-solvente','sublimacao','cnc','equipamento-usado','outros','pecas-uv','pecas-dtf']);
export const categoryGroups = [
  {label:'Tintas e materiais', categories:categoryOptions.filter(c => materials.has(c.value))},
  {label:'Peças e componentes', categories:categoryOptions.filter(c => !materials.has(c.value) && !equipment.has(c.value))},
  {label:'Equipamentos e aplicações', categories:categoryOptions.filter(c => equipment.has(c.value))},
];
const productTypes: Record<ProductCategory, string[]> = {
  tintas: ['DTF têxtil', 'Sublimática', 'Eco-solvente', 'UV'],
  'pet-film': ['PET para DTF têxtil', 'Filme A para DTF UV', 'Filme B para DTF UV'],
  solventes: ['Para tintas', 'Para limpeza'],
  flush: ['Para tinta DTF', 'Para tinta UV', 'Para tinta eco-solvente'],
  adesivos: ['Vinil monomérico', 'Vinil polimérico', 'Vinil fundido'],
  lonas: ['Frontlight', 'Backlight', 'Mesh', 'Blockout'],
  sensores: ['Encoder', 'Fim de curso', 'Óptico', 'Presença de mídia'],
  damper: ['Simples', 'Duplo', 'Pressurizado'],
  capping: ['Individual', 'Duplo', 'Estação completa'],
  wiper: ['Lâmina', 'Conjunto completo'],
  'flat-cable': ['Para cabeça de impressão', 'Para placa'],
  'cabeca-impressao': ['Piezoelétrica', 'Térmica'],
  filtros: ['Disco', 'Cápsula', 'Em linha'],
  rolos: ['Pressão', 'Tração', 'Alimentação'],
  placas: ['Principal', 'Carro de impressão', 'Potência'],
  motores: ['Passo', 'Servo', 'Corrente contínua'],
  fusores: ['Unidade completa', 'Rolo fusor', 'Película'],
  bombas: ['Tinta', 'Limpeza', 'Vácuo'],
  correias: ['Dentada', 'Lisa'],
  'pecas-uv': ['Lâmpada UV', 'Módulo LED', 'Sistema de refrigeração'],
  'pecas-dtf': ['Agitador de tinta', 'Circulador de tinta', 'Resistência do forno'],
  'eco-solvente': ['Impressora', 'Peça de reposição', 'Suprimento'],
  sublimacao: ['Impressora sublimática', 'Calandra', 'Prensa térmica'],
  cnc: ['Router CNC', 'Spindle', 'Fresa'],
  'equipamento-usado': ['Impressora digital', 'Plotter de recorte', 'Router CNC', 'Máquina de corte a laser', 'Máquina de costura'],
  outros: [],
};
export function typesForCategory(category: string): string[] {
  return Object.prototype.hasOwnProperty.call(productTypes, category) ? productTypes[category as ProductCategory] : [];
}
export const dispatchLabel = (days: number | null) =>
  days == null ? null : days === 0 ? 'Postagem no mesmo dia útil' :
    'Postagem em até ' + days + (days === 1 ? ' dia útil' : ' dias úteis');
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
  tipo_peca: string | null;
  tipo_busca: string | null;
  codigo_peca: string | null;
  prazo_postagem_dias: number | null;
  retirada_local: boolean;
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

const marketPaymentLabels: Record<string, string> = {
  unavailable: 'Pré-pedido sem cobrança',
  ready: 'Aguardando início do pagamento',
  creating: 'Em conciliação com o Asaas',
  pending: 'Aguardando pagamento',
  received: 'Pagamento recebido · garantia a verificar',
  held: 'Pagamento recebido em garantia',
  review: 'Pagamento em análise',
  releasing: 'Entrega confirmada · aguardando confirmação do repasse',
  released: 'Repasse de teste confirmado pelo Asaas',
  expired: 'Pagamento encerrado',
  refunded: 'Estorno confirmado',
};
export const marketDeliveryLabels: Record<Exclude<DeliveryState, 'awaiting'>, string> = {
  complete: 'Comprador confirmou o recebimento de todas as peças.',
  partial: 'Comprador informou que faltaram peças.',
  damaged: 'Comprador informou um problema com as peças recebidas.',
  missing: 'Comprador informou que a compra não chegou.',
};

export function marketPaymentLabel(state: string, until?: string | null) {
  if (state === 'held' && (!until || until <= new Date().toISOString().slice(0, 10))) {
    return marketPaymentLabels.review;
  }
  return marketPaymentLabels[state] ?? 'Em análise';
}

export type MarketFinancialRow = Pick<MarketRequest, 'shop_id' | 'buyer_name' | 'created_at' | 'subtotal'> & {
  request_id: string;
  request_status: RequestStatus;
  total: number | null;
  method: CheckoutDetail['method'] | null;
  state: string | null;
  delivery_state: DeliveryState | null;
  escrow_until: string | null;
};
