export type ReputationRole = 'loja' | 'tecnico' | 'cliente';
export type ReviewContext = 'servico' | 'marketplace' | 'loja';
export interface Review {
  id: string; score: number; body: string; reply: string | null; created_at: string;
  context: ReviewContext; author_role: string; mine: boolean;
}
export interface SocialProfile {
  name: string; image: string | null; bio: string | null; since: string; city?: string; state?: string;
  about?: string; skills?: string[]; count: number; mean: number | null; rows: Review[];
}
export interface ReviewOrder {
  eligible: boolean; sandbox: boolean; role: ReputationRole; other: string;
  mine: {score: number; body: string; hidden: boolean} | null;
}
export interface ReviewFlag { id: string; score: number; body: string; reply: string | null; reason: string; filed_at: string }
