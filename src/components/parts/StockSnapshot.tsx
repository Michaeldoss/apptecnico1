import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';

export default function StockSnapshot({ alerts }: { alerts?: boolean }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['technical-stock', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pecas')
        .select('id,nome,estoque,preco')
        .eq('tecnico_id', user!.id)
        .eq('ativo', true)
        .order('nome');
      if (error) throw error;
      return data;
    },
  });
  if (q.isPending) return <p role="status">Consultando estoque…</p>;
  if (q.isError)
    return (
      <button className="ux-link" onClick={() => q.refetch()}>
        Tentar consultar estoque novamente
      </button>
    );
  const low = q.data.filter((p) => (p.estoque ?? 0) <= 3);
  return (
    <section className="ux-order-sheet">
      <h2>{alerts ? 'Peças com até três unidades' : 'Resumo do estoque ativo'}</h2>
      {alerts ? (
        low.length ? (
          <ul>
            {low.map((p) => (
              <li key={p.id}>
                {p.nome} · {p.estoque ?? 0} un.
              </li>
            ))}
          </ul>
        ) : (
          <p>Nenhuma peça ativa está abaixo do limite de reposição.</p>
        )
      ) : (
        <dl>
          <dt>Peças cadastradas</dt>
          <dd>{q.data.length}</dd>
          <dt>Unidades em estoque</dt>
          <dd>{q.data.reduce((n, p) => n + (p.estoque ?? 0), 0)}</dd>
          <dt>Valor de venda do estoque atual</dt>
          <dd>{formatCurrency(q.data.reduce((n, p) => n + (p.estoque ?? 0) * Number(p.preco), 0))}</dd>
        </dl>
      )}
    </section>
  );
}
