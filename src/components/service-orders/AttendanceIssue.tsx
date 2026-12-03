import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { stepError } from '@/lib/service-workflow';
import type { TrackedOrder } from './OrderJourney';

export default function AttendanceIssue({
  order,
  technician = false,
}: {
  order: TrackedOrder;
  technician?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const cache = useQueryClient();
  const issue = useQuery({
    queryKey: ['comparecimento', order.id, technician],
    refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('faltas_tecnicas_os')
        .select('situacao,relato,decisao')
        .eq('ordem_id', order.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (issue.isError)
    return (
      <button className="ux-link" onClick={() => void issue.refetch()}>
        Tentar consultar o comparecimento
      </button>
    );
  if (!issue.isSuccess) return null;
  if (issue.data)
    return (
      <section className="oj-fee">
        <h3>Ocorrência de comparecimento</h3>
        <p>{issue.data.relato}</p>
        <strong>
          {issue.data.situacao === 'em_analise'
            ? 'Registros divergentes · repasse em análise'
            : issue.data.situacao === 'confirmada'
              ? 'Ausência confirmada'
              : 'Ausência não confirmada'}
        </strong>
        <p>
          {issue.data.decisao ??
            'A equipe precisa conferir o histórico. Cliente e técnico podem anexar documentos e registrar sua versão na conversa do chamado.'}
        </p>
        {issue.data.situacao === 'confirmada' && (
          <p>
            Eventual valor pago e retido deve voltar integralmente ao cliente.
            Consulte o status em Pagamentos.
          </p>
        )}
      </section>
    );
  const due =
    order.data_agendada && Date.parse(order.data_agendada) <= Date.now();
  if (
    technician ||
    order.cotacao !== 'aprovado' ||
    order.status === 'concluida' ||
    (!due &&
      !order.houve_chegada &&
      !['em_andamento', 'aguardando_aceite', 'contestada'].includes(
        order.status || '',
      )) ||
    ['liberado', 'estornado', 'liquidado_com_taxa'].includes(order.financeiro)
  )
    return null;
  if (!open)
    return (
      <button className="ux-link" onClick={() => setOpen(true)}>
        O técnico não compareceu
      </button>
    );
  return (
    <form
      className="ux-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const note = String(
          new FormData(e.currentTarget).get('relato') || '',
        ).trim();
        setBusy(true);
        setMessage('');
        try {
          const { error } = await supabase.rpc('informar_ausencia_os', {
            p_ordem: order.id,
            p_relato: note,
          });
          if (error) throw error;
          await Promise.all([
            issue.refetch(),
            cache.invalidateQueries({ queryKey: ['customer-orders'] }),
            cache.invalidateQueries({ queryKey: ['rastreio-historico'] }),
          ]);
        } catch (err) {
          setMessage(stepError(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Informar ausência do técnico</h3>
      <label>
        O que aconteceu no horário combinado?
        <textarea required name="relato" minLength={10} maxLength={1500} />
      </label>
      <p>
        Ao confirmar, o chamado será encerrado se ainda estiver aberto. Se
        houver registro de chegada ou execução, o repasse ficará em análise.
      </p>
      <div className="ux-inline">
        <button disabled={busy} className="ux-secondary">
          Confirmar ausência e solicitar devolução
        </button>
        <button
          type="button"
          disabled={busy}
          className="ux-link"
          onClick={() => setOpen(false)}
        >
          Voltar
        </button>
      </div>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
