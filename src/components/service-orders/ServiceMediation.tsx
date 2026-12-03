import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { orderStatusLabel } from '@/lib/service-workflow';
import type { MediationRecord } from '@/types/mediation';
import type { TrackedOrder } from './OrderJourney';
import './service-mediation.css';

const reasons: Record<string, string> = {
  tecnico_ausente: 'O técnico não compareceu',
  cliente_ausente: 'O cliente não estava no local',
  entrega: 'Divergência na entrega ou no aceite',
  cobranca: 'Cobrança suspeita ou tentativa de fechar por fora',
  outro: 'Outro problema no atendimento',
};
const states: Record<string, string> = {
  aberta: 'Em análise',
  segunda_revisao: 'Aguardando segundo revisor',
  retomada: 'Análise encerrada',
  devolucao: 'Devolução autorizada',
};
const events: Record<string, string> = {
  abertura: 'Abriu a ocorrência',
  acordo_retomada: 'Propôs retomar o atendimento',
  acordo_devolucao: 'Propôs encerramento com devolução',
  resposta: 'Apresentou sua versão',
  proposta_devolucao: 'Propôs devolução',
  retomada: 'Encerrou a análise',
  devolucao: 'Confirmou a devolução',
};
const roles: Record<string, string> = {
  cliente: 'Cliente',
  tecnico: 'Técnico',
  equipe: 'Equipe Instalei',
};
const when = (date: string) =>
  new Date(date).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
const isOpen = (c: MediationRecord) =>
  ['aberta', 'segunda_revisao'].includes(c.estado);
function message(err: unknown) {
  const e = err as { code?: string; message?: string };
  return e?.code === 'P0001' && e.message
    ? e.message
    : 'Não foi possível registrar. Confira se o protocolo foi atualizado e tente novamente.';
}
function useRecords(order?: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['mediacoes-os', user?.id, order ?? 'equipe'],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: async () => {
      let q = supabase
        .from('mediacoes_os')
        .select('*,manifestacoes_mediacao_os(*)');
      if (order)
        q = q.eq('ordem_id', order).order('aberta_em', { ascending: false });
      else
        q = q
          .in('estado', ['aberta', 'segunda_revisao'])
          .neq('cliente_id', user!.id)
          .neq('tecnico_id', user!.id)
          .order('aberta_em');
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}
function useRefresh() {
  const cache = useQueryClient();
  return () =>
    Promise.all(
      [
        'mediacoes-os',
        'customer-orders',
        'technician-assigned-orders',
        'rastreio-historico',
      ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
    );
}
function CitedMessage({ entry }: { entry: string }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['prova-mediacao', entry, user?.id],
    enabled: open && !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('prova_mediacao_os', {
        p_manifestacao: entry,
      });
      if (error) throw error;
      return data[0] ?? null;
    },
  });
  return (
    <div>
      <button
        type="button"
        className="ux-link"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Ocultar mensagem' : 'Ver mensagem vinculada'}
      </button>
      {open &&
        (q.isPending ? (
          <p>Carregando mensagem…</p>
        ) : q.isError ? (
          <button className="ux-link" onClick={() => void q.refetch()}>
            Tentar novamente
          </button>
        ) : q.data ? (
          <blockquote>
            <small>{when(q.data.criada_em)}</small>
            <p>{q.data.texto}</p>
            {q.data.foto_base64 && (
              <img
                alt="Foto vinculada à ocorrência"
                src={'data:image/webp;base64,' + q.data.foto_base64}
              />
            )}
            {q.data.audio_base64 &&
              ['audio/webm', 'audio/mp4', 'audio/ogg'].includes(
                q.data.audio_tipo ?? '',
              ) && (
                <audio
                  controls
                  src={
                    'data:' +
                    q.data.audio_tipo +
                    ';base64,' +
                    q.data.audio_base64
                  }
                />
              )}
          </blockquote>
        ) : (
          <p>Mensagem indisponível.</p>
        ))}
    </div>
  );
}
function CaseHistory({ item }: { item: MediationRecord }) {
  const entries = [...item.manifestacoes_mediacao_os].sort((a, b) =>
    a.registrada_em.localeCompare(b.registrada_em),
  );
  return (
    <>
      <p className="med-protocol">Protocolo {item.id}</p>
      <ol className="med-history">
        {entries.map((e) => (
          <li key={e.id}>
            <strong>
              {roles[e.papel]} · {events[e.evento]}
            </strong>
            <small>{when(e.registrada_em)}</small>
            <p>{e.descricao}</p>
            {e.mensagem_id && <CitedMessage entry={e.id} />}
          </li>
        ))}
      </ol>
    </>
  );
}
function Statement({
  order,
  technician,
  approved,
  attendance,
  item,
  onClose,
}: {
  order: string;
  technician: boolean;
  approved: boolean;
  attendance: boolean;
  item?: MediationRecord;
  onClose: () => void;
}) {
  const [err, setErr] = useState(''),
    [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const refresh = useRefresh();
  const chat = useQuery({
    queryKey: ['mensagens-para-mediacao', order, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('historico_chat_os')
        .select('id,texto,tem_foto,tem_audio,criada_em')
        .eq('ordem_id', order)
        .order('criada_em', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const relato = String(data.get('relato') ?? '').trim(),
      id = String(data.get('mensagem') ?? '');
    const proof = id ? { p_mensagem: id } : {};
    setBusy(true);
    setErr('');
    try {
      const result = item
        ? await supabase.rpc('responder_mediacao_os', {
            p_mediacao: item.id,
            p_relato: relato,
            ...proof,
          })
        : await supabase.rpc('abrir_mediacao_os', {
            p_ordem: order,
            p_tipo: String(data.get('tipo')),
            p_relato: relato,
            ...proof,
          });
      if (result.error) throw result.error;
      await refresh();
      onClose();
    } catch (ex) {
      setErr(message(ex));
    } finally {
      setBusy(false);
    }
  }
  const options = Object.entries(reasons).filter(
    ([key]) =>
      key === 'cobranca' ||
      (approved &&
        (!['cliente_ausente', 'tecnico_ausente'].includes(key) ||
          (attendance &&
            key === (technician ? 'cliente_ausente' : 'tecnico_ausente')))),
  );
  return (
    <form className="ux-form med-form" onSubmit={submit}>
      {!item && (
        <label>
          O que aconteceu?
          <select
            name="tipo"
            required
            defaultValue={options.length === 1 ? options[0][0] : ''}
          >
            <option disabled value="">
              Selecione o motivo
            </option>
            {options.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Sua versão
        <textarea
          required
          name="relato"
          minLength={10}
          maxLength={2000}
          placeholder="Descreva o combinado, quando aconteceu e o que ficou pendente."
        />
      </label>
      {chat.isError ? (
        <button
          type="button"
          className="ux-link"
          onClick={() => void chat.refetch()}
        >
          Tentar carregar mensagens para vincular
        </button>
      ) : (
        !!chat.data?.length && (
          <label>
            Mensagem da conversa como evidência (opcional)
            <select name="mensagem" defaultValue="">
              <option value="">Enviar apenas meu relato</option>
              {chat.data.map((m) => (
                <option key={m.id} value={m.id}>
                  {when(m.criada_em)} ·{' '}
                  {m.texto.slice(0, 80) ||
                    (m.tem_foto ? 'Foto' : m.tem_audio ? 'Áudio' : 'Mensagem')}
                </option>
              ))}
            </select>
            <small>
              A equipe poderá consultar a mensagem selecionada e a mídia dela.
            </small>
          </label>
        )
      )}
      {!item && (
        <p>
          O Instalei só pode devolver valores processados pelo próprio site. A
          outra parte será avisada e terá 48 horas para responder. O prazo
          vencido leva o caso à análise da equipe.
        </p>
      )}
      <div className="ux-inline">
        <button className="ux-primary" disabled={busy}>
          {item ? 'Registrar minha versão' : 'Abrir ocorrência'}
        </button>
        <button
          className="ux-link"
          type="button"
          disabled={busy}
          onClick={onClose}
        >
          Voltar
        </button>
      </div>
      {err && <p role="alert">{err}</p>}
    </form>
  );
}

export default function ServiceMediation({
  order,
  technician = false,
}: {
  order: TrackedOrder;
  technician?: boolean;
}) {
  const { user } = useAuth();
  const q = useRecords(order.id);
  const [form, setForm] = useState(false);
  const active = q.data?.find(isOpen);
  const closed = q.data?.filter((c) => !isOpen(c)) ?? [];
  const attendance =
    !!(order.data_agendada && Date.parse(order.data_agendada) <= Date.now()) ||
    order.houve_chegada ||
    ['em_andamento', 'aguardando_aceite', 'contestada'].includes(
      order.status ?? '',
    );
  const canReply =
    active &&
    active.autor_id !== user?.id &&
    !active.manifestacoes_mediacao_os.some((r) => r.evento === 'resposta');
  return (
    <section id="protecao-do-atendimento" className="oj-fee med-section">
      <h3>
        <ShieldCheck size={18} aria-hidden="true" /> Proteção do atendimento
      </h3>
      {q.isError ? (
        <button className="ux-link" onClick={() => void q.refetch()}>
          Tentar consultar ocorrências
        </button>
      ) : q.isPending ? (
        <p>Consultando ocorrências…</p>
      ) : (
        <>
          {active && (
            <>
              <strong>
                {reasons[active.tipo]} · {states[active.estado]}
              </strong>
              <p>
                {active.pos_envio
                  ? 'Uma operação financeira já foi encaminhada. A equipe verificará o ocorrido. Novos envios ficam suspensos durante a análise.'
                  : 'As etapas do chamado e as movimentações financeiras estão pausadas durante a análise.'}
              </p>
              <CaseHistory item={active} />
              <Agreement
                item={active}
                approved={order.cotacao === 'aprovado'}
              />
              {!active.manifestacoes_mediacao_os.some(
                (e) => e.evento === 'resposta',
              ) && <p>Prazo para resposta · {when(active.prazo_resposta)}</p>}
            </>
          )}
          {form && (!active || canReply) ? (
            <Statement
              order={order.id}
              approved={order.cotacao === 'aprovado'}
              technician={technician}
              attendance={attendance}
              item={active}
              onClose={() => setForm(false)}
            />
          ) : (
            ((!active &&
              !closed.some(
                (c) =>
                  c.estado === 'devolucao' ||
                  (c.versao_ordem === order.versao_etapa &&
                    c.autor_id === user?.id),
              )) ||
              canReply) && (
              <button className="ux-link" onClick={() => setForm(true)}>
                {active ? 'Apresentar minha versão' : 'Informar um problema'}
              </button>
            )
          )}
          {closed.map((c) => (
            <details key={c.id}>
              <summary>
                {reasons[c.tipo]} · {states[c.estado]} · {when(c.aberta_em)}
              </summary>
              <CaseHistory item={c} />
              {c.estado === 'devolucao' && (
                <p>
                  Consulte em Pagamentos a confirmação do provedor para o valor
                  efetivamente retido.
                </p>
              )}
            </details>
          ))}
        </>
      )}
    </section>
  );
}
function Agreement({
  item,
  approved,
}: {
  item: MediationRecord;
  approved: boolean;
}) {
  const { user } = useAuth();
  const refresh = useRefresh();
  const [choice, setChoice] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const matches = !!choice && choice === item.acordo;
  const samePerson = matches && item.proponente === user?.id;
  return (
    <details>
      <summary>Resolver por acordo entre as partes</summary>
      <form
        className="ux-form med-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || samePerson || !choice) return;
          setBusy(true);
          setError('');
          try {
            const { error } = await supabase.rpc('acordar_mediacao_os', {
              p_mediacao: item.id,
              p_versao: item.versao,
              p_acordo: choice,
            });
            if (error) throw error;
            await refresh();
            setChoice('');
          } catch (ex) {
            setError(message(ex));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Condição do acordo
          <select
            required
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="" disabled>
              Escolha a condição
            </option>
            <option value="retomada">Seguir as condições da OS</option>
            {approved && !item.pos_envio && (
              <option value="devolucao">
                Encerrar e devolver integralmente o valor retido ao cliente
              </option>
            )}
          </select>
        </label>
        <p>
          {samePerson
            ? 'Sua proposta aguarda a outra parte.'
            : matches
              ? 'Ao aceitar, você e a outra parte encerram a mediação nessa condição.'
              : 'A condição só entra em vigor quando a outra parte aceitar o mesmo acordo.'}
        </p>
        <button
          className="ux-secondary"
          disabled={!choice || samePerson || busy}
        >
          {matches && !samePerson
            ? 'Aceitar acordo e encerrar a mediação'
            : 'Propor acordo'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
function useServiceFacts(id: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['contexto-mediacao', id, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('contexto_mediacao_os', {
        p_mediacao: id,
      });
      if (error) throw error;
      return data;
    },
  });
}
function ServiceFacts({ id }: { id: string }) {
  const q = useServiceFacts(id);
  if (q.isError)
    return (
      <button className="ux-link" onClick={() => void q.refetch()}>
        Tentar consultar a ordem de serviço
      </button>
    );
  const first = q.data?.[0];
  if (!first) return null;
  return (
    <details>
      <summary>Conferir etapas e orçamento da OS</summary>
      <p>
        {orderStatusLabel(first.etapa)}
        {first.valor_aprovado != null
          ? ' · ' + formatCurrency(first.valor_aprovado)
          : ''}
      </p>
      {first.agendada_em && (
        <p>Visita agendada para {when(first.agendada_em)}</p>
      )}
      <ol>
        {q.data.map(
          (s, i) =>
            s.registro && (
              <li key={i}>
                {when(s.registrado_em!)} · {roles[s.autor ?? '']} ·{' '}
                {orderStatusLabel(s.registro)} {s.relato}
              </li>
            ),
        )}
      </ol>
    </details>
  );
}
function StaffCase({ item }: { item: MediationRecord }) {
  const facts = useServiceFacts(item.id);
  const { user } = useAuth();
  const [busy, setBusy] = useState(false),
    [err, setErr] = useState('');
  const refresh = useRefresh();
  const waiting =
    !item.manifestacoes_mediacao_os.some((e) => e.evento === 'resposta') &&
    Date.parse(item.prazo_resposta) > Date.now();
  const needsOther =
    item.estado === 'segunda_revisao' && item.primeiro_revisor === user?.id;
  return (
    <details>
      <summary>
        {reasons[item.tipo]} · {states[item.estado]} · {when(item.aberta_em)}
      </summary>
      <CaseHistory item={item} />
      <ServiceFacts id={item.id} />
      {waiting ? (
        <p>Aguardando a outra parte até {when(item.prazo_resposta)}.</p>
      ) : needsOther ? (
        <p>
          Você registrou a primeira análise. A decisão aguarda outro revisor.
        </p>
      ) : (
        <form
          className="ux-form med-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const data = new FormData(e.currentTarget);
            setErr('');
            setBusy(true);
            try {
              const { error } = await supabase.rpc('decidir_mediacao_os', {
                p_mediacao: item.id,
                p_versao: item.versao,
                p_decisao: String(data.get('decisao')),
                p_parecer: String(data.get('parecer')).trim(),
              });
              if (error) throw error;
              await refresh();
            } catch (ex) {
              setErr(message(ex));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Decisão
            <select name="decisao" defaultValue="" required>
              <option disabled value="">
                Selecione após conferir o caso
              </option>
              <option value="retomada">
                Encerrar a mediação e aplicar as regras da OS
              </option>
              {!item.pos_envio && facts.data?.[0]?.valor_aprovado != null && (
                <option value="devolucao">
                  {item.estado === 'segunda_revisao'
                    ? 'Confirmar encerramento e devolução do valor retido'
                    : 'Encerrar e devolver o valor efetivamente retido'}
                </option>
              )}
            </select>
          </label>
          <label>
            Justificativa para as duas partes
            <textarea required name="parecer" minLength={10} maxLength={2000} />
          </label>
          <button className="ux-primary" disabled={busy}>
            Registrar parecer
          </button>
          {err && <p role="alert">{err}</p>}
        </form>
      )}
    </details>
  );
}
export function MediationDesk() {
  const q = useRecords();
  return (
    <section className="ux-order-sheet med-section">
      <h2>Mediação de atendimentos</h2>
      {q.isPending ? (
        <p>Consultando protocolos…</p>
      ) : q.isError ? (
        <button className="ux-link" onClick={() => void q.refetch()}>
          Tentar carregar mediações
        </button>
      ) : q.data.length ? (
        q.data.map((m) => <StaffCase key={m.id} item={m} />)
      ) : (
        <p>Nenhuma ocorrência aguardando análise.</p>
      )}
    </section>
  );
}
