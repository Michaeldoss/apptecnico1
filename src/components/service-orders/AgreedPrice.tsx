import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { stepError } from '@/lib/service-workflow';

export default function AgreedPrice({
  order,
  quote,
  issuer,
  client,
  technician,
}: {
  order: string;
  quote: string | null;
  issuer: boolean;
  client: string;
  technician: string;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const cache = useQueryClient();
  const q = useQuery({
    queryKey: ['valor-combinado', order, client, technician],
    refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sugestoes_orcamento_os')
        .select('valor,observacao')
        .eq('ordem_id', order)
        .eq('tecnico_id', technician)
        .order('criada_em', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  return (
    <div>
      {q.isError && (
        <button className="ux-link" onClick={() => void q.refetch()}>
          Consultar valor sugerido pelo cliente
        </button>
      )}
      {q.data && (
        <p>
          <strong>
            Valor sugerido pelo cliente · {formatCurrency(q.data.valor)}
          </strong>{' '}
          {q.data.observacao}
        </p>
      )}
      {!issuer &&
        (open ? (
          <form
            className="ux-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const f = new FormData(e.currentTarget);
              setBusy(true);
              setMessage('');
              try {
                const { error } = await supabase.rpc('sugerir_valor_os', {
                  p_ordem: order,
                  p_orcamento: quote,
                  p_valor: Number(f.get('valor')),
                  p_observacao: String(f.get('nota') || ''),
                });
                if (error) throw error;
                await Promise.all([
                  q.refetch(),
                  cache.invalidateQueries({ queryKey: ['quotes', order] }),
                  cache.invalidateQueries({
                    queryKey: ['customer-orders', client],
                  }),
                ]);
                setMessage(
                  'Valor enviado ao técnico para preparar o orçamento.',
                );
                setOpen(false);
              } catch (err) {
                setMessage(stepError(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Total combinado com o técnico (R$)
              <input
                type="number"
                min=".01"
                max="99999999.99"
                step=".01"
                name="valor"
                required
              />
            </label>
            <label>
              O que foi combinado? (opcional)
              <textarea
                name="nota"
                maxLength={500}
                placeholder="Ex.: peças inclusas e 50% do deslocamento na entrada"
              />
            </label>
            <p>
              {quote
                ? 'A proposta atual será recusada e o técnico poderá enviar uma revisada.'
                : 'O técnico receberá sua sugestão e enviará o orçamento para seu aceite.'}
            </p>
            <div className="ux-inline">
              <button className="ux-secondary" disabled={busy}>
                Enviar valor para o técnico
              </button>
              <button
                type="button"
                className="ux-link"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Voltar
              </button>
            </div>
          </form>
        ) : (
          <button className="ux-link" onClick={() => setOpen(true)}>
            {quote ? 'Pedir ajuste no valor' : 'Informar valor combinado'}
          </button>
        ))}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
