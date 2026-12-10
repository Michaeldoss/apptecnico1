import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Camera, Check, CheckCheck, Expand, MessageCircle, Play } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { prepareProductPhoto } from '@/lib/productPhoto';
import { chatDay, chatTime } from './chat-date';
import ChatComposer, { type ChatDraft } from './ChatComposer';
import './order-conversation.css';

type Cursor = { criada_em: string; id: string };
const hex = (bytes: Uint8Array) =>
  '\\x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
async function photoForMessage(file: File) {
  const image = await prepareProductPhoto(file, 1600),
    prefix = 'data:image/webp;base64,';
  if (!image.startsWith(prefix)) throw new Error('Este navegador não conseguiu preparar a foto.');
  const bytes = atob(image.slice(prefix.length));
  if (bytes.length > 716800) throw new Error('A foto ficou muito grande. Escolha uma imagem menor.');
  return hex(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
}
function MessageMedia({
  id,
  kind,
  user,
  technician,
}: {
  id: string;
  kind: 'foto' | 'audio';
  user: string;
  technician: string;
}) {
  const [open, setOpen] = useState(false),
    [url, setUrl] = useState('');
  const q = useQuery({
    queryKey: ['order-media', user, technician, id, kind],
    enabled: open,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const res =
        kind === 'foto'
          ? await supabase.from('mensagens_os').select('foto').eq('id', id).single()
          : await supabase.from('mensagens_os').select('audio,audio_tipo').eq('id', id).single();
      if (res.error || !res.data) throw new Error('Anexo indisponível');
      const row = res.data,
        raw = 'foto' in row ? row.foto : row.audio,
        mime = 'foto' in row ? 'image/webp' : row.audio_tipo;
      if (!raw?.startsWith('\\x') || !mime) throw new Error('Anexo indisponível');
      const bytes = new Uint8Array((raw.length - 2) / 2);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(raw.slice(i * 2 + 2, i * 2 + 4), 16);
      return new Blob([bytes], { type: mime });
    },
  });
  useEffect(() => {
    if (!q.data || !open) {
      setUrl('');
      return;
    }
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data, open]);
  return (
    <div className="mc-media">
      {(!open || kind === 'foto') && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {kind === 'foto' ? <Camera size={17} /> : <Play size={17} />}{' '}
          {kind === 'foto' ? (open ? 'Fechar foto' : 'Ver foto do atendimento') : 'Ouvir áudio'}
        </button>
      )}
      {open &&
        (q.isError ? (
          <button type="button" onClick={() => void q.refetch()}>
            Tentar abrir anexo novamente
          </button>
        ) : !url ? (
          <small role="status">Abrindo…</small>
        ) : kind === 'foto' ? (
          <img src={url} alt="Foto anexada ao chamado" />
        ) : (
          <audio src={url} controls autoPlay aria-label="Áudio do atendimento" />
        ))}
    </div>
  );
}

export default function OrderConversation({
  order,
  technician,
  user,
  expanded = false,
}: {
  order: string;
  technician: string;
  user: string;
  expanded?: boolean;
}) {
  const cache = useQueryClient(),
    key = ['order-conversation', user, order, technician];
  const history = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as Cursor | null,
    queryFn: async ({ pageParam: cursor }) => {
      let q = supabase
        .from('historico_chat_os')
        .select('id,autor_id,criada_em,texto,tem_foto,tem_audio,lida_em')
        .eq('ordem_id', order)
        .eq('tecnico_id', technician);
      if (cursor)
        q = q.or(
          'criada_em.lt.' +
            cursor.criada_em +
            ',and(criada_em.eq.' +
            cursor.criada_em +
            ',id.lt.' +
            cursor.id +
            ')',
        );
      const { data, error } = await q
        .order('criada_em', { ascending: false })
        .order('id', { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (page) => (page.length === 30 ? page[page.length - 1] : undefined),
    refetchInterval: 4000,
    gcTime: 0,
  });
  async function send(d: ChatDraft) {
    const foto = d.photo ? await photoForMessage(d.photo) : null;
    const audio = d.voice ? hex(new Uint8Array(await d.voice.arrayBuffer())) : null;
    const { error } = await supabase
      .from('mensagens_os')
      .insert({
        id: d.id,
        ordem_id: order,
        tecnico_id: technician,
        texto: d.text,
        foto,
        audio,
        audio_tipo: d.voice?.type || null,
      });
    if (error) {
      if (error.code !== '23505') throw new Error('Não foi possível confirmar o envio. Tente novamente.');
      const prev = await supabase
        .from('mensagens_os')
        .select('id')
        .eq('id', d.id)
        .eq('ordem_id', order)
        .eq('autor_id', user)
        .maybeSingle();
      if (prev.error || !prev.data) throw new Error('Não foi possível confirmar o envio. Tente novamente.');
    }
    view.current.follow = true;
    await Promise.all([
      cache.invalidateQueries({ queryKey: key }),
      cache.invalidateQueries({ queryKey: ['order-inbox', user] }),
    ]);
  }
  const rows = history.data?.pages.flat().reverse() ?? [];
  const log = useRef<HTMLOListElement>(null);
  const view = useRef({ first: '', last: '', height: 0, follow: true });
  const first = rows[0]?.id ?? '',
    last = rows.at(-1)?.id ?? '';
  useLayoutEffect(() => {
    const node = log.current;
    if (!node) return;
    const prev = view.current;
    if (!prev.last || (prev.follow && last !== prev.last)) node.scrollTop = node.scrollHeight;
    else if (prev.first && first !== prev.first && prev.last === last)
      node.scrollTop += node.scrollHeight - prev.height;
    view.current = {
      first,
      last,
      height: node.scrollHeight,
      follow: node.scrollHeight - node.scrollTop - node.clientHeight < 60,
    };
  }, [first, last]);
  const unread = rows
    .filter((m) => m.autor_id !== user && !m.lida_em)
    .map((m) => m.id)
    .join(',');
  useEffect(() => {
    const node = log.current;
    if (!node || !unread || !('IntersectionObserver' in window)) return;
    const seen = new Set<string>();
    let timer: number | undefined,
      live = true;
    async function flush() {
      if (!live || document.visibilityState !== 'visible' || !seen.size) return;
      const batch = [...seen];
      seen.clear();
      const { error } = await supabase.from('leituras_mensagens_os').upsert(
        batch.map((mensagem_id) => ({ mensagem_id })),
        { onConflict: 'mensagem_id', ignoreDuplicates: true },
      );
      if (!error) {
        void cache.invalidateQueries({ queryKey: ['order-inbox', user] });
        void cache.invalidateQueries({ queryKey: ['order-conversation', user, order, technician] });
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.unread;
          if (!id) continue;
          if (e.isIntersecting && document.visibilityState === 'visible') seen.add(id);
        }
        if (seen.size) {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => void flush(), 180);
        }
      },
      { threshold: 0 },
    );
    const observe = () => {
      observer.disconnect();
      if (document.visibilityState === 'visible')
        node.querySelectorAll('[data-unread]').forEach((el) => observer.observe(el));
      else seen.clear();
    };
    observe();
    document.addEventListener('visibilitychange', observe);
    return () => {
      live = false;
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', observe);
    };
  }, [unread, history.dataUpdatedAt, cache, user, order, technician]);
  return (
    <section
      className={'mc-chat' + (expanded ? ' mc-expanded' : ' mc-embedded')}
      aria-label="Conversa do chamado"
    >
      {!expanded && (
        <header className="mc-embed-head">
          <h3>
            <MessageCircle size={18} /> Conversa do chamado
          </h3>
          <Link
            aria-label="Abrir conversa no painel de mensagens"
            to={'/' + (user === technician ? 'tecnico' : 'cliente') + '/mensagens?ordem=' + order}
          >
            <Expand size={18} />
          </Link>
        </header>
      )}
      <ol
        ref={log}
        tabIndex={0}
        aria-label="Histórico de mensagens"
        className="mc-history"
        onScroll={(e) => {
          const n = e.currentTarget;
          view.current.follow = n.scrollHeight - n.scrollTop - n.clientHeight < 60;
          view.current.height = n.scrollHeight;
        }}
      >
        {history.hasNextPage && (
          <li className="mc-info">
            <button
              type="button"
              disabled={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              Carregar mensagens anteriores
            </button>
          </li>
        )}
        {history.isError && (
          <li className="mc-info" role="alert">
            Falha ao consultar mensagens.{' '}
            <button type="button" onClick={() => void history.refetch()}>
              Tentar novamente
            </button>
          </li>
        )}
        {history.isPending && (
          <li className="mc-info" role="status">
            Carregando conversa…
          </li>
        )}
        {history.isSuccess && !rows.length && (
          <li className="mc-info">Envie a primeira mensagem sobre este atendimento.</li>
        )}
        {rows.map((m, i) => {
          const mine = m.autor_id === user,
            day = chatDay(m.criada_em);
          return (
            <Fragment key={m.id}>
              {(!i || chatDay(rows[i - 1].criada_em) !== day) && <li className="mc-day">{day}</li>}
              <li
                className="mc-bubble"
                data-mine={mine}
                data-unread={!mine && !m.lida_em ? m.id : undefined}
              >
                <strong className="sr-only">
                  {mine ? 'Você' : m.autor_id === technician ? 'Técnico' : 'Cliente'}
                </strong>
                {m.tem_foto && <MessageMedia id={m.id} user={user} technician={technician} kind="foto" />}
                {m.tem_audio && <MessageMedia id={m.id} user={user} technician={technician} kind="audio" />}
                {m.texto && <p>{m.texto}</p>}
                <span className="mc-meta">
                  <time dateTime={m.criada_em}>{chatTime(m.criada_em)}</time>
                  {mine &&
                    (m.lida_em ? (
                      <span className="mc-read" aria-label="Lida" title="Lida">
                        <CheckCheck size={16} />
                      </span>
                    ) : (
                      <span aria-label="Enviada" title="Enviada">
                        <Check size={14} />
                      </span>
                    ))}
                </span>
              </li>
            </Fragment>
          );
        })}
      </ol>
      <ChatComposer draftKey={[user,order,technician]} onSend={send} />
    </section>
  );
}
