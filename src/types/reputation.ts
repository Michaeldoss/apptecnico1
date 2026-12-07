export type ReputationRole = 'loja' | 'tecnico' | 'cliente';
export type ReviewContext = 'servico' | 'marketplace' | 'loja';
export interface Review {
  id: string; score: number; body: string; reply: string | null; created_at: string;
  context: ReviewContext; author_role: string; mine: boolean;
}
export type StorefrontStyle = {
  title: string; tagline: string; color: string; align: 'left' | 'center' | 'right'; shape: 'round' | 'soft' | 'wide';
  height: number; size: number; zoom: number; x: number; y: number; coverZoom: number; coverX: number; coverY: number;
};
export type Training = {kind:'curso'|'certificado'; title:string; issuer:string; year:string};
export interface SocialProfile {
  equipe?:import('@/components/assistance/team').MemberCard[]; oferece_assistencia?:boolean;
  training?:Training[]; checks?:{identity?:boolean;qualification?:boolean;registration?:boolean};
  completed?:number; company?:string|null; distribution?:number[]|null;
  storefront?: {style: Partial<StorefrontStyle>; cover: string | null; baseLogo: string | null; revision: number};
  name: string; image: string | null; bio: string | null; since: string; city?: string; state?: string;
  about?: string; skills?: string[]; count: number; mean: number | null; rows: Review[];
}
export interface ReviewOrder {
  eligible: boolean; sandbox: boolean; role: ReputationRole; other: string;
  mine: {score: number; body: string; hidden: boolean} | null;
}
export interface ReviewFlag { id: string; score: number; body: string; reply: string | null; reason: string; filed_at: string }

export interface TechnicianPreview {
  id: string;
  photo: string | null;
  bio: string | null;
  experience: number | null;
  verified: boolean | null;
  excerpt: string | null;
  excerpt_score: number | null;
  ratings: number[];
}
