import { supabase } from '@/integrations/supabase/client';

export type Area = 'cliente' | 'tecnico' | 'loja';
export const categories = {
  identidade: 'Documento de identidade com foto',
  endereco: 'Comprovante de endereço',
  empresa: 'Comprovante de inscrição do CNPJ',
  constitutivo: 'Contrato social ou ato constitutivo da empresa',
  representacao: 'Procuração do representante',
  selfie: 'Selfie segurando o documento com foto',
  qualificacao: 'Certificados ou comprovantes de atividade',
  registro: 'Comprovante do registro profissional',
};
export type Category = keyof typeof categories;
export const stages = {
  rascunho: 'Em preenchimento', analise: 'Em análise', ajustes: 'Correção solicitada', aprovado: 'Identidade aprovada',
};
export type Sheet = {
  pontos: number; complementos_aprovados: Category[]; complemento_em_analise: boolean; parecer_complemento: string;
  cpf_responsavel: string; constituicao: string; vinculo: string; inscricao_estadual: string;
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
export const extras: Category[] = ['selfie','qualificacao','registro'];
export function requiredFiles(person: string, relationship?: string): Category[] {
  const files: Category[] = ['identidade','endereco'];
  if (person==='PJ') {
    files.push('empresa','constitutivo');
    if (relationship==='procurador') files.push('representacao');
  }
  return files;
}
export function documentLabel(category:Category, sheet?: Sheet | null) {
  if(category==='constitutivo' && sheet?.constituicao==='mei') return 'Certificado de Condição de MEI (CCMEI)';
  if(category==='identidade' && sheet?.pessoa==='PJ') return 'Documento com foto do representante';
  return categories[category];
}
