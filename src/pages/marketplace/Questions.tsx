import { type FormEvent, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import './marketplace.css';

function Answer({ id }: { id: string }) {
  const [answer, setAnswer] = useState('');
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('marketplace_answer', { p_id: id, p_answer: answer.trim() });
      if (error) throw error;
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ['market-questions'] }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <label>
        Responder ao comprador
        <textarea required value={answer} maxLength={1200} onChange={(e) => setAnswer(e.target.value)} />
      </label>
      <button disabled={save.isPending || !answer.trim()} className="mk-secondary">
        Enviar resposta
      </button>
      {save.isError && <p role="alert">Não foi possível enviar a resposta. Tente novamente.</p>}
    </form>
  );
}
export default function Questions({ product, seller = false }: { product?: string; seller?: boolean }) {
  const { user, userType, isLoading } = useAuth();
  const { pathname, search } = useLocation();
  const [question, setQuestion] = useState('');
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [limit, setLimit] = useState(10);
  const cache = useQueryClient();
  const list = useQuery({
    queryKey: ['market-questions', user?.id, seller, product, limit],
    enabled: !!user,
    refetchInterval: 60000,
    queryFn: async () => {
      let query = supabase
        .from('marketplace_questions')
        .select('id,product_id,product_name,question,answer,created_at')
        .eq(seller ? 'shop_id' : 'buyer_id', user!.id);
      if (product) query = query.eq('product_id', product);
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id')
        .limit(limit + 1);
      if (error) throw error;
      return data ?? [];
    },
  });
  const ask = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('marketplace_ask', {
        p_id: attempt,
        p_product: product!,
        p_question: question.trim(),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setQuestion('');
      setAttempt(crypto.randomUUID());
      await cache.invalidateQueries({ queryKey: ['market-questions'] });
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (question.trim().length >= 5) ask.mutate();
  }
  if (!product && list.isSuccess && !list.data.length) return null;
  return (
    <section className="mk-questions">
      <h2>
        {seller ? 'Perguntas dos compradores' : product ? 'Perguntar à loja' : 'Minhas perguntas às lojas'}
      </h2>
      {product && !seller && (
        <>
          {!user ? (
            <Link className="ux-link" to="/login" state={{ from: { pathname, search } }}>
              Entrar para fazer uma pergunta
            </Link>
          ) : (
            userType !== 'admin' && (
              <form onSubmit={submit}>
                <label>
                  Sua pergunta
                  <textarea
                    value={question}
                    minLength={5}
                    maxLength={1200}
                    required
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Esta peça é compatível com a minha máquina?"
                  />
                </label>
                <p>Somente você e a loja podem ver esta conversa.</p>
                <button className="mk-secondary" disabled={ask.isPending || question.trim().length < 5}>
                  Enviar pergunta
                </button>
                {ask.isSuccess && <p role="status">Pergunta enviada à loja.</p>}
                {ask.isError && (
                  <p role="alert">
                    {ask.error?.message?.startsWith('Limite de perguntas')
                      ? ask.error.message
                      : 'Não foi possível enviar a pergunta. Tente novamente.'}
                  </p>
                )}
              </form>
            )
          )}
        </>
      )}
      {user &&
        !isLoading &&
        (list.isError ? (
          <p role="alert">
            Não foi possível carregar suas perguntas.{' '}
            <button className="ux-link" onClick={() => void list.refetch()}>
              Tentar novamente
            </button>
          </p>
        ) : (
          list.data?.slice(0, limit).map((q) => (
            <article key={q.id}>
              {!product && (
                <Link className="ux-link" to={'/marketplace/produto/' + q.product_id}>
                  {q.product_name}
                </Link>
              )}
              <small>{new Date(q.created_at).toLocaleDateString('pt-BR')}</small>
              <p>{q.question}</p>
              {q.answer ? (
                <p>
                  <strong>Resposta da loja</strong> · {q.answer}
                </p>
              ) : seller ? (
                <Answer id={q.id} />
              ) : (
                <small>Aguardando resposta da loja</small>
              )}
            </article>
          ))
        ))}
      {list.data && list.data.length > limit && (
        <button className="ux-link" onClick={() => setLimit(limit + 10)}>
          Ver mais perguntas
        </button>
      )}
    </section>
  );
}
