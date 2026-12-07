import { supabase } from '@/integrations/supabase/client';

export type Area = 'cliente' | 'tecnico' | 'loja';
export const categories = {
  identidade: 'Documento de identidade com foto',
  endereco: 'Comprovante de endereço',
  empresa: 'Comprovante de inscrição do CNPJ',
  representacao: 'Contrato social, CCMEI ou procuração',
  qualificacao: 'Certificado de formação ou comprovante de experiência',
  registro: 'Comprovante do registro profissional',
};
export type Category = keyof typeof categories;
export const stages = {
  rascunho: 'Em preenchimento', analise: 'Em análise', ajustes: 'Correção solicitada', aprovado: 'Identidade aprovada',
};
export type Sheet = {
  versao: number; nome: string; documento: string; pessoa: 'PF' | 'PJ'; responsavel: string;
  atividade: string; registro: string; emissor: string; estado: keyof typeof stages; motivo: string; perfil: Area;
};
export type Verification = { ficha: Sheet | null; arquivos: Category[]; revisor: boolean; exigida: boolean };
export type Review = Sheet & { conta: string; cadastro: string; arquivos: Category[] };

export async function myVerification() {
  const { data, error } = await supabase.rpc('cadastro_verificacao');
  if (error) throw error;
  return data as unknown as Verification;
}
export function verificationError(e: unknown) {
  return e && typeof e === 'object' && 'message' in e && typeof e.message === 'string'
    ? e.message : 'Não foi possível concluir. Tente novamente.';
}
export function requiredFiles(person: string, area: Area, registration: string): Category[] {
  const files: Category[] = ['identidade', 'endereco'];
  if (person === 'PJ') files.push('empresa', 'representacao');
  if (area === 'tecnico') {
    files.push('qualificacao');
    if (registration) files.push('registro');
  }
  return files;
}
