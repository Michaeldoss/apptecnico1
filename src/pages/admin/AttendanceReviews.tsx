import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { orderStatusLabel, stepError } from '@/lib/service-workflow';

export default function AttendanceReviews() {
  const [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState('');
  const q = useQuery({
    queryKey: ['admin', 'comparecimento'],
    refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        'ocorrencias_comparecimento_os',
      );
      if (error) throw error;
      return data;
    },
  });
  if (q.isSuccess && !q.data.length) return null;
  return (
    <section className="ux-order-sheet">
      <h2>Comparecimentos em análise</h2>
      {q.isPending ? (
        <p>Consultando ocorrências…</p>
      ) : q.isError ? (
        <button className="ux-link" onClick={() => void q.refetch()}>
          Tentar carregar ocorrências
        </button>
      ) : !q.data.length ? (
        <p>Nenhuma ausência aguardando decisão.</p>
      ) : (
        q.data.map((item) => (
          <details key={item.ordem_id}>
            <summary>
              {item.titulo} ·{' '}
              {new Date(item.registrada_em).toLocaleDateString('pt-BR')}
            </summary>
            <p>Protocolo {item.ordem_id}</p>
            <p>Relato do cliente · {item.relato}</p>
            {item.agendamento && (
              <p>
                Visita prevista para{' '}
                {new Date(item.agendamento).toLocaleString('pt-BR')}.
              </p>
            )}
            <ol>
              {item.historico.map((e, i) => (
                <li key={i}>
                  {new Date(e.em).toLocaleString('pt-BR')} · {e.papel} ·{' '}
                  {orderStatusLabel(e.etapa)} {e.relato && ' — ' + e.relato}
                </li>
              ))}
            </ol>
            <form
              className="ux-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const data = new FormData(e.currentTarget);
                setBusy(true);
                setFeedback('');
                try {
                  const { error } = await supabase.rpc(
                    'analisar_comparecimento_os',
                    {
                      p_ordem: item.ordem_id,
                      p_confirmada: data.get('decisao') === 'sim',
                      p_parecer: String(data.get('parecer')).trim(),
                    },
                  );
                  if (error) throw error;
                  await q.refetch();
                  setFeedback('Decisão registrada e participantes avisados.');
                } catch (err) {
                  setFeedback(stepError(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Decisão
                <select required name="decisao" defaultValue="">
                  <option value="" disabled>
                    Selecione após conferir as evidências
                  </option>
                  <option value="sim">
                    Ausência confirmada · devolver o valor retido
                  </option>
                  <option value="nao">
                    Ausência não confirmada · aplicar a regra do atendimento
                  </option>
                </select>
              </label>
              <label>
                Justificativa que as duas partes receberão
                <textarea
                  required
                  minLength={10}
                  maxLength={1500}
                  name="parecer"
                />
              </label>
              <button disabled={busy} className="ux-primary">
                Registrar decisão
              </button>
            </form>
          </details>
        ))
      )}
      {feedback && <p role="status">{feedback}</p>}
    </section>
  );
}
