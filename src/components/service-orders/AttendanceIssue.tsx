import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TrackedOrder } from './OrderJourney';

export default function AttendanceIssue({
  order,
  technician = false,
}: {
  order: TrackedOrder;
  technician?: boolean;
}) {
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
  return null;
}
