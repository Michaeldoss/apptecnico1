import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ShoppingCart, Store, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/hooks/useCart';
import { supabase } from '@/integrations/supabase/client';
import { validProductId } from '@/lib/marketplace';
import { formatCurrency } from '@/lib/format';
import FreightEstimate from '@/components/commerce/FreightEstimate';
import MarketLayout, { OfferPhoto } from './MarketLayout';

interface Selection {
  id: string;
  quantity: number;
  name?: string;
  price?: number;
  referral?: string;
}
function requestMessage(error: unknown) {
  if (
    typeof error === 'object' &&
    error &&
    'message' in error &&
    typeof error.message === 'string' &&
    /^(O estoque mudou|O preço mudou|Um anúncio saiu|Escolha anúncios|Limite de solicitações|Entre com uma conta|Confira as quantidades|Revise a solicitação)/.test(
      error.message,
    )
  )
    return error.message;
  return 'Não foi possível confirmar o envio do pré-pedido. Tente novamente.';
}
function Basket({ review }: { review: boolean }) {
  const { cart, removeFromCart, updateQuantity, clearCart } = useCart();
  const { user, userType, isLoading } = useAuth();
  const [params] = useSearchParams();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [attempt, setAttempt] = useState<{ key: string; id: string } | null>(null);
  const direct = review && params.has('produto');
  const chosen: Selection[] = direct
    ? [
        {
          id: params.get('produto') ?? '',
          quantity: Number(params.get('qtd') ?? 1),
          referral: params.get('ref') ?? undefined,
        },
      ]
    : cart.items.map((i) => ({
        id: i.product.id,
        quantity: i.quantity,
        name: i.product.nome,
        price: i.product.preco,
        referral: i.product.referral,
      }));
  const ids = chosen
    .map((i) => i.id)
    .filter(validProductId)
    .sort();
  const query = useQuery({
    queryKey: ['market-basket', ids],
    enabled: ids.length > 0 && chosen.length <= 50,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('marketplace_offers')
        .select('id,nome,loja,loja_id,capa,preco,estoque')
        .in('id', ids);
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = chosen.map((s) => ({ ...s, offer: query.data?.find((o) => o.id === s.id) }));
  const shops = new Map<string, typeof rows>();
  for (const line of rows) {
    const key = line.offer?.loja_id || 'unavailable';
    shops.set(key, [...(shops.get(key) ?? []), line]);
  }
  const valid =
    rows.length > 0 &&
    rows.length <= 50 &&
    rows.every(
      (i) =>
        i.offer &&
        Number.isInteger(i.quantity) &&
        i.quantity >= 1 &&
        i.quantity <= Math.min(i.offer.estoque ?? 0, 999999) &&
        i.offer.loja_id !== user?.id,
    );
  const subtotal = rows.reduce((sum, i) => sum + (i.offer?.preco ?? 0) * i.quantity, 0);
  const send = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!valid || !user) throw Error();
      const lines = rows
        .map((i) => ({
          id: i.id,
          quantity: i.quantity,
          price: i.offer!.preco,
          referral: validProductId(i.referral ?? null) ? i.referral! : null,
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
      const key = JSON.stringify([user.id, lines]);
      let id = attempt?.key === key ? attempt.id : crypto.randomUUID();
      try {
        const last = JSON.parse(sessionStorage.getItem('market-request-attempt') || 'null');
        if (last?.key === key && validProductId(last.id)) id = last.id;
        sessionStorage.setItem('market-request-attempt', JSON.stringify({ key, id }));
      } catch {
        /* Use the same attempt in memory if storage is unavailable. */
      }
      setAttempt({ key, id });
      const { error } = await supabase.rpc('marketplace_request', { p_batch: id, p_lines: lines });
      if (error) throw error;
      return id;
    },
    onSuccess: async (id) => {
      await cache.invalidateQueries({ queryKey: ['market-requests'] });
      if (!direct) clearCart();
      try {
        sessionStorage.removeItem('market-request-attempt');
      } catch {}
      navigate('/minhas-compras?solicitacao=' + id, { replace: true });
    },
    onError: () => {
      void query.refetch();
    },
  });
  return (
    <>
      <Link className="mk-back" to="/marketplace">
        <ChevronLeft size={16} /> Continuar comprando
      </Link>
      <h1>{review ? 'Revisar compra' : 'Meu carrinho'}</h1>
      {chosen.length === 0 ? (
        <div className="mk-empty">
          <ShoppingCart />
          <div>
            <h2>Seu carrinho está vazio</h2>
            <Link className="ux-link" to="/marketplace">
              Explorar Marketplace
            </Link>
          </div>
        </div>
      ) : chosen.length > 50 ? (
        <div className="mk-panel">
          <p>Você pode revisar até 50 produtos diferentes por vez. Remova itens para continuar.</p>
          {chosen.map((i) => (
            <p key={i.id}>
              {i.name}{' '}
              <button className="ux-link" onClick={() => removeFromCart(i.id)}>
                Remover
              </button>
            </p>
          ))}
        </div>
      ) : ids.length > 0 && query.isPending ? (
        <p role="status">Conferindo preço e estoque…</p>
      ) : query.isError ? (
        <p role="alert">
          Não foi possível atualizar os anúncios.{' '}
          <button className="ux-link" onClick={() => void query.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : (
        <div className="mk-basket">
          <div>
            {Array.from(shops).map(([shop, items]) => (
              <section key={shop} className="mk-panel">
                <h2>
                  <Store size={19} /> {items[0].offer?.loja || 'Itens indisponíveis'}
                </h2>
                {items.map((i) => (
                  <div className="mk-line" key={i.id}>
                    <div className="mk-mini-photo">
                      <OfferPhoto src={i.offer?.capa} name={i.offer?.nome ?? ''} />
                    </div>
                    <div>
                      <Link to={'/marketplace/produto/' + i.id}>
                        {i.offer?.nome || i.name || 'Anúncio indisponível'}
                      </Link>
                      {i.offer && <p>{formatCurrency(i.offer.preco)} por unidade</p>}
                      {i.offer && i.price !== undefined && i.offer.preco !== i.price && (
                        <small>Preço atualizado pela loja</small>
                      )}
                      {i.offer && i.offer.loja_id === user?.id && <p>Este anúncio pertence à sua loja.</p>}
                      {(!i.offer ||
                        !Number.isInteger(i.quantity) ||
                        i.quantity < 1 ||
                        i.quantity > Math.min(i.offer.estoque ?? 0, 999999)) && (
                        <p role="status">
                          {i.offer
                            ? 'Confira a quantidade. Estoque atual: ' + (i.offer.estoque ?? 0)
                            : 'Este item saiu da vitrine.'}
                        </p>
                      )}
                      {!review && (
                        <div className="mk-line-actions">
                          <label>
                            Qtd.{' '}
                            <input
                              type="number"
                              min="1"
                              max={Math.min(i.offer?.estoque ?? 1, 999999)}
                              value={i.quantity}
                              onChange={(e) => {
                                const n = Number(e.target.value);
                                if (
                                  Number.isInteger(n) &&
                                  n > 0 &&
                                  n <= Math.min(i.offer?.estoque ?? 0, 999999)
                                )
                                  updateQuantity(i.id, n, i.offer?.estoque ?? 0);
                              }}
                            />
                          </label>
                          <button
                            aria-label={'Remover ' + (i.offer?.nome || i.name)}
                            onClick={() => removeFromCart(i.id)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      )}
                      {review && <p>Quantidade: {i.quantity}</p>}
                    </div>
                    {i.offer && <strong>{formatCurrency(i.offer.preco * i.quantity)}</strong>}
                  </div>
                ))}
              </section>
            ))}
            {valid && <FreightEstimate items={rows.map((i) => ({ id: i.id, quantity: i.quantity }))} />}
          </div>
          <aside className="mk-panel mk-summary">
            <h2>Resumo da compra</h2>
            <p>
              Subtotal dos produtos <strong>{formatCurrency(subtotal)}</strong>
            </p>
            <small>Frete calculado à parte por loja e CEP.</small>
            {review ? (
              <>
                <h3>Pré-pedido sem cobrança</h3>
                <p>
                  O pagamento protegido ainda está indisponível. A loja pode confirmar a disponibilidade. O
                  pré-pedido não reserva estoque nem autoriza o envio.
                </p>
                {!user && !isLoading ? (
                  <Link className="mk-primary" to="/login" state={{ from: { pathname, search } }}>
                    Entrar para enviar pré-pedido
                  </Link>
                ) : (
                  <button
                    className="mk-primary"
                    disabled={!valid || !user || isLoading || userType === 'admin' || send.isPending}
                    onClick={() => send.mutate()}
                  >
                    {send.isPending ? 'Enviando…' : 'Enviar pré-pedido'}
                  </button>
                )}
                {send.isError && <p role="alert">{requestMessage(send.error)}</p>}
                <Link
                  className="ux-link"
                  to={
                    direct && validProductId(chosen[0].id)
                      ? '/marketplace/produto/' +
                        chosen[0].id +
                        (validProductId(chosen[0].referral ?? null) ? '?ref=' + chosen[0].referral : '')
                      : '/carrinho'
                  }
                >
                  Alterar itens
                </Link>
              </>
            ) : valid ? (
              <Link className="mk-primary" to="/checkout">
                Continuar compra
              </Link>
            ) : (
              <p>Revise os itens para continuar.</p>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
export default function MarketBasket({ review = false }: { review?: boolean }) {
  return (
    <MarketLayout>
      <Basket review={review} />
    </MarketLayout>
  );
}
