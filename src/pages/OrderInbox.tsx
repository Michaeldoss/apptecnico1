import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import Workspace from '@/components/layout/Workspace';
import OrderConversation from '@/components/service-orders/OrderConversation';
import { supabase } from '@/integrations/supabase/client';

export default function OrderInbox({ area }: { area: 'cliente' | 'tecnico' }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const order = params.get('ordem');
  const [search, setSearch] = useState('');
  const owner = area === 'cliente' ? 'cliente_id' : 'tecnico_id';
  const list = useInfiniteQuery({
    queryKey: ['order-inbox', user?.id, area, search.trim()],
    enabled: !!user && !order,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let q = supabase
        .from('conversas_os')
        .select('id,titulo,atividade_em,ultima_mensagem,ultima_tem_foto')
        .eq(owner, user!.id);
      if (search.trim()) q = q.ilike('titulo', '%' + search.trim().replace(/[\\%_]/g, '\\$&') + '%');
      const { data, error } = await q
        .order('atividade_em', { ascending: false })
        .order('id')
        .range(pageParam, pageParam + 29);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (last, pages) => (last.length === 30 ? pages.length * 30 : undefined),
    refetchInterval: 10000,
  });
  const thread = useQuery({
    queryKey: ['order-inbox-thread', user?.id, area, order],
    enabled: !!user && !!order,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('id,titulo,tecnico_id,cliente_id')
        .eq(owner, user!.id)
        .eq('id', order!)
        .not('tecnico_id', 'is', null)
        .not('cliente_id', 'is', null)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const rows = list.data?.pages.flat() ?? [];
  const t = thread.data;
  return (
    <Workspace area={area} title="Mensagens" subtitle="Converse com a outra parte pelo chamado.">
      {order ? (
        <>
          <button className="ux-link" onClick={() => setParams({})}>
            Voltar às conversas
          </button>
          {thread.isPending ? (
            <p role="status">Abrindo chamado…</p>
          ) : thread.isError ? (
            <button type="button" className="ux-link" onClick={() => void thread.refetch()}>
              Tentar abrir chamado novamente
            </button>
          ) : t?.tecnico_id && user ? (
            <section className="ux-order-sheet">
              <h2>{t.titulo}</h2>
              <Link
                className="ux-link"
                to={area === 'cliente' ? '/cliente/servicos/' + t.id : '/tecnico/servicos?ordem=' + t.id}
              >
                Ver atendimento
              </Link>
              <OrderConversation
                key={user.id + t.id + t.tecnico_id}
                order={t.id}
                technician={t.tecnico_id}
                user={user.id}
              />
            </section>
          ) : (
            <p className="ux-empty">Conversa indisponível para esta conta.</p>
          )}
        </>
      ) : (
        <>
          <label className="ux-list-filter">
            Pesquisar pelo assunto do chamado
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <div className="ux-records">
            {list.isPending ? (
              <p role="status">Carregando conversas…</p>
            ) : list.isError ? (
              <button className="ux-link" onClick={() => void list.refetch()}>
                Tentar carregar conversas novamente
              </button>
            ) : rows.length ? (
              rows.map((row) => (
                <article key={row.id}>
                  <div>
                    <h2>{row.titulo}</h2>
                    <p className="line-clamp-2 break-words">
                      {row.ultima_mensagem ||
                        (row.ultima_tem_foto ? 'Foto do atendimento' : 'Nenhuma mensagem ainda.')}
                    </p>
                  </div>
                  <button className="ux-secondary" onClick={() => setParams({ ordem: row.id })}>
                    Abrir conversa
                  </button>
                </article>
              ))
            ) : (
              <p className="ux-empty">
                {search
                  ? 'Nenhum chamado corresponde à busca.'
                  : 'As conversas aparecem aqui quando um chamado tem cliente e técnico definidos.'}
              </p>
            )}
          </div>
          {list.hasNextPage && (
            <button
              className="ux-link"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              Carregar mais chamados
            </button>
          )}
        </>
      )}
    </Workspace>
  );
}
