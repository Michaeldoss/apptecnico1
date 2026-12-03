import { orderTone } from '@/lib/status-tone';
import VisitFee from '@/components/service-orders/VisitFee';
import OrderQuote from '@/components/service-orders/OrderQuote';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import { useAuth } from '@/context/AuthContext';
import TechnicianLayout from '@/components/layout/TechnicianLayout';


import { trackingState } from '@/lib/tracking-state';
import OrderJourney from '@/components/service-orders/OrderJourney';
import {
  availableSteps,
  requiresReport, schedulesVisit,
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
  const [quoteFor, setQuoteFor] = useState(params.get('acao')==='orcamento' ? selected ?? '' : '');
  const [editing, setEditing] = useState('');
  const [editVersion, setEditVersion] = useState(0);
  const [step, setStep] = useState<OrderStatus | ''>('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const query = useTrackedOrders('tecnico');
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
        schedulesVisit(step) && date ? new Date(date).toISOString() : undefined,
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
      await query.refetch();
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
            <article key={o.id} id={'os-' + o.id} className={selected?'oj-work-detail':undefined}>
              {selected && <OrderJourney order={o} role="tecnico" links={false}/>}
              <div>
                {!selected && <>
                <span className="ux-status portal-status" data-tone={orderTone(o)}>{trackingState(o,'tecnico').label}</span>
                <h2>{o.titulo}</h2>
                <p>
                  {o.endereco_servico} ·{' '}
                  {o.data_agendada && visitActive(o.status) ? new Date(o.data_agendada).toLocaleString('pt-BR') : 'Data a combinar'}
                </p>
                </>}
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
              {(selected || quoteFor===o.id) && o.cliente_id && <VisitFee order={o} technician/>}
              {!selected &&
                <Link className="ux-link" to={'/tecnico/rastreamento?ordem='+o.id}>Acompanhar etapas</Link>}
              {o.status === 'aguardando_aceite' && <p>Entrega enviada. A decisão agora é do cliente.</p>}
              {o.status === 'contestada' && (
                <p>Confira o motivo no histórico e descreva a correção ao reenviar a entrega.</p>
              )}
              {availableSteps(o.status, (o.cotacao==='aprovado')).length > 0 && (
                <button
                  className="ux-secondary"
                  onClick={() => {
                    setEditing(o.id);
                    setEditVersion(o.versao_etapa);
                    setStep('');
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
                      {availableSteps(o.status, (o.cotacao==='aprovado')).map((k) => (
                        <option key={k} value={k}>
                          {k === 'aguardando_aceite' && o.status === 'contestada'
                            ? 'Reenviar serviço corrigido'
                            : stepAction[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {schedulesVisit(step) && (
                    <label>
                      {step==='retorno_agendado'?'Data e hora do retorno':'Data e hora da visita'}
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
                  {(requiresReport(step) || step === 'em_diagnostico') && (
                    <label>
                      {step === 'em_diagnostico'
                        ? 'Diagnóstico inicial (opcional)'
                        : step !== 'aguardando_aceite' ? 'Motivo e próximos passos' : o.status === 'contestada'
                          ? 'Qual correção foi realizada?'
                          : 'Descreva o serviço realizado'}
                      <textarea
                        key={o.status + '-' + step}
                        name="relato"
                        required={requiresReport(step)}
                        minLength={requiresReport(step) ? 10 : undefined}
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
