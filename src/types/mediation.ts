export type MediationCase = {
  id: string;
  ordem_id: string;
  cliente_id: string;
  tecnico_id: string;
  autor_id: string;
  tipo: string;
  versao_ordem: number;
  aberta_em: string;
  prazo_resposta: string;
  pos_envio: boolean;
  estado: string;
  versao: number;
  acordo: string | null;
  proponente: string | null;
  primeiro_revisor: string | null;
  encerrada_em: string | null;
};
export type MediationEntry = {
  id: string;
  mediacao_id: string;
  autor_id: string;
  papel: string;
  evento: string;
  descricao: string;
  mensagem_id: string | null;
  registrada_em: string;
};
export type MediationRecord = MediationCase & {
  manifestacoes_mediacao_os: MediationEntry[];
};
