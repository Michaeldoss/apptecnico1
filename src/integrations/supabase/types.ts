import type { Post, Comment } from '@/types/community';
import type { Performance } from '@/lib/technician-ranking';
import type { Coverage } from '@/lib/service-coverage';
import type { StorefrontStyle, SocialProfile, ReviewOrder, ReviewFlag } from '@/types/reputation';
import type { MarketOffer, MarketRequest, CheckoutDetail, MarketFinancialRow } from '@/lib/marketplace';
import type { MediationCase, MediationEntry } from '@/types/mediation'
import type { Job, JobDraft, Application, JobMessage } from '@/types/opportunities'
import type {StoreOrder,StoreParcel} from '@/types/shopOrders'
import type {PartnerShop,PartnerOffer,PartnerLink,SellerProgram,QuoteProgress} from '@/types/storePartners'
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      comunidade_salvos:{Row:{usuario:string;chave:string;post:string|null;criado:string};Insert:{chave:string;post:string|null};Update:never;Relationships:[{foreignKeyName:'comunidade_salvos_post_fkey';columns:['post'];isOneToOne:false;referencedRelation:'comunidade_posts';referencedColumns:['id']}]}
      comunidade_curtidas:{Row:{post:string;autor:string};Insert:{post:string};Update:never;Relationships:[]}
      comunidade_previa_curtidas:{Row:{post:string;autor:string};Insert:{post:string};Update:never;Relationships:[]}
      preferencias_comunidade: { Row:{usuario:string;exibir:boolean};Insert:{usuario:string;exibir:boolean};Update:{exibir:boolean};Relationships:[] }
      comunidade_seguidos: {Row:{seguidor:string;perfil:string}; Insert:{perfil:string};Update:never;Relationships:[]}
      comunidade_posts: { Row: Post; Insert: Pick<Post,'id'|'legenda'|'story'|'arquivos'|'produto'>; Update: never; Relationships: [] }
      comunidade_comentarios: { Row: Comment; Insert: Pick<Comment,'post'|'texto'>; Update: never; Relationships: [] }
      comunidade_previa_comentarios: { Row: Comment; Insert: Pick<Comment,'post'|'texto'>; Update: never; Relationships: [] }
      cobertura_tecnicos: { Row: Coverage & {tecnico_id:string}; Insert: Coverage & {tecnico_id:string}; Update: Partial<Coverage>; Relationships:[] }
      market_checkout_details: { Row: CheckoutDetail; Insert:never; Update:never; Relationships:[] }
      marketplace_questions: { Row: { id:string; shop_id:string; buyer_id:string; product_id:string; product_name:string; question:string; answer:string|null; created_at:string; answered_at:string|null }; Insert:never; Update:never; Relationships:[] }
      marketplace_requests: { Row: MarketRequest; Insert: never; Update: never; Relationships: [] }
      vagas: {
        Row: Job & {empresa_id:string}
        Insert: JobDraft & {id?:string}
        Update: Partial<JobDraft> & {aberta?:boolean}
        Relationships: []
      }
      vaga_candidaturas: {
        Row: Application
        Insert: Pick<Application,'vaga_id'|'nome'|'apresentacao'>
        Update: Pick<Application,'situacao'>
        Relationships: [{foreignKeyName:'vaga_candidaturas_vaga_id_fkey';columns:['vaga_id'];isOneToOne:false;referencedRelation:'vagas';referencedColumns:['id']}]
      }
      vaga_mensagens: {
        Row: JobMessage
        Insert: Pick<JobMessage,'id'|'candidatura_id'|'texto'>
        Update: never
        Relationships: []
      }
      sugestoes_orcamento_os: {
        Row: {id:string;ordem_id:string;cliente_id:string;tecnico_id:string;orcamento_anterior:string|null;valor:number;observacao:string;criada_em:string}
        Insert: never
        Update: never
        Relationships: []
      }
      aceites_pagamento_os: {
        Row: {orcamento_id:string;cliente_id:string;tecnico_id:string;forma:number;entrada:number;saldo:number;registrado_em:string}
        Insert: never
        Update: never
        Relationships: [{foreignKeyName:'aceites_pagamento_os_orcamento_id_fkey';columns:['orcamento_id'];isOneToOne:true;referencedRelation:'orcamentos';referencedColumns:['id']}]
      }
      mediacoes_os: {
        Row:MediationCase
        Insert:never
        Update:never
        Relationships:[]
      }
      manifestacoes_mediacao_os: {
        Row:MediationEntry
        Insert:never
        Update:never
        Relationships:[{foreignKeyName:'manifestacoes_mediacao_os_mediacao_id_fkey';columns:['mediacao_id'];isOneToOne:false;referencedRelation:'mediacoes_os';referencedColumns:['id']}]
      }
      faltas_tecnicas_os: {
        Row: {ordem_id:string;cliente_id:string;tecnico_id:string;relato:string;situacao:string;registrada_em:string;decisao:string|null;decidida_em:string|null}
        Insert: never
        Update: never
        Relationships: []
      }
      taxas_visita_os: {
        Row: {id:string; ordem_id:string; tecnico_id:string; cliente_id:string; tipo:string; valor:number; descricao:string; decisao:string; proposta_em:string; decidida_em:string|null; realizada_em:string|null; comprovacao:string|null;confirmada_cliente_em:string|null}
        Insert: never
        Update: never
        Relationships: []
      }
      avisos_os: {
        Row: { id: string; destinatario: string; papel: string; ordem_id: string; evento: string; origem: string; titulo: string; mensagem_id: string | null; criado_em: string; lido_em: string | null }
        Insert: never
        Update: never
        Relationships: [{foreignKeyName: "avisos_os_ordem_id_fkey"; columns: ["ordem_id"]; isOneToOne: false; referencedRelation: "ordens_servico"; referencedColumns: ["id"]}]
      }
      portal_equipamentos: {
        Row: {id:number;owner_id:string;nome:string;tipo:string;marca:string;modelo:string;serie:string;compra:string|null;ultima_manutencao:string|null;situacao:string;notas:string}
        Insert: {owner_id:string;nome:string;tipo:string;marca?:string;modelo?:string;serie?:string;compra?:string|null;ultima_manutencao?:string|null;situacao?:string;notas?:string}
        Update: Partial<Database['public']['Tables']['portal_equipamentos']['Insert']>
        Relationships: []
      }
      admins: {
        Row: {
          ativo: boolean | null
          created_at: string
          email: string
          foto_perfil_url: string | null
          id: string
          nome: string
          perfil_completo: boolean | null
          telefone: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean | null
          created_at?: string
          email: string
          foto_perfil_url?: string | null
          id?: string
          nome: string
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean | null
          created_at?: string
          email?: string
          foto_perfil_url?: string | null
          id?: string
          nome?: string
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      affiliate_profiles: {
        Row: {
          affiliate_since: string
          affiliate_slug: string
          commission_paid: number | null
          commission_pending: number | null
          created_at: string
          id: string
          is_active: boolean
          total_commission: number | null
          total_sales: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          affiliate_since?: string
          affiliate_slug: string
          commission_paid?: number | null
          commission_pending?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          total_commission?: number | null
          total_sales?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          affiliate_since?: string
          affiliate_slug?: string
          commission_paid?: number | null
          commission_pending?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          total_commission?: number | null
          total_sales?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      affiliate_sales: {
        Row: {
          affiliate_id: string
          buyer_id: string | null
          commission_percent: number
          commission_value: number
          created_at: string
          id: string
          order_id: string | null
          origin: string
          product_id: string | null
          product_name: string
          seller_id: string | null
          seller_name: string | null
          sale_amount: number
          status: string
          updated_at: string
        }
        Insert: {
          affiliate_id: string
          buyer_id?: string | null
          commission_percent: number
          commission_value: number
          created_at?: string
          id?: string
          order_id?: string | null
          origin?: string
          product_id?: string | null
          product_name: string
          seller_id?: string | null
          seller_name?: string | null
          sale_amount: number
          status?: string
          updated_at?: string
        }
        Update: {
          affiliate_id?: string
          buyer_id?: string | null
          commission_percent?: number
          commission_value?: number
          created_at?: string
          id?: string
          order_id?: string | null
          origin?: string
          product_id?: string | null
          product_name?: string
          seller_id?: string | null
          seller_name?: string | null
          sale_amount?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_sales_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliate_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_withdrawals: {
        Row: {
          affiliate_id: string
          amount: number
          created_at: string
          id: string
          payment_details: Json | null
          payment_method: string
          processed_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          affiliate_id: string
          amount: number
          created_at?: string
          id?: string
          payment_details?: Json | null
          payment_method?: string
          processed_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          affiliate_id?: string
          amount?: number
          created_at?: string
          id?: string
          payment_details?: Json | null
          payment_method?: string
          processed_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_withdrawals_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliate_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      carteira_cliente: {
        Row: {
          cliente_id: string
          created_at: string
          id: string
          saldo: number
          saldo_bloqueado: number
          updated_at: string
        }
        Insert: {
          cliente_id: string
          created_at?: string
          id?: string
          saldo?: number
          saldo_bloqueado?: number
          updated_at?: string
        }
        Update: {
          cliente_id?: string
          created_at?: string
          id?: string
          saldo?: number
          saldo_bloqueado?: number
          updated_at?: string
        }
        Relationships: []
      }
      carteira_movimentacoes: {
        Row: {
          checkout_url: string | null
          valor_creditado: number
          provedor_atualizado_em: string | null
          carteira_id: string
          created_at: string
          descricao: string | null
          id: string
          mercadopago_payment_id: string | null
          referencia_id: string | null
          referencia_tipo: string | null
          saldo_anterior: number
          saldo_posterior: number
          status: string
          tipo: string
          valor: number
        }
        Insert: {
          checkout_url?: string | null
          valor_creditado?: number
          provedor_atualizado_em?: string | null
          carteira_id: string
          created_at?: string
          descricao?: string | null
          id?: string
          mercadopago_payment_id?: string | null
          referencia_id?: string | null
          referencia_tipo?: string | null
          saldo_anterior: number
          saldo_posterior: number
          status?: string
          tipo: string
          valor: number
        }
        Update: {
          checkout_url?: string | null
          valor_creditado?: number
          provedor_atualizado_em?: string | null
          carteira_id?: string
          created_at?: string
          descricao?: string | null
          id?: string
          mercadopago_payment_id?: string | null
          referencia_id?: string | null
          referencia_tipo?: string | null
          saldo_anterior?: number
          saldo_posterior?: number
          status?: string
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "carteira_movimentacoes_carteira_id_fkey"
            columns: ["carteira_id"]
            isOneToOne: false
            referencedRelation: "carteira_cliente"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          empresa: string | null
          contato_local: string | null
          canal_preferido: string | null
          horario_atendimento: string | null
          referencia_endereco: string | null
          ativo: boolean | null
          bairro: string | null
          cep: string | null
          cidade: string | null
          complemento: string | null
          cpf_cnpj: string | null
          created_at: string
          dados_bancarios: Json | null
          documentos_url: Json | null
          email: string
          endereco: string | null
          estado: string | null
          foto_perfil_url: string | null
          id: string
          nome: string
          nota_perfil: number | null
          numero: string | null
          perfil_completo: boolean | null
          telefone: string | null
          updated_at: string
        }
        Insert: {
          empresa?: string | null
          contato_local?: string | null
          canal_preferido?: string | null
          horario_atendimento?: string | null
          referencia_endereco?: string | null
          ativo?: boolean | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          complemento?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          dados_bancarios?: Json | null
          documentos_url?: Json | null
          email: string
          endereco?: string | null
          estado?: string | null
          foto_perfil_url?: string | null
          id?: string
          nome: string
          nota_perfil?: number | null
          numero?: string | null
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          empresa?: string | null
          contato_local?: string | null
          canal_preferido?: string | null
          horario_atendimento?: string | null
          referencia_endereco?: string | null
          ativo?: boolean | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          complemento?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          dados_bancarios?: Json | null
          documentos_url?: Json | null
          email?: string
          endereco?: string | null
          estado?: string | null
          foto_perfil_url?: string | null
          id?: string
          nome?: string
          nota_perfil?: number | null
          numero?: string | null
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      lojas: {
        Row: {
          usar_caixas_frete: boolean
          caixas_frete: Json | null
          caixa_padrao_frete: Json | null
          cep_postagem: string | null
          ativo: boolean | null
          bairro: string | null
          cep: string | null
          cidade: string | null
          cnpj: string | null
          complemento: string | null
          created_at: string
          dados_bancarios: Json | null
          descricao: string | null
          documentos_url: Json | null
          email: string
          endereco: string | null
          estado: string | null
          id: string
          logo_url: string | null
          nome_contato: string
          nome_empresa: string
          nota_perfil: number | null
          numero: string | null
          perfil_completo: boolean | null
          telefone: string | null
          updated_at: string
          verificado: boolean | null
        }
        Insert: {
          usar_caixas_frete?: boolean
          caixas_frete?: Json | null
          caixa_padrao_frete?: Json | null
          cep_postagem?: string | null
          ativo?: boolean | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          complemento?: string | null
          created_at?: string
          dados_bancarios?: Json | null
          descricao?: string | null
          documentos_url?: Json | null
          email: string
          endereco?: string | null
          estado?: string | null
          id?: string
          logo_url?: string | null
          nome_contato: string
          nome_empresa: string
          nota_perfil?: number | null
          numero?: string | null
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
          verificado?: boolean | null
        }
        Update: {
          usar_caixas_frete?: boolean
          caixas_frete?: Json | null
          caixa_padrao_frete?: Json | null
          cep_postagem?: string | null
          ativo?: boolean | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          complemento?: string | null
          created_at?: string
          dados_bancarios?: Json | null
          descricao?: string | null
          documentos_url?: Json | null
          email?: string
          endereco?: string | null
          estado?: string | null
          id?: string
          logo_url?: string | null
          nome_contato?: string
          nome_empresa?: string
          nota_perfil?: number | null
          numero?: string | null
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
          verificado?: boolean | null
        }
        Relationships: []
      }
      orcamentos: {
        Row: {
          formas_propostas: number[] | null
          pct_entrada_deslocamento: number | null
          pct_entrada_mao_obra: number | null
          pct_entrada_pecas: number | null
          entrada_proposta: number | null
          cliente_id: string | null
          created_at: string
          data_aprovacao: string | null
          data_validade: string | null
          desconto_percentual: number | null
          desconto_valor: number | null
          descricao: string | null
          despesas_extras: Json | null
          dias_trabalho: number | null
          distancia_km: number | null
          horas_mao_obra: number | null
          id: string
          itens_pecas: Json | null
          observacoes: string | null
          ordem_servico_id: string | null
          status: string | null
          tecnico_id: string
          titulo: string
          updated_at: string
          valor_alimentacao: number | null
          deslocamento_gratuito: boolean | null
          valor_deslocamento: number | null
          valor_hora_mao_obra: number | null
          valor_hospedagem: number | null
          valor_subtotal: number | null
          valor_total: number | null
          valor_total_despesas: number | null
          valor_total_mao_obra: number | null
          valor_total_pecas: number | null
          valor_visita: number | null
        }
        Insert: {
          formas_propostas?: number[] | null
          pct_entrada_deslocamento?: number | null
          pct_entrada_mao_obra?: number | null
          pct_entrada_pecas?: number | null
          cliente_id?: string | null
          created_at?: string
          data_aprovacao?: string | null
          data_validade?: string | null
          desconto_percentual?: number | null
          desconto_valor?: number | null
          descricao?: string | null
          despesas_extras?: Json | null
          dias_trabalho?: number | null
          distancia_km?: number | null
          horas_mao_obra?: number | null
          id?: string
          itens_pecas?: Json | null
          observacoes?: string | null
          ordem_servico_id?: string | null
          status?: string | null
          tecnico_id: string
          titulo: string
          updated_at?: string
          valor_alimentacao?: number | null
          deslocamento_gratuito?: boolean | null
          valor_deslocamento?: number | null
          valor_hora_mao_obra?: number | null
          valor_hospedagem?: number | null
          valor_subtotal?: number | null
          valor_total?: number | null
          valor_total_despesas?: number | null
          valor_total_mao_obra?: number | null
          valor_total_pecas?: number | null
          valor_visita?: number | null
        }
        Update: {
          formas_propostas?: number[] | null
          pct_entrada_deslocamento?: number | null
          pct_entrada_mao_obra?: number | null
          pct_entrada_pecas?: number | null
          cliente_id?: string | null
          created_at?: string
          data_aprovacao?: string | null
          data_validade?: string | null
          desconto_percentual?: number | null
          desconto_valor?: number | null
          descricao?: string | null
          despesas_extras?: Json | null
          dias_trabalho?: number | null
          distancia_km?: number | null
          horas_mao_obra?: number | null
          id?: string
          itens_pecas?: Json | null
          observacoes?: string | null
          ordem_servico_id?: string | null
          status?: string | null
          tecnico_id?: string
          titulo?: string
          updated_at?: string
          valor_alimentacao?: number | null
          deslocamento_gratuito?: boolean | null
          valor_deslocamento?: number | null
          valor_hora_mao_obra?: number | null
          valor_hospedagem?: number | null
          valor_subtotal?: number | null
          valor_total?: number | null
          valor_total_despesas?: number | null
          valor_total_mao_obra?: number | null
          valor_total_pecas?: number | null
          valor_visita?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "orcamentos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_ordem_servico_id_fkey"
            columns: ["ordem_servico_id"]
            isOneToOne: false
            referencedRelation: "ordens_servico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_tecnico_id_fkey"
            columns: ["tecnico_id"]
            isOneToOne: false
            referencedRelation: "tecnicos"
            referencedColumns: ["id"]
          },
        ]
      }
      etapas_ordem_servico: {
        Row: {
          ordem_id: string
          versao: number
          situacao: string
          autor_id: string
          autor_tipo: string
          relato: string | null
          registrado_em: string
        }
        Insert: {
          ordem_id: string
          versao: number
          situacao: string
          autor_id: string
          autor_tipo: string
          relato?: string | null
          registrado_em?: string
        }
        Update: {
          ordem_id?: string
          versao?: number
          situacao?: string
          autor_id?: string
          autor_tipo?: string
          relato?: string | null
          registrado_em?: string
        }
        Relationships: [{ foreignKeyName: "etapas_ordem_servico_ordem_id_fkey"; columns: ["ordem_id"]; isOneToOne: false; referencedRelation: "ordens_servico"; referencedColumns: ["id"] }]
      }
      leituras_mensagens_os: {
        Row: { mensagem_id: string; lida_em: string }
        Insert: { mensagem_id: string }
        Update: never
        Relationships: [{ foreignKeyName: "leituras_mensagens_os_mensagem_id_fkey"; columns: ["mensagem_id"]; isOneToOne: true; referencedRelation: "mensagens_os"; referencedColumns: ["id"] }]
      }
      mensagens_os: {
        Row: { id: string; ordem_id: string; tecnico_id: string; autor_id: string; criada_em: string; texto: string; foto: string | null; tem_foto: boolean; audio: string | null; audio_tipo: string | null; tem_audio: boolean }
        Insert: { id: string; ordem_id: string; tecnico_id: string; texto?: string; foto?: string | null; audio?: string | null; audio_tipo?: string | null }
        Update: never
        Relationships: [{ foreignKeyName: "mensagens_os_ordem_id_fkey"; columns: ["ordem_id"]; isOneToOne: false; referencedRelation: "ordens_servico"; referencedColumns: ["id"] }]
      }
      ordens_servico: {
        Row: {
          versao_etapa: number
          aceite_final_em: string | null
          avaliacao: number | null
          categoria: string | null
          cliente_id: string | null
          comentario_avaliacao: string | null
          created_at: string
          duracao_visita_minutos: number
          data_agendada: string | null
          data_conclusao: string | null
          descricao: string | null
          endereco_servico: string | null
          id: string
          prioridade: string | null
          status: string | null
          tecnico_id: string | null
          titulo: string
          updated_at: string
          valor_pecas: number | null
          valor_servico: number | null
          valor_total: number | null
        }
        Insert: {
          versao_etapa?: number
          aceite_final_em?: string | null
          avaliacao?: number | null
          categoria?: string | null
          cliente_id?: string | null
          comentario_avaliacao?: string | null
          created_at?: string
          duracao_visita_minutos?: number
          data_agendada?: string | null
          data_conclusao?: string | null
          descricao?: string | null
          endereco_servico?: string | null
          id?: string
          prioridade?: string | null
          status?: string | null
          tecnico_id?: string | null
          titulo: string
          updated_at?: string
          valor_pecas?: number | null
          valor_servico?: number | null
          valor_total?: number | null
        }
        Update: {
          versao_etapa?: number
          aceite_final_em?: string | null
          avaliacao?: number | null
          categoria?: string | null
          cliente_id?: string | null
          comentario_avaliacao?: string | null
          created_at?: string
          duracao_visita_minutos?: number
          data_agendada?: string | null
          data_conclusao?: string | null
          descricao?: string | null
          endereco_servico?: string | null
          id?: string
          prioridade?: string | null
          status?: string | null
          tecnico_id?: string | null
          titulo?: string
          updated_at?: string
          valor_pecas?: number | null
          valor_servico?: number | null
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ordens_servico_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordens_servico_tecnico_id_fkey"
            columns: ["tecnico_id"]
            isOneToOne: false
            referencedRelation: "tecnicos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagamentos_assinatura: {
        Row: {
          created_at: string
          data_pagamento: string | null
          id: string
          meio_pagamento: string
          mercadopago_payment_id: string | null
          mercadopago_preference_id: string | null
          plano_contratado_id: string | null
          status: string
          updated_at: string
          usuario_id: string
          valor: number
        }
        Insert: {
          created_at?: string
          data_pagamento?: string | null
          id?: string
          meio_pagamento: string
          mercadopago_payment_id?: string | null
          mercadopago_preference_id?: string | null
          plano_contratado_id?: string | null
          status?: string
          updated_at?: string
          usuario_id: string
          valor: number
        }
        Update: {
          created_at?: string
          data_pagamento?: string | null
          id?: string
          meio_pagamento?: string
          mercadopago_payment_id?: string | null
          mercadopago_preference_id?: string | null
          plano_contratado_id?: string | null
          status?: string
          updated_at?: string
          usuario_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_assinatura_plano_contratado_id_fkey"
            columns: ["plano_contratado_id"]
            isOneToOne: false
            referencedRelation: "planos_contratados"
            referencedColumns: ["id"]
          },
        ]
      }
      pecas: {
        Row: {
          ativo: boolean | null
          categoria: string | null
          compatibilidade: string[] | null
          created_at: string
          descricao: string | null
          estoque: number | null
          id: string
          marca: string | null
          modelo: string | null
          nome: string
          preco: number
          tecnico_id: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean | null
          categoria?: string | null
          compatibilidade?: string[] | null
          created_at?: string
          descricao?: string | null
          estoque?: number | null
          id?: string
          marca?: string | null
          modelo?: string | null
          nome: string
          preco: number
          tecnico_id?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean | null
          categoria?: string | null
          compatibilidade?: string[] | null
          created_at?: string
          descricao?: string | null
          estoque?: number | null
          id?: string
          marca?: string | null
          modelo?: string | null
          nome?: string
          preco?: number
          tecnico_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pecas_tecnico_id_fkey"
            columns: ["tecnico_id"]
            isOneToOne: false
            referencedRelation: "tecnicos"
            referencedColumns: ["id"]
          },
        ]
      }
      planos: {
        Row: {
          ativo: boolean | null
          caracteristicas: Json | null
          created_at: string
          descricao: string | null
          id: string
          limite_servicos: number | null
          limite_usuarios: number | null
          nome: string
          preco_anual: number | null
          preco_mensal: number
          updated_at: string
        }
        Insert: {
          ativo?: boolean | null
          caracteristicas?: Json | null
          created_at?: string
          descricao?: string | null
          id?: string
          limite_servicos?: number | null
          limite_usuarios?: number | null
          nome: string
          preco_anual?: number | null
          preco_mensal: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean | null
          caracteristicas?: Json | null
          created_at?: string
          descricao?: string | null
          id?: string
          limite_servicos?: number | null
          limite_usuarios?: number | null
          nome?: string
          preco_anual?: number | null
          preco_mensal?: number
          updated_at?: string
        }
        Relationships: []
      }
      planos_contratados: {
        Row: {
          created_at: string
          data_fim: string | null
          data_inicio: string
          forma_pagamento: string | null
          id: string
          plano_id: string | null
          status: string | null
          updated_at: string
          usuario_id: string
          usuario_tipo: string
          valor_pago: number | null
        }
        Insert: {
          created_at?: string
          data_fim?: string | null
          data_inicio?: string
          forma_pagamento?: string | null
          id?: string
          plano_id?: string | null
          status?: string | null
          updated_at?: string
          usuario_id: string
          usuario_tipo: string
          valor_pago?: number | null
        }
        Update: {
          created_at?: string
          data_fim?: string | null
          data_inicio?: string
          forma_pagamento?: string | null
          id?: string
          plano_id?: string | null
          status?: string | null
          updated_at?: string
          usuario_id?: string
          usuario_tipo?: string
          valor_pago?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "planos_contratados_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "planos"
            referencedColumns: ["id"]
          },
        ]
      }
      product_affiliate_settings: {
        Row: {
          category: string | null
          commission_percent: number
          created_at: string
          id: string
          is_affiliate_enabled: boolean
          product_id: string
          product_name: string
          updated_at: string
        }
        Insert: {
          category?: string | null
          commission_percent?: number
          created_at?: string
          id?: string
          is_affiliate_enabled?: boolean
          product_id: string
          product_name: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          commission_percent?: number
          created_at?: string
          id?: string
          is_affiliate_enabled?: boolean
          product_id?: string
          product_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      produtos: {
        Row: {
          tipo_peca: string | null
          codigo_peca: string | null
          prazo_postagem_dias: number | null
          retirada_local: boolean
          modelos_compativeis: string[]
          preco_anterior_publicado: number | null
          preco_reduzido_em: string | null
          peso_liquido_kg: number | null
          caixas_por_quantidade: Json
          peso_kg: number | null
          altura_cm: number | null
          largura_cm: number | null
          comprimento_cm: number | null
          ativo: boolean | null
          categoria: string | null
          created_at: string
          descricao: string | null
          estoque: number | null
          id: string
          imagens_url: Json | null
          loja_id: string | null
          marca: string | null
          modelo: string | null
          nome: string
          preco: number
          updated_at: string
        }
        Insert: {
          tipo_peca?: string | null
          codigo_peca?: string | null
          prazo_postagem_dias?: number | null
          retirada_local?: boolean
          modelos_compativeis?: string[]
          peso_liquido_kg?: number | null
          caixas_por_quantidade?: Json
          peso_kg?: number | null
          altura_cm?: number | null
          largura_cm?: number | null
          comprimento_cm?: number | null
          ativo?: boolean | null
          categoria?: string | null
          created_at?: string
          descricao?: string | null
          estoque?: number | null
          id?: string
          imagens_url?: Json | null
          loja_id?: string | null
          marca?: string | null
          modelo?: string | null
          nome: string
          preco: number
          updated_at?: string
        }
        Update: {
          tipo_peca?: string | null
          codigo_peca?: string | null
          prazo_postagem_dias?: number | null
          retirada_local?: boolean
          modelos_compativeis?: string[]
          peso_liquido_kg?: number | null
          caixas_por_quantidade?: Json
          peso_kg?: number | null
          altura_cm?: number | null
          largura_cm?: number | null
          comprimento_cm?: number | null
          ativo?: boolean | null
          categoria?: string | null
          created_at?: string
          descricao?: string | null
          estoque?: number | null
          id?: string
          imagens_url?: Json | null
          loja_id?: string | null
          marca?: string | null
          modelo?: string | null
          nome?: string
          preco?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "produtos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas_public"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          action_type: string
          attempt_count: number | null
          blocked_until: string | null
          created_at: string | null
          first_attempt: string | null
          id: string
          identifier: string
          last_attempt: string | null
          updated_at: string | null
        }
        Insert: {
          action_type: string
          attempt_count?: number | null
          blocked_until?: string | null
          created_at?: string | null
          first_attempt?: string | null
          id?: string
          identifier: string
          last_attempt?: string | null
          updated_at?: string | null
        }
        Update: {
          action_type?: string
          attempt_count?: number | null
          blocked_until?: string | null
          created_at?: string | null
          first_attempt?: string | null
          id?: string
          identifier?: string
          last_attempt?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      security_audit_log: {
        Row: {
          created_at: string
          details: Json | null
          event_type: string
          id: string
          ip_address: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          details?: Json | null
          event_type: string
          id?: string
          ip_address?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          details?: Json | null
          event_type?: string
          id?: string
          ip_address?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      security_logs: {
        Row: {
          created_at: string | null
          details: Json | null
          event_type: string
          id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          details?: Json | null
          event_type: string
          id?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          details?: Json | null
          event_type?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      servicos_agendados: {
        Row: {
          cliente_id: string | null
          created_at: string
          data_agendamento: string
          data_fim: string | null
          data_inicio: string | null
          id: string
          observacoes: string | null
          ordem_servico_id: string | null
          status: string | null
          tecnico_id: string | null
          updated_at: string
        }
        Insert: {
          cliente_id?: string | null
          created_at?: string
          data_agendamento: string
          data_fim?: string | null
          data_inicio?: string | null
          id?: string
          observacoes?: string | null
          ordem_servico_id?: string | null
          status?: string | null
          tecnico_id?: string | null
          updated_at?: string
        }
        Update: {
          cliente_id?: string | null
          created_at?: string
          data_agendamento?: string
          data_fim?: string | null
          data_inicio?: string | null
          id?: string
          observacoes?: string | null
          ordem_servico_id?: string | null
          status?: string | null
          tecnico_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "servicos_agendados_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_agendados_ordem_servico_id_fkey"
            columns: ["ordem_servico_id"]
            isOneToOne: false
            referencedRelation: "ordens_servico"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_agendados_tecnico_id_fkey"
            columns: ["tecnico_id"]
            isOneToOne: false
            referencedRelation: "tecnicos"
            referencedColumns: ["id"]
          },
        ]
      }
      tecnico_despesas_config: {
        Row: {
          cobra_deslocamento_acima_km: number | null
          created_at: string
          despesas_extras: Json | null
          id: string
          raio_atendimento_km: number | null
          tecnico_id: string
          updated_at: string
          valor_diaria_hospedagem: number | null
          valor_estacionamento: number | null
          valor_km_veiculo: number | null
          valor_passagem_aviao: number | null
          valor_passagem_onibus: number | null
          valor_pedagio: number | null
          valor_refeicao: number | null
        }
        Insert: {
          cobra_deslocamento_acima_km?: number | null
          created_at?: string
          despesas_extras?: Json | null
          id?: string
          raio_atendimento_km?: number | null
          tecnico_id: string
          updated_at?: string
          valor_diaria_hospedagem?: number | null
          valor_estacionamento?: number | null
          valor_km_veiculo?: number | null
          valor_passagem_aviao?: number | null
          valor_passagem_onibus?: number | null
          valor_pedagio?: number | null
          valor_refeicao?: number | null
        }
        Update: {
          cobra_deslocamento_acima_km?: number | null
          created_at?: string
          despesas_extras?: Json | null
          id?: string
          raio_atendimento_km?: number | null
          tecnico_id?: string
          updated_at?: string
          valor_diaria_hospedagem?: number | null
          valor_estacionamento?: number | null
          valor_km_veiculo?: number | null
          valor_passagem_aviao?: number | null
          valor_passagem_onibus?: number | null
          valor_pedagio?: number | null
          valor_refeicao?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tecnico_despesas_config_tecnico_id_fkey"
            columns: ["tecnico_id"]
            isOneToOne: true
            referencedRelation: "tecnicos"
            referencedColumns: ["id"]
          },
        ]
      }
      tecnico_pagamento_config: {
        Row: {
          conta_verificada: boolean | null
          created_at: string
          id: string
          mercadopago_access_token: string | null
          mercadopago_user_id: string | null
          taxa_plataforma: number | null
          tecnico_id: string
          updated_at: string
        }
        Insert: {
          conta_verificada?: boolean | null
          created_at?: string
          id?: string
          mercadopago_access_token?: string | null
          mercadopago_user_id?: string | null
          taxa_plataforma?: number | null
          tecnico_id: string
          updated_at?: string
        }
        Update: {
          conta_verificada?: boolean | null
          created_at?: string
          id?: string
          mercadopago_access_token?: string | null
          mercadopago_user_id?: string | null
          taxa_plataforma?: number | null
          tecnico_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      tecnicos: {
        Row: {
          ativo: boolean | null
          bairro: string | null
          cep: string | null
          cidade: string | null
          complemento: string | null
          cpf_cnpj: string | null
          created_at: string
          dados_bancarios: Json | null
          documentos_url: Json | null
          email: string
          endereco: string | null
          especialidades: string[] | null
          estado: string | null
          experiencia_anos: number | null
          foto_perfil_url: string | null
          id: string
          latitude: number | null
          longitude: number | null
          nome: string
          nota_perfil: number | null
          numero: string | null
          perfil_completo: boolean | null
          telefone: string | null
          updated_at: string
          verificado: boolean | null
        }
        Insert: {
          ativo?: boolean | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          complemento?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          dados_bancarios?: Json | null
          documentos_url?: Json | null
          email: string
          endereco?: string | null
          especialidades?: string[] | null
          estado?: string | null
          experiencia_anos?: number | null
          foto_perfil_url?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          nome: string
          nota_perfil?: number | null
          numero?: string | null
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
          verificado?: boolean | null
        }
        Update: {
          ativo?: boolean | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          complemento?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          dados_bancarios?: Json | null
          documentos_url?: Json | null
          email?: string
          endereco?: string | null
          especialidades?: string[] | null
          estado?: string | null
          experiencia_anos?: number | null
          foto_perfil_url?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          nome?: string
          nota_perfil?: number | null
          numero?: string | null
          perfil_completo?: boolean | null
          telefone?: string | null
          updated_at?: string
          verificado?: boolean | null
        }
        Relationships: []
      }
      transacoes: {
        Row: {
          etapa_contratada: string | null
          cliente_id: string
          comprovante_url: string | null
          created_at: string
          data_liberacao: string | null
          data_pagamento: string | null
          id: string
          meio_pagamento: string
          mercadopago_payment_id: string | null
          mercadopago_preference_id: string | null
          servico_id: string
          status: string
          tecnico_id: string
          updated_at: string
          valor_total: number
        }
        Insert: {
          cliente_id: string
          comprovante_url?: string | null
          created_at?: string
          data_liberacao?: string | null
          data_pagamento?: string | null
          id?: string
          meio_pagamento: string
          mercadopago_payment_id?: string | null
          mercadopago_preference_id?: string | null
          servico_id: string
          status?: string
          tecnico_id: string
          updated_at?: string
          valor_total: number
        }
        Update: {
          cliente_id?: string
          comprovante_url?: string | null
          created_at?: string
          data_liberacao?: string | null
          data_pagamento?: string | null
          id?: string
          meio_pagamento?: string
          mercadopago_payment_id?: string | null
          mercadopago_preference_id?: string | null
          servico_id?: string
          status?: string
          tecnico_id?: string
          updated_at?: string
          valor_total?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      usuarios: {
        Row: {
          ativo: boolean
          created_at: string
          email: string
          id: string
          nome: string
          tipo_usuario: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          email: string
          id?: string
          nome: string
          tipo_usuario: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          email?: string
          id?: string
          nome?: string
          tipo_usuario?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_config: {
        Row: {
          access_token: string
          business_account_id: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          phone_number: string | null
          phone_number_id: string
          updated_at: string | null
          user_id: string
          verify_token: string
        }
        Insert: {
          access_token: string
          business_account_id?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          phone_number?: string | null
          phone_number_id: string
          updated_at?: string | null
          user_id: string
          verify_token: string
        }
        Update: {
          access_token?: string
          business_account_id?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          phone_number?: string | null
          phone_number_id?: string
          updated_at?: string | null
          user_id?: string
          verify_token?: string
        }
        Relationships: []
      }
      whatsapp_messages: {
        Row: {
          created_at: string | null
          customer_name: string | null
          customer_phone: string
          direction: string
          id: string
          message_content: string
          message_type: string
          metadata: Json | null
          status: string | null
          user_id: string
          whatsapp_message_id: string | null
        }
        Insert: {
          created_at?: string | null
          customer_name?: string | null
          customer_phone: string
          direction: string
          id?: string
          message_content: string
          message_type: string
          metadata?: Json | null
          status?: string | null
          user_id: string
          whatsapp_message_id?: string | null
        }
        Update: {
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string
          direction?: string
          id?: string
          message_content?: string
          message_type?: string
          metadata?: Json | null
          status?: string | null
          user_id?: string
          whatsapp_message_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      comunidade_videos:{Row:Post & {arquivo:string};Relationships:[]}
      comunidade_seguindo: { Row:Post; Relationships:[] }
      tecnicos_reputacao: {Row: Database["public"]["Views"]["tecnicos_public"]["Row"] & Partial<Coverage> & Performance & {empresarial:boolean; stars:number|null; reviews_count:number}; Relationships:[]}
      marketplace_offer_types: { Row: { categoria: string; tipo_peca: string; tipo_busca: string }; Relationships: [] }
      market_store_financial: { Row: MarketFinancialRow; Relationships: [] }
      marketplace_offers: { Row: MarketOffer; Relationships: [] }
      rastreio_os: {
        Row: Pick<Database["public"]["Tables"]["ordens_servico"]["Row"], "id" | "cliente_id" | "tecnico_id" | "titulo" | "descricao" | "status" | "endereco_servico" | "data_agendada" | "duracao_visita_minutos" | "created_at" | "valor_total" | "categoria" | "avaliacao" | "versao_etapa" | "aceite_final_em" | "updated_at" | "data_conclusao" | "valor_servico"> & { etapa_anterior:string | null; cotacao: string | null; financeiro: string; valor_retido: number | null; valor_tecnico:number|null; valor_cliente:number|null; taxa_decisao:string|null; houve_chegada:boolean;mediacao_ativa:string|null }
        Relationships: []
      }
      rastreio_eventos_os: {
        Row: { ordem_id: string; evento: string; autor: string; relato: string | null; registrado_em: string | null; ordenacao: string | null; visita_em: string | null; chave: string }
        Relationships: []
      }
      historico_chat_os: {
        Row: { id: string; ordem_id: string; tecnico_id: string; autor_id: string; criada_em: string; texto: string; tem_foto: boolean; tem_audio: boolean; lida_em: string | null }
        Relationships: []
      }
      conversas_os: {
        Row: { id: string; titulo: string; tecnico_id: string; cliente_id: string; atividade_em: string; ultima_mensagem: string | null; ultima_tem_foto: boolean | null; ultima_tem_audio: boolean | null; ultimo_autor: string | null; nao_lidas: number; participante: string; busca: string }
        Relationships: []
      }
      contatos_dos_atendimentos: { Row: { cliente_id: string; nome: string; telefone: string | null }; Relationships: [] }
      tecnicos_public: {
        Row: Pick<Database["public"]["Tables"]["tecnicos"]["Row"], "id" | "nome" | "cidade" | "estado" | "especialidades" | "foto_perfil_url" | "latitude" | "longitude" | "verificado" | "ativo" | "nota_perfil" | "experiencia_anos" | "created_at">
        Relationships: []
      }
      lojas_public: {
        Row: {
          ativo: boolean | null
          cidade: string | null
          created_at: string | null
          estado: string | null
          id: string | null
          logo_url: string | null
          nome_empresa: string | null
          verificado: boolean | null
        }
        Insert: {
          ativo?: boolean | null
          cidade?: string | null
          created_at?: string | null
          estado?: string | null
          id?: string | null
          logo_url?: string | null
          nome_empresa?: string | null
          verificado?: boolean | null
        }
        Update: {
          ativo?: boolean | null
          cidade?: string | null
          created_at?: string | null
          estado?: string | null
          id?: string | null
          logo_url?: string | null
          nome_empresa?: string | null
          verificado?: boolean | null
        }
        Relationships: []
      }
    }
    Functions: {
      meus_numeros_comunidade: { Args:Record<never,never>;Returns:{posts:number;seguidores:number;seguindo:number} }
      home_showcase_profiles: {
        Args: Record<PropertyKey, never>
        Returns: {role:'tecnico'|'loja';id:string;name:string;city:string|null;state:string|null;photo:string|null;score:number|null;reviews:number|null}[]
      }
      equipe_da_loja:{Args:{p_loja:string};Returns:import('@/components/assistance/team').Team|null}
      minha_assistencia:{Args:Record<never,never>;Returns:boolean}
      publicar_assistencia:{Args:{p_ativa:boolean};Returns:undefined}
      salvar_integrante:{Args:{p_id:string;p_versao:number;p_dados:Json};Returns:undefined}
      responsavel_da_visita:{Args:{p_ordem:string};Returns:import('@/components/assistance/team').Assignment|null}
      escalar_integrante:{Args:{p_ordem:string;p_integrante:string|null;p_anterior:string|null};Returns:undefined}
      storefront_profile: {Args:{p_id:string;p_offset:number};Returns:SocialProfile | null}
      storefront_save: {Args:{p_revision:number;p_style:StorefrontStyle;p_bio:string;p_logo:string | null;p_cover:string | null};Returns:undefined}
      technician_card_previews: {Args:{p_ids:string[]};Returns:import("@/types/reputation").TechnicianPreview[]}
      social_profile: {Args:{p_role:string;p_id:string;p_offset:number};Returns:SocialProfile | null}
      save_profile_training: {Args:{p_items:import("@/types/reputation").Training[];p_previous:import("@/types/reputation").Training[]};Returns:undefined}
      social_save: {Args:{p_role:string;p_bio:string;p_photo:string | null};Returns:undefined}
      review_order: {Args:{p_context:string;p_id:string};Returns:ReviewOrder | null}
      review_submit: {Args:{p_context:string;p_id:string;p_score:number;p_body:string};Returns:undefined}
      review_response: {Args:{p_review:string;p_text:string;p_report:boolean};Returns:undefined}
      review_moderation: {Args:{p_review:string|null;p_hide:boolean|null};Returns:ReviewFlag[]}
      decidir_documentos: {Args: {p_conta:string;p_versao:number;p_aprovar:boolean;p_motivo:string;p_itens:string[]}; Returns:undefined}
      conta_recebimento: {Args:Record<never,never>; Returns:Json}
      alterar_conta_recebimento: {Args:{p_banco:Json|null;p_versao:string|null}; Returns:undefined}
      cadastro_verificacao: {Args: Record<never, never>; Returns: Json}
      salvar_identificacao: {Args: {p_dados: Json; p_versao: number}; Returns: undefined}
      anexar_prova_cadastro: {Args: {p_categoria: string; p_arquivo: string | null; p_versao: number}; Returns: undefined}
      encaminhar_cadastro: {Args: {p_versao: number; p_reabrir: boolean}; Returns: undefined}
      fila_verificacao: {Args: Record<never, never>; Returns: Json}
      ler_prova_cadastro: {Args: {p_conta: string; p_categoria: string; p_versao: number}; Returns: Json}
      decidir_verificacao: {Args: {p_conta: string; p_versao: number; p_aprovar: boolean; p_motivo: string}; Returns: undefined}
      marketplace_ask: { Args: {p_id:string; p_product:string; p_question:string}; Returns: undefined }
      marketplace_answer: { Args: {p_id:string; p_answer:string}; Returns: undefined }
      market_checkout_confirm: {Args:{p_quote:string};Returns:undefined}
      marketplace_request: { Args: {p_batch: string; p_lines: Json}; Returns: undefined }
      marketplace_request_update: { Args: {p_id: string; p_status: string}; Returns: undefined }
      pode_revisar_mediacao_os:{Args:Record<never,never>;Returns:boolean}
      estado_acesso_mediacao_os:{Args:Record<never,never>;Returns:string}
      ativar_revisao_os:{Args:Record<never,never>;Returns:undefined}
      acordar_mediacao_os:{Args:{p_mediacao:string;p_versao:number;p_acordo:string};Returns:undefined}
      abrir_mediacao_os:{Args:{p_ordem:string;p_tipo:string;p_relato:string;p_mensagem?:string};Returns:string}
      responder_mediacao_os:{Args:{p_mediacao:string;p_relato:string;p_mensagem?:string};Returns:undefined}
      decidir_mediacao_os:{Args:{p_mediacao:string;p_versao:number;p_decisao:string;p_parecer:string};Returns:undefined}
      prova_mediacao_os:{Args:{p_manifestacao:string};Returns:{texto:string;foto_base64:string|null;audio_base64:string|null;audio_tipo:string|null;criada_em:string}[]}
      contexto_mediacao_os:{Args:{p_mediacao:string};Returns:{agendada_em:string|null;valor_aprovado:number|null;etapa:string;registro:string|null;autor:string|null;registrado_em:string|null;relato:string|null}[]}
      ocorrencias_comparecimento_os: {Args: Record<never,never>;Returns: {ordem_id:string;titulo:string;relato:string;registrada_em:string;agendamento:string|null;historico:{etapa:string;papel:string;em:string;relato:string|null}[]}[]}
      analisar_comparecimento_os: {Args:{p_ordem:string;p_confirmada:boolean;p_parecer:string};Returns:undefined}
      sugerir_valor_os: {Args:{p_ordem:string;p_orcamento:string|null;p_valor:number;p_observacao:string};Returns:undefined}
      aceitar_condicoes_os: {Args:{p_orcamento:string;p_forma:number};Returns:undefined}
      confirmar_execucao_taxa_os: {Args:{p_taxa:string};Returns:undefined}
      informar_ausencia_os: {Args:{p_ordem:string;p_relato:string};Returns:undefined}
      empresa_para_vaga: { Args: Record<PropertyKey, never>; Returns: string | null }
      taxa_avulsa_os: {Args:{p_ordem:string;p_acao:string;p_taxa?:string;p_tipo?:string;p_valor?:number;p_descricao?:string};Returns:undefined}
      ler_aviso_os: { Args: { p_id: string }; Returns: undefined }
      preferencia_avisos_wa: { Args: { p_acao: string }; Returns: Json }
      atribuir_tecnico_os: { Args: { p_ordem: string; p_tecnico: string }; Returns: undefined }
      agendar_visita_os: {
        Args: { p_ordem: string; p_versao: number; p_etapa: string; p_visita: string; p_duracao: number }
        Returns: number
      }
      registrar_etapa_os: {
        Args: { p_ordem: string; p_versao: number; p_etapa: string; p_relato?: string; p_visita?: string }
        Returns: number
      }
      store_orders: { Args: {p_seller: boolean}; Returns: StoreOrder[] }
      store_parcels: { Args: {p_order: string}; Returns: StoreParcel[] }
      partner_terms: { Args: {p_product:string;p_rate:number;p_enabled:boolean;p_private:boolean;p_emails:string[]}; Returns: undefined }
      partner_receipt: { Args:{p_quote:string;p_order:string;p_amount:number;p_reference:string;p_refunded:number};Returns: undefined }
      partner_integration_key: {Args: Record<PropertyKey,never>;Returns:string}
      partner_followup: {Args: Record<PropertyKey,never>;Returns:(QuoteProgress & {shop:string})[]}
      partner_directory: { Args: Record<PropertyKey, never>; Returns: PartnerShop[] }
      partner_offers_for: { Args: {p_shop:string}; Returns: PartnerOffer[] }
      partner_referral: { Args: {p_link:string}; Returns: PartnerOffer|null }
      partner_seller: { Args: Record<PropertyKey, never>; Returns: SellerProgram }
      partner_shop_mode: { Args: {p_enabled:boolean}; Returns: undefined }
      partner_offer_set: { Args: {p_product:string;p_rate:number;p_enabled:boolean}; Returns: undefined }
      partner_join: { Args: {p_shop:string;p_product:string}; Returns: string }
      partner_links: { Args: Record<PropertyKey, never>; Returns: PartnerLink[] }
      partner_quote: { Args: {p_link:string;p_request:string;p_name:string;p_email:string}; Returns: undefined }
      partner_sale: { Args: {p_quote:string;p_order:string;p_amount:number}; Returns: undefined }
      instalei_account_role: { Args: Record<PropertyKey, never>; Returns: string | null }
      check_rate_limit: {
        Args: {
          p_action_type: string
          p_block_minutes?: number
          p_identifier: string
          p_max_attempts?: number
          p_window_minutes?: number
        }
        Returns: boolean
      }
      create_user_profile: {
        Args: { p_user_data: Json; p_user_type: string }
        Returns: Json
      }
      debug_auth_state: {
        Args: never
        Returns: {
          auth_confirmed: boolean
          auth_user_email: string
          auth_user_id: string
          created_at: string
          user_in_usuarios: boolean
          user_role: string
          usuarios_count: number
        }[]
      }
      get_current_user_type: { Args: never; Returns: string }
      get_technician_customers: { Args: { tech_id: string }; Returns: string[] }
      get_technician_service_orders: {
        Args: { tech_id: string }
        Returns: string[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: never; Returns: boolean }
      is_company: { Args: { user_id: string }; Returns: boolean }
      is_customer: { Args: { user_id: string }; Returns: boolean }
      is_technician: { Args: { user_id: string }; Returns: boolean }
      log_security_event: {
        Args: { details?: Json; event_type: string; user_id?: string }
        Returns: undefined
      }
      secure_user_registration: {
        Args: {
          p_email: string
          p_password: string
          p_user_data: Json
          p_user_type: string
        }
        Returns: Json
      }
      validate_password_security: {
        Args: { password: string }
        Returns: boolean
      }
      validate_payment_amount: { Args: { amount: number }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
