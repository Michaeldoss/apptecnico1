import { groups, jobGroup } from '@/lib/technician-desk';
import './desk.css';
import VisitCalendar, { visitOnDay, useVisitDay, visitPeriod } from '@/components/service-orders/VisitCalendar';
import { Counterparty } from '@/components/reputation/Reputation';
import ServiceMediation from '@/components/service-orders/ServiceMediation';
import AttendanceIssue from '@/components/service-orders/AttendanceIssue';
import { orderTone } from '@/lib/status-tone';
import VisitFee from '@/components/service-orders/VisitFee';
import OrderDocuments from '@/components/service-orders/OrderDocuments';
import OrderQuote from '@/components/service-orders/OrderQuote';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTrackedOrders } from '@/hooks/useTrackedOrders';
import { useAuth } from '@/context/AuthContext';
import TechnicianLayout from '@/components/layout/TechnicianLayout';


import { trackingState } from '@/lib/tracking-state';
import OrderJourney from '@/components/service-orders/OrderJourney';
import TechnicianActions from '@/components/service-orders/TechnicianActions';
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
  const raw = params.get('fila') ?? '';
  const group = !schedule && Object.keys(groups).includes(raw) ? raw : 'todos';
  const [term, setTerm] = useState('');
  const [day, setDay] = useVisitDay();
  const [quoteFor, setQuoteFor] = useState(params.get('acao')==='orcamento' ? selected ?? '' : '');
  const [editing, setEditing] = useState('');
  const formTitle = useRef<HTMLHeadingElement>(null);
  const [feedbackOrder, setFeedbackOrder] = useState('');
  const [editVersion, setEditVersion] = useState(0);
  const [step, setStep] = useState<OrderStatus | ''>('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const query = useTrackedOrders('tecnico');
  useEffect(() => { if (editing && step) formTitle.current?.focus(); }, [editing, step]);
  const matching = (query.data ?? []).filter(
    (o) =>
      (selected ? o.id === selected : group==='todos' || jobGroup(o)===group) &&
      (selected || !schedule || (o.data_agendada && visitActive(o.status))) &&
      (selected || [o.id, 'OS-' + o.id, o.titulo, o.endereco_servico, o.status, trackingState(o, 'tecnico').label].join(' ').toLocaleLowerCase('pt-BR').includes(term.trim().toLocaleLowerCase('pt-BR'))),
  );
  const rows = schedule && day && !selected ? matching.filter(o => visitOnDay(o, day)) : matching;
  if (schedule) rows.sort((a, b) => Date.parse(a.data_agendada!)-Date.parse(b.data_agendada!));
  async function update(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    if (!user || busy) return;
    const f = new FormData(e.currentTarget);
    const date = String(f.get('visit') ?? '');
    const previous = query.data?.find((row) => row.id === id);
    if (!previous || !step) return;
    setFeedbackOrder(id);
    if (previous.versao_etapa !== editVersion || !availableSteps(previous.status,previous.cotacao === 'aprovado',previous.financeiro).includes(step)) {
      setEditing('');
      setMessage('O chamado mudou. Confira a etapa atual antes de continuar.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await recordStep(
        id,
        editVersion,
        step,
        String(f.get('relato') ?? ''),
        schedulesVisit(step) && date ? new Date(date).toISOString() : undefined,
        schedulesVisit(step) ? Number(f.get('duracao')) : undefined,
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
        <button className="ux-link" onClick={() => {
          const next = new URLSearchParams(params);
          next.delete('ordem');
          next.delete('acao');
          setParams(next);
        }}>
          {schedule?'Voltar à agenda':group==='todos'?'Mostrar todos os chamados':'Voltar à seleção'}
        </button>
      )}
      {!selected && !schedule && query.isSuccess && <nav className="tech-filters" aria-label="Filtrar chamados">
        {Object.entries(groups).map(([key,label])=>{
          const n=key==='todos'?query.data.length:query.data.filter(o=>jobGroup(o)===key).length;
          if(!n && key!==group && key!=='todos') return null;
          return <button key={key} type="button" aria-pressed={key===group} onClick={()=>{
            const next=new URLSearchParams(params);
            next.set('fila',key);
            setParams(next,{preventScrollReset:true});
          }}>{label} · {n}</button>;
        })}
      </nav>}
      {!selected && <label className="ux-list-filter">
        Pesquisar atendimento
        <input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Protocolo, assunto, local ou situação"
        />
      </label>}
      {message && !rows.some(row => row.id === feedbackOrder) && <p role="status" className="ux-notice">{message}</p>}
      <div className={schedule && !selected ? 'ux-agenda' : undefined}>
        {schedule && !selected && <VisitCalendar visits={matching} day={day} onSelect={setDay} />}
        <section>
          {schedule && !selected && <h2>{day ? day.toLocaleDateString('pt-BR') : 'Atendimentos agendados'}</h2>}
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
              {selected && <OrderJourney order={o} role="tecnico" links={false} onQuote={()=>setQuoteFor(o.id)}/>}
              <div>
                {!selected && <>
                <span className="ux-status portal-status" data-tone={orderTone(o)}>{trackingState(o,'tecnico').label}</span>
                <h2>{o.titulo}</h2>
                <small>OS-{o.id.slice(0,8).toUpperCase()}</small>
                {o.cliente_id && <Counterparty role="cliente" id={o.cliente_id}/>}
                <p>
                  {o.endereco_servico && o.endereco_servico+' · '}
                  {o.data_agendada && visitActive(o.status) ? visitPeriod(o) : jobGroup(o)==='encerrados' ? 'Atendimento encerrado' : 'Data a combinar'}
                </p>
                </>}
                <details>
                  <summary>Ver descrição</summary>
                  <p className="whitespace-pre-line">{o.descricao}</p>
                </details>
              </div>
              {!o.mediacao_ativa && editing !== o.id && <TechnicianActions order={o} disabled={busy}
                onChoose={next => {
                  setStep(next);
                  setEditing(o.id);
                  setEditVersion(o.versao_etapa);
                  setMessage('');
                }}
                onQuote={() => {
                  setQuoteFor(o.id);
                  requestAnimationFrame(() => document.getElementById('orcamento-' + o.id)?.focus());
                }}
              />}
              {!o.mediacao_ativa && editing === o.id && step && (
                <form className="ux-form ux-work-update tech-confirm" aria-labelledby={'etapa-' + o.id} onSubmit={(e) => void update(e, o.id)}>
                  <h3 ref={formTitle} id={'etapa-' + o.id} tabIndex={-1}>{stepAction(step, o.status)}</h3>
                  {step === 'aguardando_aceite' && <p>Envie o relato ao cliente. Ele poderá confirmar o serviço ou pedir uma correção.</p>}
                  {step==='cancelada' && o.status==='aberta' && !o.cotacao && <p>Informe o motivo ao cliente. Ao confirmar, este chamado será encerrado.</p>}
                  {step === 'encerrada_sem_pecas' && <p>O chamado será encerrado. Para continuar quando a peça chegar, escolha “Aguardar uma peça”.</p>}
                  {schedulesVisit(step) && (
                    <>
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
                    <label>Duração prevista (minutos)
                      <input required type="number" name="duracao" min={1} step={1} defaultValue={o.duracao_visita_minutos ?? 60} />
                    </label>
                    </>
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
                      {step === 'aguardando_aceite' ? 'Enviar para confirmação do cliente' : 'Confirmar etapa'}
                    </button>
                    <button className="ux-link" type="button" disabled={busy} onClick={() => {
                      setEditing('');
                      requestAnimationFrame(() => document.getElementById('acoes-' + o.id)?.focus());
                    }}>
                      Voltar
                    </button>
                  </div>
                </form>
              )}
              {message && feedbackOrder === o.id && <p role="status" className="ux-notice">{message}</p>}
              {!selected && o.cliente_id && <Link className="ux-secondary" to={'/tecnico/mensagens?ordem=' + o.id}>Conversa do chamado</Link>}
              {o.cliente_id && user && (
                <div id={'orcamento-' + o.id} tabIndex={-1}>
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
                      closed={!!o.mediacao_ativa || quoteClosed(o.status)}
                    />
                  )}
                </div>
              )}
              {selected && o.cliente_id && <ServiceMediation key={o.id} order={o} technician/>}
              {selected && o.cotacao==='aprovado' && <AttendanceIssue order={o} technician/>}
              {selected && o.cliente_id && <OrderDocuments order={o.id} technician/>}
              {(selected || quoteFor===o.id) && o.cliente_id && <VisitFee order={o} technician/>}
              {!selected &&
                <Link className="ux-link" to={{search:new URLSearchParams({...Object.fromEntries(params),ordem:o.id}).toString()}}>Abrir atendimento e documentos</Link>}
              {o.status === 'aguardando_aceite' && <p>Entrega enviada. A decisão agora é do cliente.</p>}
              {o.status === 'contestada' && (
                <p>Confira o motivo no histórico e descreva a correção ao reenviar a entrega.</p>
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
        </section>
      </div>
    </TechnicianLayout>
  );
}
