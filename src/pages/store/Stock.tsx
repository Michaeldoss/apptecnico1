import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import StoreLayout from '@/components/layout/StoreLayout';
export default function Stock() {
  const { user } = useAuth();
  const [term, setTerm] = useState('');
  const [message, setMessage] = useState('');
  const [updating, setUpdating] = useState('');
  const query = useQuery({
    queryKey: ['store-stock', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('produtos')
        .select('id,nome,estoque,ativo,updated_at')
        .eq('loja_id', user!.id)
        .order('nome');
      if (error) throw error;
      return data ?? [];
    },
  });
  async function save(e: FormEvent<HTMLFormElement>, id: string, updatedAt: string) {
    e.preventDefault();
    if (!user || updating) return;
    const n = Number(new FormData(e.currentTarget).get('stock'));
    if (!Number.isInteger(n) || n < 0) return;
    setUpdating(id);
    setMessage('');
    try {
      const { error, data } = await supabase
        .from('produtos')
        .update({ estoque: n, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('loja_id', user.id)
        .eq('updated_at', updatedAt)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      setMessage(
        data ? 'Estoque atualizado.' : 'O registro mudou. Confira a quantidade e tente novamente.',
      );
      await query.refetch();
    } catch {
      setMessage('Não foi possível salvar a quantidade.');
    } finally {
      setUpdating('');
    }
  }
  const found = (query.data ?? []).filter((r) => r.nome.toLowerCase().includes(term.toLowerCase()));
  return (
    <StoreLayout
      title="Estoque da loja"
      action={
        <Link className="ux-primary" to="/loja/products/create">
          Cadastrar produto
        </Link>
      }
    >
      <label className="ux-list-filter">
        Pesquisar produto
        <input value={term} onChange={(e) => setTerm(e.target.value)} />
      </label>
      {message && (
        <p role="status" className="ux-notice">
          {message}
        </p>
      )}
      <div className="ux-records">
        {query.isLoading ? (
          <p>Consultando estoque…</p>
        ) : query.isError ? (
          <button className="ux-link" onClick={() => void query.refetch()}>
            Falha na consulta. Tentar novamente
          </button>
        ) : found.length ? (
          found.map((p) => (
            <article key={p.id}>
              <div>
                <h2>{p.nome}</h2>
                <p>
                  {p.ativo ? 'Ativo' : 'Inativo'} · {p.estoque ?? 0} unidades em estoque
                </p>
              </div>
              <form className="ux-inline" onSubmit={(e) => void save(e, p.id, p.updated_at)}>
                <label className="ux-list-filter">
                  Quantidade
                  <input
                    key={p.updated_at}
                    name="stock"
                    type="number"
                    min="0"
                    step="1"
                    defaultValue={p.estoque ?? 0}
                    required
                  />
                </label>
                <button className="ux-secondary" disabled={!!updating}>
                  Salvar
                </button>
              </form>
            </article>
          ))
        ) : (
          <p className="ux-empty">Nenhum produto encontrado.</p>
        )}
      </div>
    </StoreLayout>
  );
}
