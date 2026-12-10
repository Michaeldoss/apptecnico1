import CheckoutFlow, { StepNav } from './CheckoutFlow';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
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
function Basket({ review }: { review: boolean }) {
  const { cart, removeFromCart, updateQuantity, clearCart } = useCart();
  const { user } = useAuth();
  const [params] = useSearchParams();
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
        .select('id,nome,loja,loja_id,capa,preco,estoque,retirada_local')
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
  const subtotal = rows.reduce((sum, i) => sum + Math.round((i.offer?.preco ?? 0)*100) * i.quantity, 0)/100;
  return (
    <>
      <Link className="mk-back" to="/marketplace">
        <ChevronLeft size={16} /> Continuar comprando
      </Link>
      <h1>{review ? 'Finalizar compra' : 'Meu carrinho'}</h1>
      {review && chosen.length === 0 && <StepNav step={-1} />}
      {chosen.length === 0 ? (
        <div className="mk-empty">
          <ShoppingCart />
          <div>
            <h2>Seu carrinho está vazio</h2>
            {review && (
              <p>
                Escolha um anúncio para conferir o endereço, comparar entregas e revisar o total de cada loja.
              </p>
            )}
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
      ) : review && valid ? (
        <CheckoutFlow
          rows={rows}
          clear={() => {
            if (!direct) clearCart();
          }}
        />
      ) : (
        <div className="mk-basket">
          <div>
            {Array.from(shops).map(([shop, items]) => (
              <section key={shop} className="mk-panel">
                <h2>
                  <Store size={19} /> {items[0].offer?.loja || 'Itens indisponíveis'}
                </h2>
                {items.every(i=>i.offer?.retirada_local) && <span className="mk-pickup">Retirada disponível para todos os itens desta loja</span>}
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
                {items.every(i=>i.offer && i.quantity>=1 && Number.isInteger(i.quantity) && i.quantity<=(i.offer.estoque??0)) &&
                  <div className="mk-subtotal"><span>Subtotal da loja sem frete</span>
                    <strong>{formatCurrency(items.reduce((sum,i)=>sum+Math.round(i.offer!.preco*100)*i.quantity,0)/100)}</strong></div>}
              </section>
            ))}
            {valid && <FreightEstimate items={rows.map((i) => ({ id: i.id, quantity: i.quantity }))} />}
          </div>
          <aside className="mk-panel mk-summary">
            <h2>Resumo da compra</h2>
            <p>
              Subtotal dos produtos <strong>{valid?formatCurrency(subtotal):'A revisar'}</strong>
            </p>
            {valid && <small>{shops.size>1?shops.size+' lojas · cada loja terá sua própria entrega ou retirada.':'Frete calculado à parte por loja e CEP.'}</small>}
            {valid ? (
              <Link className="mk-primary" to="/checkout">
                Continuar compra
              </Link>
            ) : (
              <p>
                Revise os itens para continuar.{' '}
                <Link className="ux-link" to={direct ? '/marketplace' : '/carrinho'}>
                  Alterar itens
                </Link>
              </p>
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
