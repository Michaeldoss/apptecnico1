import { stockGroup, inventory } from '@/lib/seller';
import './seller.css';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import StoreLayout from '@/components/layout/StoreLayout';
export default function Stock() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [params] = useSearchParams();
  const key = params.get('saldo') ?? '';
  const group = Object.keys(inventory).includes(key) ? key : 'todos';
  const [term, setTerm] = useState('');
  const [message, setMessage] = useState('');
  const [updating, setUpdating] = useState('');
  const query = useQuery({
    queryKey: ['store-stock', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('produtos')
        .select('id,nome,codigo_peca,estoque,ativo,updated_at')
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
      await Promise.all([query.refetch(),cache.invalidateQueries({queryKey:['seller-counts']})]);
    } catch {
      setMessage('Não foi possível salvar a quantidade.');
    } finally {
      setUpdating('');
    }
  }
  const items = query.data ?? [];
  const found = items.filter(r=>(group==='todos'||stockGroup(r)===group) &&
    [r.nome,r.codigo_peca].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
  return (
    <StoreLayout
      title="Estoque da loja"
      action={
        <Link className="ux-primary" to="/loja/products/create">
          Cadastrar produto
        </Link>
      }
    >
      <nav className="seller-tabs" aria-label="Filtrar estoque">
        {Object.entries(inventory).map(([k,label])=>
          <Link key={k} to={'/loja/estoque?saldo='+k} aria-current={group===k?'page':undefined}>
            {label}{query.isSuccess && ' · '+(k==='todos'?items.length:items.filter(r=>stockGroup(r)===k).length)}
          </Link>)}
      </nav>
      <label className="ux-list-filter">
        Pesquisar por nome ou código da peça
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
                {p.codigo_peca && <small>Cód. {p.codigo_peca}</small>}
                <p className="seller-stock" data-level={stockGroup(p)}>
                  {p.ativo ? 'Ativo' : 'Inativo'} · {p.estoque ?? 0} unidades em estoque
                </p>
              </div>
              <form className="ux-inline" onSubmit={(e) => void save(e, p.id, p.updated_at)}>
                <label className="ux-list-filter">
                  Novo saldo total
                  <input
                    key={p.updated_at+":"+p.estoque}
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
