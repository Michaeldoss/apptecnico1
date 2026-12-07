import { Counterparty } from '@/components/reputation/Reputation';
import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  ClipboardList,
  LoaderCircle,
  MessageCircle,
  MessagesSquare,
  Mic,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { AlertBell } from '@/components/service-orders/AlertBell';
import { Brand } from '@/components/layout/Brand';
import { areas } from '@/components/layout/navigation';
import OrderConversation from '@/components/service-orders/OrderConversation';
import { chatDay, chatTime } from '@/components/service-orders/chat-date';
import './order-inbox.css';

const summary =
  'id,titulo,tecnico_id,cliente_id,atividade_em,ultima_mensagem,ultima_tem_foto,ultima_tem_audio,ultimo_autor,nao_lidas,participante' as const;
function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0]?.[0], words.length > 1 ? words.at(-1)?.[0] : '']
    .join('')
    .toLocaleUpperCase('pt-BR');
  const tone = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
  return (
    <span className={'im-avatar im-tone-' + tone} aria-hidden="true">
      {initials || '•'}
    </span>
  );
}
export default function OrderInbox({ area }: { area: 'cliente' | 'tecnico' }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const order = params.get('ordem');
  const [search, setSearch] = useState('');
  const [unread, setUnread] = useState(false);
  const owner = area === 'cliente' ? 'cliente_id' : 'tecnico_id';
  const shell = useRef<HTMLElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => {
      if (shell.current) shell.current.style.setProperty('--im-height', viewport.height + 'px');
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, []);
  const list = useInfiniteQuery({
    queryKey: ['order-inbox', user?.id, area, search.trim(), unread],
    enabled: !!user,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let q = supabase.from('conversas_os').select(summary).eq(owner, user!.id);
      if (search.trim()) q = q.ilike('busca', '%' + search.trim().replace(/[\\%_]/g, '\\$&') + '%');
      if (unread) q = q.gt('nao_lidas', 0);
      const { data, error } = await q
        .order('atividade_em', { ascending: false })
        .order('id')
        .range(pageParam, pageParam + 29);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (last, pages) => (last.length === 30 ? pages.length * 30 : undefined),
    refetchInterval: 8000,
  });
  const thread = useQuery({
    queryKey: ['order-inbox-thread', user?.id, area, order],
    enabled: !!user && !!order,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('conversas_os')
        .select(summary)
        .eq(owner, user!.id)
        .eq('id', order!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const rows = [...new Map(list.data?.pages.flat().map((r) => [r.id, r])).values()];
  const t = thread.data || rows.find((r) => r.id === order);
  const details = area === 'cliente' ? '/cliente/servicos/' + order : '/tecnico/servicos?ordem=' + order;
  const searchInput = useRef<HTMLInputElement>(null);
  return (
    <main ref={shell} className="im-shell" data-portal={area} data-open={!!order} id="conteudo">
      <div className="im-top">
        <Brand />
        <span className="im-top-divider" />
        <span>Mensagens</span>
        <Link className="im-portal" to={areas[area].home}>
          <ArrowLeft size={16} /> Voltar ao painel
        </Link>
      </div>
      <div className="im-layout">
        <aside className="im-list-pane" aria-label="Conversas">
          <header className="im-list-header">
            <div className="im-list-title">
              <span className="im-inbox-icon">
                <MessagesSquare size={22} />
              </span>
              <h1>Conversas</h1>
            </div>
            <AlertBell area={area} />
            <Link className="im-mobile-return" to={areas[area].home} aria-label="Voltar ao painel">
              <ArrowLeft size={20} />
            </Link>
          </header>
          <div className="im-tools">
            <label className="im-search">
              <Search size={18} />
              <input
                ref={searchInput}
                type="search"
                aria-label="Buscar por nome, assunto ou OS"
                placeholder="Nome, assunto ou OS"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setSearch('');
                    searchInput.current?.focus();
                  }}
                >
                  <X size={16} />
                </button>
              )}
            </label>
            <div className="im-filters" role="group" aria-label="Filtrar conversas">
              <button aria-pressed={!unread} onClick={() => setUnread(false)}>
                Todas
              </button>
              <button aria-pressed={unread} onClick={() => setUnread(true)}>
                Não lidas
              </button>
            </div>
          </div>
          <div className="im-rows">
            {list.isPending ? (
              <p className="im-status" role="status">
                Carregando conversas…
              </p>
            ) : list.isError ? (
              <button className="im-action" onClick={() => void list.refetch()}>
                Tentar carregar conversas novamente
              </button>
            ) : rows.length ? (
              rows.map((row) => {
                const day = chatDay(row.atividade_em);
                const media = row.ultima_tem_audio ? (
                  <Mic size={14} />
                ) : row.ultima_tem_foto ? (
                  <Camera size={14} />
                ) : null;
                return (
                  <Link
                    key={row.id}
                    className="im-row"
                    aria-current={row.id === order ? 'page' : undefined}
                    to={'/' + area + '/mensagens?ordem=' + row.id}
                  >
                    <Avatar name={row.participante} />
                    <div className="im-row-copy">
                      <div className="im-row-top">
                        <strong>{row.participante}</strong>
                        <time dateTime={row.atividade_em}>
                          {day === 'Hoje' ? chatTime(row.atividade_em) : day}
                        </time>
                      </div>
                      <span className="im-topic">{row.titulo}</span>
                      <div className="im-preview">
                        <span>
                          {media}
                          {row.ultimo_autor === user?.id ? 'Você: ' : ''}
                          {row.ultima_mensagem ||
                            (row.ultima_tem_audio
                              ? 'Mensagem de voz'
                              : row.ultima_tem_foto
                                ? 'Foto'
                                : 'Iniciar conversa')}
                        </span>
                        {row.nao_lidas > 0 && (
                          <b aria-label={row.nao_lidas === 1 ? '1 não lida' : row.nao_lidas + ' não lidas'}>
                            {row.nao_lidas > 99 ? '99+' : row.nao_lidas}
                          </b>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="im-empty-list">
                <MessageCircle size={24} />
                <strong>
                  {search
                    ? 'Nenhuma conversa encontrada'
                    : unread
                      ? 'Nenhuma conversa não lida'
                      : 'Você ainda não tem conversas'}
                </strong>
                {!search && !unread && (
                  <Link to={area === 'cliente' ? '/cliente/servicos' : '/tecnico/servicos'}>
                    Ver meus chamados <ChevronRight size={14} />
                  </Link>
                )}
              </div>
            )}
            {list.hasNextPage && (
              <button
                className="im-action"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Carregar mais conversas
              </button>
            )}
          </div>
        </aside>
        <section className="im-thread" aria-label="Atendimento selecionado">
          {order ? (
            <>
              <header className="im-thread-head">
                <button
                  type="button"
                  className="im-back"
                  aria-label="Voltar às conversas"
                  onClick={() => setParams({})}
                >
                  <ArrowLeft size={22} />
                </button>
                {t && (
                  <>
                    <Avatar name={t.participante} />
                    <div className="im-contact">
                      <h2>{t.participante}</h2>
                      <Counterparty role={area==='tecnico'?'cliente':'tecnico'} id={area==='tecnico'?t.cliente_id:t.tecnico_id}/>
                      <span>
                        OS-{t.id.slice(0, 8).toUpperCase()} · {t.titulo}
                      </span>
                    </div>
                    <Link className="im-details" to={details+'#protecao-do-atendimento'} aria-label="Informar um problema no atendimento" title="Proteção do atendimento"><ShieldCheck size={19}/></Link>
                    <Link
                      className="im-details"
                      to={details}
                      aria-label="Ver atendimento"
                      title="Ver atendimento"
                    >
                      <ClipboardList size={18} />
                      <span>Ver atendimento</span>
                    </Link>
                  </>
                )}
              </header>
              {t && user ? (
                <OrderConversation
                  key={user.id + t.id + t.tecnico_id}
                  order={t.id}
                  technician={t.tecnico_id}
                  user={user.id}
                  expanded
                />
              ) : thread.isPending ? (
                <p className="im-status" role="status">
                  <LoaderCircle size={18} /> Abrindo conversa…
                </p>
              ) : thread.isError ? (
                <button className="im-action" onClick={() => void thread.refetch()}>
                  Tentar abrir conversa novamente
                </button>
              ) : (
                <p className="im-status">Conversa indisponível para esta conta.</p>
              )}
            </>
          ) : (
            <div className="im-idle">
              <span>
                <MessagesSquare size={42} strokeWidth={1.4} />
              </span>
              <h2>Escolha uma conversa</h2>
              <p>Selecione um chamado para ver as mensagens e responder.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
