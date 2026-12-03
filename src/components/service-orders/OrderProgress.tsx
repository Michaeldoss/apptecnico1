import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { orderStatusLabel, recordStep, stepError } from '@/lib/service-workflow';

export function OrderHistory({ id, version }: { id: string; version: number }) {
  const q = useQuery({
    queryKey: ['order-history', id, version],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('etapas_ordem_servico')
        .select('versao,situacao,autor_tipo,relato,registrado_em')
        .eq('ordem_id', id)
        .order('versao');
      if (error) throw error;
      return data;
    },
  });
  if (q.isError)
    return (
      <button className="ux-link" onClick={() => void q.refetch()}>
        Tentar carregar o histórico
      </button>
    );
  if (q.isPending) return <p role="status">Carregando andamento…</p>;
  if (!q.data.length) return null;
  return (
    <section aria-label="Histórico do atendimento" className="space-y-3">
      <h3>Histórico do atendimento</h3>
      <ol className="space-y-3">
        {q.data.map((e) => (
          <li key={e.versao} className="border-l-2 pl-3">
            <strong>
              {e.situacao === 'tecnico_atribuido'
                ? 'Chamado encaminhado ao técnico'
                : orderStatusLabel(e.situacao)}
            </strong>
            <p>
              {e.autor_tipo === 'cliente' ? 'Cliente' : 'Técnico'} ·{' '}
              {new Date(e.registrado_em).toLocaleString('pt-BR')}
            </p>
            {e.relato && <p className="whitespace-pre-line break-words">{e.relato}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function CustomerAcceptance({
  id,
  version,
  client,
}: {
  id: string;
  version: number;
  client: string;
}) {
  const cache = useQueryClient();
  const [contest, setContest] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function decide(step: 'concluida' | 'contestada') {
    if (busy) return;
    if (step === 'contestada' && note.trim().length < 10) {
      setError('Descreva o que precisa ser corrigido em pelo menos 10 caracteres.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await recordStep(id, version, step, step === 'contestada' ? note : undefined);
    } catch (e) {
      setError(stepError(e));
    } finally {
      await cache.invalidateQueries({ queryKey: ['customer-orders', client] });
      setBusy(false);
    }
  }
  return (
    <section className="ux-order-sheet space-y-3">
      <h3>Conferir o serviço entregue</h3>
      <p>Confira o relato do técnico no histórico. Sua confirmação encerra a ordem de serviço.</p>
      {contest ? (
        <form
          className="ux-form"
          onSubmit={(e) => {
            e.preventDefault();
            void decide('contestada');
          }}
        >
          <label>
            O que precisa ser corrigido?
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
              minLength={10}
              maxLength={2000}
              rows={3}
            />
          </label>
          <div className="ux-inline">
            <button className="ux-primary" disabled={busy}>
              Enviar contestação
            </button>
            <button
              type="button"
              className="ux-link"
              disabled={busy}
              onClick={() => {
                setContest(false);
                setError('');
              }}
            >
              Voltar
            </button>
          </div>
        </form>
      ) : (
        <div className="ux-inline">
          <button className="ux-primary" disabled={busy} onClick={() => void decide('concluida')}>
            Confirmar conclusão
          </button>
          <button className="ux-secondary" disabled={busy} onClick={() => setContest(true)}>
            Contestar serviço
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
