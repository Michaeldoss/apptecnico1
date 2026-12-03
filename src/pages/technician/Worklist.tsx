import OrderQuote from '@/components/service-orders/OrderQuote';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import { supabase } from '@/integrations/supabase/client';

import { OrderHistory } from '@/components/service-orders/OrderProgress';
import {
  availableSteps,
  orderStatusLabel,
  quoteClosed,
  recordStep,
  stepAction,
  stepError,
  visitActive,
  type OrderStatus,
} from '@/lib/service-workflow';

export default function Worklist({ schedule = false }: { schedule?: boolean }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const selected = params.get('ordem');
  const [term, setTerm] = useState('');
  const [quoteFor, setQuoteFor] = useState('');
  const [editing, setEditing] = useState('');
  const [editVersion, setEditVersion] = useState(0);
  const [step, setStep] = useState<OrderStatus | ''>('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const query = useQuery({
    queryKey: ['technician-assigned-orders', user?.id],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('id,cliente_id,titulo,status,descricao,endereco_servico,data_agendada,versao_etapa')
        .eq('tecnico_id', user!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const approvals = useQuery({
    queryKey: ['technician-approved-quotes', user?.id],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orcamentos')
        .select('ordem_servico_id,data_aprovacao')
        .eq('tecnico_id', user!.id)
        .eq('status', 'aprovado');
      if (error) throw error;
      return data.filter((q) => q.data_aprovacao).map((q) => q.ordem_servico_id);
    },
  });
  const approved = new Set(approvals.data);
  const rows = (query.data ?? []).filter(
    (o) =>
      (!selected || o.id === selected) &&
      (!schedule || (o.data_agendada && visitActive(o.status))) &&
      [o.titulo, o.endereco_servico, o.status].join(' ').toLowerCase().includes(term.toLowerCase()),
  );
  if (schedule) rows.sort((a, b) => a.data_agendada!.localeCompare(b.data_agendada!));
  async function update(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    if (!user || busy) return;
    const f = new FormData(e.currentTarget);
    const date = String(f.get('visit') ?? '');
    const previous = query.data?.find((row) => row.id === id);
    if (!previous || !step) return;
    setBusy(true);
    setMessage('');
    try {
      await recordStep(
        id,
        editVersion,
        step,
        String(f.get('relato') ?? ''),
        step === 'agendada' && date ? new Date(date).toISOString() : undefined,
      );
      setEditing('');
      setMessage(
        step === 'aguardando_aceite'
          ? 'Entrega enviada. O cliente já pode confirmar ou contestar.'
          : 'Atendimento atualizado.',
      );
    } catch (err) {
      setMessage(stepError(err));
      if ((err as { code?: string }).code === '40001') setEditing('');
    } finally {
      await Promise.all([query.refetch(), approvals.refetch()]);
      setBusy(false);
    }
  }
  return (
    <TechnicianLayout
      title={schedule ? 'Minha agenda' : 'Chamados recebidos'}
      subtitle={
        schedule
          ? 'Datas confirmadas nas suas ordens de serviço.'
          : 'Consulte os pedidos atribuídos a você e marque as visitas.'
      }
      action={
        <Link className="ux-primary" to={schedule ? '/tecnico/servicos' : '/tecnico/ordens-servico'}>
          {schedule ? 'Agendar um chamado' : 'Ordens de serviço'}
        </Link>
      }
    >
      {selected && (
        <button className="ux-link" onClick={() => setParams({})}>
          Mostrar todos os chamados
        </button>
      )}
      <label className="ux-list-filter">
        Pesquisar atendimento
        <input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Assunto, local ou situação"
        />
      </label>
      {message && (
        <p role="status" className="ux-notice">
          {message}
        </p>
      )}
      <div className="ux-records">
        {query.isLoading ? (
          <p role="status">Consultando atendimentos…</p>
        ) : query.isError ? (
          <button className="ux-secondary" onClick={() => void query.refetch()}>
            Falha na consulta. Tentar novamente
          </button>
        ) : rows.length ? (
          rows.map((o) => (
            <article key={o.id} id={'os-' + o.id}>
              <div>
                <span className="ux-status">{orderStatusLabel(o.status)}</span>
                <h2>{o.titulo}</h2>
                <p>
                  {o.endereco_servico} ·{' '}
                  {o.data_agendada ? new Date(o.data_agendada).toLocaleString('pt-BR') : 'Data a combinar'}
                </p>
                <details>
                  <summary>Ver descrição</summary>
                  <p className="whitespace-pre-line">{o.descricao}</p>
                </details>
              </div>
              {o.cliente_id && <Link className="ux-secondary" to={'/tecnico/mensagens?ordem=' + o.id}>Conversa do chamado</Link>}
              {o.cliente_id && user && (
                <div>
                  <button
                    className="ux-link"
                    aria-expanded={quoteFor === o.id}
                    onClick={() => setQuoteFor(quoteFor === o.id ? '' : o.id)}
                  >
                    Orçamento
                  </button>
                  {quoteFor === o.id && (
                    <OrderQuote
                      orderId={o.id}
                      client={o.cliente_id}
                      technician={user.id}
                      issuer
                      closed={quoteClosed(o.status)}
                    />
                  )}
                </div>
              )}
              {o.versao_etapa > 0 && (
                <TechnicianHistory
                  key={o.status}
                  id={o.id}
                  version={o.versao_etapa}
                  initialOpen={o.status === 'contestada' || o.status === 'aguardando_aceite'}
                />
              )}
              {o.status === 'aguardando_aceite' && <p>Entrega enviada. A decisão agora é do cliente.</p>}
              {o.status === 'contestada' && (
                <p>Confira o motivo no histórico e descreva a correção ao reenviar a entrega.</p>
              )}
              {['aberta', 'agendada', 'em_diagnostico'].includes(o.status ?? '') &&
                !approved.has(o.id) &&
                (approvals.isError ? (
                  <button className="ux-link" onClick={() => void approvals.refetch()}>
                    Tentar consultar aprovação
                  </button>
                ) : (
                  <p>
                    {approvals.isPending
                      ? 'Consultando aprovação…'
                      : 'A manutenção fica disponível quando o cliente aprova o orçamento.'}
                  </p>
                ))}
              {availableSteps(o.status, approved.has(o.id)).length > 0 && (
                <button
                  className="ux-secondary"
                  onClick={() => {
                    setEditing(o.id);
                    setEditVersion(o.versao_etapa);
                    setStep('');
                    void approvals.refetch();
                    setMessage('');
                  }}
                >
                  Atualizar atendimento
                </button>
              )}
              {editing === o.id && (
                <form className="ux-form ux-work-update" onSubmit={(e) => void update(e, o.id)}>
                  <label>
                    Situação
                    <select
                      name="status"
                      value={step}
                      required
                      onChange={(e) => setStep(e.target.value as OrderStatus)}
                    >
                      <option value="">Selecione a ação</option>
                      {availableSteps(o.status, approved.has(o.id)).map((k) => (
                        <option key={k} value={k}>
                          {k === 'aguardando_aceite' && o.status === 'contestada'
                            ? 'Reenviar serviço corrigido'
                            : stepAction[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {step === 'agendada' && (
                    <label>
                      Data e hora da visita
                      <input
                        required
                        name="visit"
                        type="datetime-local"
                        defaultValue={
                          o.data_agendada
                            ? new Date(
                                Date.parse(o.data_agendada) -
                                  new Date(o.data_agendada).getTimezoneOffset() * 60000,
                              )
                                .toISOString()
                                .slice(0, 16)
                            : ''
                        }
                      />
                    </label>
                  )}
                  {(step === 'aguardando_aceite' || step === 'em_diagnostico') && (
                    <label>
                      {step === 'em_diagnostico'
                        ? 'Diagnóstico inicial (opcional)'
                        : o.status === 'contestada'
                          ? 'Qual correção foi realizada?'
                          : 'Descreva o serviço realizado'}
                      <textarea
                        key={o.status + '-' + step}
                        name="relato"
                        required={step === 'aguardando_aceite'}
                        minLength={step === 'aguardando_aceite' ? 10 : undefined}
                        maxLength={2000}
                        rows={3}
                      />
                    </label>
                  )}
                  <div className="ux-inline">
                    <button className="ux-primary" disabled={busy || !step}>
                      Salvar
                    </button>
                    <button className="ux-link" type="button" onClick={() => setEditing('')}>
                      Cancelar edição
                    </button>
                  </div>
                </form>
              )}
            </article>
          ))
        ) : (
          <p className="ux-empty">
            {schedule
              ? 'Nenhuma visita agendada para esta seleção.'
              : 'Nenhum chamado encontrado para esta seleção.'}
          </p>
        )}
      </div>
    </TechnicianLayout>
  );
}

function TechnicianHistory({
  id,
  version,
  initialOpen,
}: {
  id: string;
  version: number;
  initialOpen: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Ver histórico e relatos</summary>
      {open && <OrderHistory id={id} version={version} />}
    </details>
  );
}
