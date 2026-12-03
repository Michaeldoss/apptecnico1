import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { prepareProductPhoto } from '@/lib/productPhoto';
import './order-conversation.css';

type Cursor = { criada_em: string; id: string };
const size = 30;
const time = (date: string) =>
  new Date(date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

async function photoForMessage(file: File) {
  const image = await prepareProductPhoto(file, 1600);
  const prefix = 'data:image/webp;base64,';
  if (!image.startsWith(prefix)) throw new Error('Este navegador não conseguiu preparar a foto.');
  const bytes = atob(image.slice(prefix.length));
  if (bytes.length > 716800) throw new Error('A foto ficou muito grande. Escolha uma imagem menor.');
  return '\\x' + Array.from(bytes, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
}

function MessagePhoto({ id, user, technician }: { id: string; user: string; technician: string }) {
  const [open, setOpen] = useState(false);
  const image = useQuery({
    queryKey: ['order-message-photo', user, technician, id],
    enabled: open,
    gcTime: 0,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('mensagens_os').select('foto').eq('id', id).single();
      if (error || !data.foto?.startsWith('\\x')) throw new Error('Foto indisponível.');
      const hex = data.foto.slice(2);
      const bytes = new Uint8Array(hex.length / 2);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      return new Blob([bytes], { type: 'image/webp' });
    },
  });
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!open || !image.data) {
      setSrc('');
      return;
    }
    const url = URL.createObjectURL(image.data);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [image.data, open]);
  return (
    <div>
      <button type="button" className="ux-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Fechar foto' : 'Ver foto do atendimento'}
      </button>
      {open &&
        (image.isError ? (
          <button type="button" className="ux-link" onClick={() => void image.refetch()}>
            Tentar abrir foto novamente
          </button>
        ) : src ? (
          <img className="order-chat-photo" src={src} alt="Foto anexada ao chamado" />
        ) : (
          <p role="status">Abrindo foto…</p>
        ))}
    </div>
  );
}

export default function OrderConversation({
  order,
  technician,
  user,
}: {
  order: string;
  technician: string;
  user: string;
}) {
  const cache = useQueryClient();
  const key = ['order-conversation', user, order, technician];
  const history = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as Cursor | null,
    queryFn: async ({ pageParam: cursor }) => {
      let query = supabase
        .from('mensagens_os')
        .select('id,autor_id,criada_em,texto,tem_foto')
        .eq('ordem_id', order)
        .eq('tecnico_id', technician);
      if (cursor)
        query = query.or(
          'criada_em.lt.' +
            cursor.criada_em +
            ',and(criada_em.eq.' +
            cursor.criada_em +
            ',id.lt.' +
            cursor.id +
            ')',
        );
      const { data, error } = await query
        .order('criada_em', { ascending: false })
        .order('id', { ascending: false })
        .limit(size);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (page) => (page.length === size ? page[page.length - 1] : undefined),
    refetchInterval: 6000,
    gcTime: 0,
  });
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const fileField = useRef<HTMLInputElement>(null);
  const attempt = useRef('');
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  function edit() {
    attempt.current = '';
    setError('');
    setFeedback('');
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending.current || (!draft.trim() && !file)) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setFeedback('');
    const id = (attempt.current ||= crypto.randomUUID());
    try {
      const foto = file ? await photoForMessage(file) : null;
      const { error: failure } = await supabase.from('mensagens_os').insert({
        id,
        ordem_id: order,
        tecnico_id: technician,
        texto: draft.trim(),
        foto,
      });
      if (failure) {
        if (failure.code !== '23505') throw failure;
        // A previous submission may have committed before the connection dropped.
        const previous = await supabase
          .from('mensagens_os')
          .select('id')
          .eq('id', id)
          .eq('ordem_id', order)
          .eq('autor_id', user)
          .maybeSingle();
        if (previous.error || !previous.data) throw failure;
      }
      attempt.current = '';
      setDraft('');
      setFile(null);
      if (fileField.current) fileField.current.value = '';
      setFeedback('Mensagem enviada.');
      await Promise.all([
        cache.invalidateQueries({ queryKey: key }),
        cache.invalidateQueries({ queryKey: ['order-inbox', user] }),
      ]);
    } catch (err) {
      setError(
        err instanceof Error && /foto|imagem|navegador/i.test(err.message)
          ? err.message
          : 'Não foi possível confirmar o envio. Tente novamente.',
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const rows = history.data?.pages.flat().reverse() ?? [];
  const log = useRef<HTMLOListElement>(null);
  const view = useRef({ first: '', last: '', height: 0, follow: true });
  const first = rows[0]?.id ?? '';
  const last = rows[rows.length - 1]?.id ?? '';
  useLayoutEffect(() => {
    const node = log.current;
    if (!node) return;
    const previous = view.current;
    if (!previous.last || (previous.follow && last !== previous.last)) node.scrollTop = node.scrollHeight;
    else if (previous.first && first !== previous.first && previous.last === last)
      node.scrollTop += node.scrollHeight - previous.height;
    view.current = {
      first,
      last,
      height: node.scrollHeight,
      follow: node.scrollHeight - node.scrollTop - node.clientHeight < 50,
    };
  }, [first, last]);
  return (
    <section className="order-conversation" aria-label="Conversa do chamado">
      <h3>Conversa do chamado</h3>
      <p>Mensagens e fotos ficam registradas nesta ordem de serviço.</p>
      {history.hasNextPage && (
        <button
          className="ux-link"
          type="button"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          Carregar mensagens anteriores
        </button>
      )}
      {history.isError && (
        <p role="alert">
          Falha ao consultar mensagens.{' '}
          <button type="button" className="ux-link" onClick={() => void history.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {history.isPending && <p role="status">Carregando conversa…</p>}
      {history.isSuccess && !rows.length && <p>Envie a primeira mensagem sobre este atendimento.</p>}
      {rows.length > 0 && (
        <ol
          ref={log}
          tabIndex={0}
          onScroll={(e) => {
            const node = e.currentTarget;
            view.current.follow = node.scrollHeight - node.scrollTop - node.clientHeight < 50;
            view.current.height = node.scrollHeight;
          }}
          className="order-chat-history"
          aria-label="Histórico de mensagens"
        >
          {rows.map((m) => (
            <li key={m.id} data-mine={m.autor_id === user}>
              <div className="order-chat-by">
                <strong>
                  {m.autor_id === user ? 'Você' : m.autor_id === technician ? 'Técnico' : 'Cliente'}
                </strong>{' '}
                <time dateTime={m.criada_em}>{time(m.criada_em)}</time>
              </div>
              {m.texto && <p>{m.texto}</p>}
              {m.tem_foto && <MessagePhoto id={m.id} user={user} technician={technician} />}
            </li>
          ))}
        </ol>
      )}
      <form className="order-chat-form" onSubmit={send}>
        <label>
          Mensagem
          <textarea
            value={draft}
            maxLength={3000}
            disabled={busy}
            onChange={(e) => {
              edit();
              setDraft(e.target.value);
            }}
            rows={2}
            placeholder="Escreva sobre este atendimento"
          />
        </label>
        <label>
          Adicionar foto <small>(opcional)</small>
          <input
            type="file"
            ref={fileField}
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              edit();
              setFile(e.target.files?.[0] ?? null);
            }}
          />
        </label>
        <button className="ux-primary" disabled={busy || (!draft.trim() && !file)}>
          {busy ? 'Enviando…' : 'Enviar mensagem'}
        </button>
        {error && <p role="alert">{error}</p>}
        {feedback && <p role="status">{feedback}</p>}
      </form>
    </section>
  );
}
