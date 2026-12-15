import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, LockKeyhole, RotateCcw } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import './pix-pilot.css';

const choices = {
  conclusao: {
    title: 'Serviço concluído',
    description: 'O técnico entregou e o cliente confirmou.',
    customer: 0,
  },
  cancelamento: {
    title: 'Cancelado antes da visita',
    description: 'O cliente cancelou antes do atendimento.',
    customer: 620,
  },
  diagnostico: {
    title: 'Encerrado por falta de peça',
    description: 'O cliente aprovou R$ 100 de diagnóstico separadamente e o técnico registrou sua execução.',
    customer: 520,
  },
} as const;
type Scenario = keyof typeof choices;
type State = {
  stage: string;
  message: string;
  next?: string;
  expiry?: string;
  daysLeft?: number | null;
  fee?: number;
  commission?: number;
  commissionRefund?: number;
  commissionKept?: number;
  escrowStatus?: string;
  refunded?: number;
  releasedGross?: number;
  image?: string;
  qr?: string;
};
const actions: Record<string, string> = {
  criar: 'Gerar Pix de teste',
  pagar: 'Simular pagamento no Asaas',
  estornar: 'Solicitar estorno de teste',
  confirmar_estorno: 'Simular confirmação do estorno',
  liberar: 'Liberar garantia de teste',
};
const signup = 'https://sandbox.asaas.com/';

function Demonstration() {
  const [paid, setPaid] = useState(false);
  const [outcome, setOutcome] = useState<Scenario | null>(null);
  const selected = outcome ? choices[outcome] : null;
  const service = 620 - (selected?.customer ?? 0);
  const commission = service / 10; // Illustrative rate without fees, local demo only.
  return (
    <section className="pix-panel" aria-label="Simulação local">
      <ol className="pix-steps" aria-label="Etapas da simulação">
        {['Orçamento', 'Valor em garantia', 'Resultado'].map((item, i) => (
          <li key={item} aria-current={(outcome ? 2 : paid ? 1 : 0) === i ? 'step' : undefined}>
            {item}
          </li>
        ))}
      </ol>
      {!paid ? (
        <>
          <h2>Orçamento aprovado</h2>
          <p>Troca de cabeça de impressão</p>
          <strong className="pix-total">{formatCurrency(620)}</strong>
          <button className="ux-primary" onClick={() => setPaid(true)}>
            Simular pagamento por Pix <ArrowRight size={17} />
          </button>
        </>
      ) : selected ? (
        <>
          <h2>{selected.title}</h2>
          <p>{selected.description}</p>
          <div className="pix-balances">
            <div>
              <span>Devolução ao cliente</span>
              <strong>{formatCurrency(selected.customer)}</strong>
            </div>
            <div>
              <span>Parcela do técnico</span>
              <strong>{formatCurrency(service - commission)}</strong>
            </div>
            <div>
              <span>Comissão do Instalei</span>
              <strong>{formatCurrency(commission)}</strong>
            </div>
          </div>
          <p className="pix-fine">
            Exemplo com comissão fictícia de 10% sobre o serviço realizado. Esta simulação desconsidera as
            tarifas do Asaas.
          </p>
          <button
            className="ux-secondary"
            onClick={() => {
              setOutcome(null);
              setPaid(false);
            }}
          >
            <RotateCcw size={16} /> Reiniciar simulação
          </button>
        </>
      ) : (
        <>
          <div className="pix-held">
            <LockKeyhole size={22} />
            <div>
              <strong>{formatCurrency(620)} em garantia</strong>
              <p>Simulação de valor retido durante o atendimento.</p>
            </div>
          </div>
          <h2>Como o atendimento terminou?</h2>
          <div className="pix-choices">
            {(Object.keys(choices) as Scenario[]).map((key) => (
              <button type="button" key={key} onClick={() => setOutcome(key)}>
                <span>
                  <strong>{choices[key].title}</strong>
                  <small>{choices[key].description}</small>
                </span>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

async function invoke<T>(action: string, scenario?: Scenario): Promise<T> {
  const { data, error } = await supabase.functions.invoke('asaas-pix-teste', {
    body: { action, scenario },
  });
  if (error) {
    if (error.context instanceof Response) {
      if (error.context.status === 403 && action === 'status') return { authorized: false } as T;
      let message = '';
      try {
        message = (await error.context.json()).error;
      } catch {
        /* Gateway returned no JSON. */
      }
      if (message) throw Error(message);
    }
    throw Error('Não foi possível consultar o piloto. Tente novamente.');
  }
  return data;
}

function Deadline({ state }: { state: State }) {
  const days = state.daysLeft;
  if (!state.expiry || state.escrowStatus !== 'ACTIVE' || days == null) return null;
  const date = state.expiry.split('-').reverse().join('/');
  const label =
    days <= 0
      ? 'Prazo no limite ou encerrado. Confira o Asaas.'
      : days === 1
        ? 'Vence amanhã. Revise agora qualquer pendência.'
        : days <= 3
          ? `Faltam ${days} dias. Priorize a revisão de pendências.`
          : days <= 7
            ? `Faltam ${days} dias. Confira se há contestação.`
            : `Faltam ${days} dias.`;
  return (
    <p role={days <= 3 ? 'alert' : undefined}>
      A garantia vence em {date}. <strong>{label}</strong>{' '}
      {days <= 7 && 'A contestação não suspende a liberação automática.'}
    </p>
  );
}

function ProviderRun({ scenario }: { scenario: Scenario }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['asaas-piloto', user?.id, scenario],
    queryFn: () => invoke<State>('consultar', scenario),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const state = query.data;
  async function advance() {
    if (!state?.next || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await invoke<State>(state.next, scenario);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      await query.refetch();
      setBusy(false);
    }
  }
  if (query.isPending) return <p role="status">Consultando o sandbox…</p>;
  return (
    <div className="pix-run" aria-live="polite">
      {query.isError && <p role="alert">{query.error.message}</p>}
      {state && (
        <>
          <strong>{state.message}</strong>
          <Deadline state={state} />
          {state.commission != null && state.fee != null && (
            <div>
              <p>
                O Asaas informou {formatCurrency(state.fee)} em tarifas e {formatCurrency(state.commission)}{' '}
                de comissão inicial.
              </p>
              {state.commissionRefund != null && state.commissionRefund > 0 && (
                <p>
                  {state.refunded != null ? 'Comissão devolvida' : 'Comissão a devolver'}:{' '}
                  {formatCurrency(state.commissionRefund)}
                </p>
              )}
              {state.stage === 'concluido' && state.commissionKept != null && (
                <p>Comissão final do Instalei no teste: {formatCurrency(state.commissionKept)}</p>
              )}
            </div>
          )}
          {state.refunded != null && <p>Estorno confirmado: {formatCurrency(state.refunded)}</p>}
          {state.releasedGross != null && (
            <p>Valor bruto cuja garantia foi liberada: {formatCurrency(state.releasedGross)}</p>
          )}
          {state.image && state.qr && (
            <details>
              <summary>Ver QR Code do sandbox</summary>
              <img
                width="160"
                height="160"
                alt="QR Code de teste do Asaas"
                src={'data:image/png;base64,' + state.image}
              />
              <label>
                Pix Copia e Cola de teste
                <textarea readOnly value={state.qr} />
              </label>
            </details>
          )}
        </>
      )}
      {message && <p role="alert">{message}</p>}
      <div className="ux-inline">
        {state?.next && !query.isError && (
          <button disabled={busy || query.isFetching} className="ux-primary" onClick={() => void advance()}>
            {actions[state.next]}
          </button>
        )}
        <button
          disabled={busy || query.isFetching}
          className="ux-link"
          onClick={() => {
            setMessage('');
            void query.refetch();
          }}
        >
          Consultar situação
        </button>
      </div>
    </div>
  );
}

function ConnectionCheck() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function verify() {
    setBusy(true);
    setMessage('');
    try {
      const { days } = await invoke<{ days: number }>('verificar');
      setMessage(
        `Contas e cliente conferidos. Garantia ativa por ${days} ${days === 1 ? 'dia' : 'dias'}. Nenhuma cobrança foi gerada.`,
      );
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button type="button" className="ux-link" disabled={busy} onClick={() => void verify()}>
        {busy ? 'Verificando…' : 'Verificar conexão sem gerar cobrança'}
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function ProviderPanel() {
  const { user } = useAuth();
  const [scenario, setScenario] = useState<Scenario>('conclusao');
  const q = useQuery({
    queryKey: ['asaas-piloto-acesso', user?.id],
    enabled: !!user,
    queryFn: () =>
      invoke<{ authorized?: boolean; configured?: boolean; missing?: string[]; demoPercent?: number }>(
        'status',
      ),
    retry: false,
  });
  if (!user || q.data?.authorized === false) return null;
  return (
    <section className="pix-panel">
      <h2>Teste com o Asaas</h2>
      {q.isPending ? (
        <p role="status">Consultando configuração…</p>
      ) : q.isError ? (
        <>
          <p role="alert">{q.error.message}</p>
          <button className="ux-link" onClick={() => void q.refetch()}>
            Consultar novamente
          </button>
        </>
      ) : !q.data.configured ? (
        <>
          <p>
            Complete a configuração no servidor para testar o Pix com garantia. Use apenas dados fictícios do
            sandbox.
          </p>
          {!!q.data.missing?.length && (
            <div>
              <strong>Pendências de configuração</strong>
              <ul>
                {q.data.missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="ux-inline">
            <a className="ux-secondary" href={signup} target="_blank" rel="noreferrer">
              Abrir sandbox do Asaas
            </a>
            <button className="ux-link" onClick={() => void q.refetch()}>
              Verificar conexão
            </button>
          </div>
        </>
      ) : (
        <>
          <ConnectionCheck key={user.id} />
          {q.data.demoPercent != null && (
            <p>
              Comissão de teste de {q.data.demoPercent}% sobre o valor após tarifas. A divisão da cobrança não
              libera a garantia.
            </p>
          )}
          <label>
            Cenário de homologação
            <select value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)}>
              {(Object.keys(choices) as Scenario[]).map((k) => (
                <option key={k} value={k}>
                  {choices[k].title}
                </option>
              ))}
            </select>
          </label>
          <p>{choices[scenario].description}</p>
          <ProviderRun key={user.id + scenario} scenario={scenario} />
        </>
      )}
    </section>
  );
}

export default function PixPilot() {
  return (
    <PublicLayout>
      <div className="in-frame pix-pilot">
        <header>
          <span className="pix-env">
            <Check size={15} /> Ambiente de testes
          </span>
          <h1>Teste de pagamento por Pix</h1>
          <p>
            Experimente o pagamento de um atendimento de R$ 620. A simulação funciona sem conta no Asaas e usa
            valores fictícios.
          </p>
        </header>
        <Demonstration />
        <ProviderPanel />
      </div>
    </PublicLayout>
  );
}
