export const contracts = {
  clt: 'Efetivo (CLT)',
  pj: 'Prestação de serviço (PJ)',
  terceirizado: 'Terceirizado',
  temporario: 'Temporário',
  freelance: 'Freelance ou diária',
  estagio: 'Estágio',
} as const;
export const workplaces = { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' } as const;
export const applicationStages = {
  recebida: 'Candidatura recebida',
  em_analise: 'Em análise',
  entrevista: 'Entrevista',
  selecionada: 'Selecionada',
  nao_selecionada: 'Não selecionada',
  retirada: 'Retirada',
} as const;
export type ApplicationStage = keyof typeof applicationStages;
export type JobDraft = {
  titulo: string;
  vinculo: keyof typeof contracts;
  modalidade: keyof typeof workplaces;
  cidade: string;
  uf: string;
  descricao: string;
  remuneracao: string;
};
export type Job = JobDraft & { id: string; empresa: string; aberta: boolean; publicada_em: string };
export type Application = {
  id: string;
  vaga_id: string;
  candidato_id: string;
  empresa_id: string;
  nome: string;
  apresentacao: string;
  situacao: ApplicationStage;
  enviada_em: string;
};
export type JobMessage = {
  id: string;
  candidatura_id: string;
  autor_id: string;
  texto: string;
  criada_em: string;
};
