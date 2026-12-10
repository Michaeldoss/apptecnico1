import {formatCurrency} from '@/lib/format';
import {lineValue} from '@/lib/offer-delivery';
import { Counterparty } from '@/components/reputation/Reputation';
import { savePreference, useMarketPreference } from '@/lib/market-preferences';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ZoomIn, ChevronLeft, Heart, ShoppingCart, Store } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/hooks/useCart';
import { supabase } from '@/integrations/supabase/client';
import { categoryLabel, dispatchLabel, publicPhoto, validProductId } from '@/lib/marketplace';
import { Price } from './Discovery';
import { CompareToggle, CompareBar } from './Compare';
import FreightEstimate from '@/components/commerce/FreightEstimate';
import Questions from './Questions';
import MarketLayout, { OfferPhoto } from './MarketLayout';

function Listing({ id }: { id: string }) {
  const [params] = useSearchParams();
  const gallery=useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState(0);
  const [qty, setQty] = useState(1);
  const { user } = useAuth();
  const { addToCart, cart } = useCart();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['market-detail', id],
    queryFn: async () => {
      const { data: offer, error } = await supabase
        .from('marketplace_offers')
        .select(
          'id,loja_id,loja,cidade,estado,nome,preco,estoque,categoria,marca,modelo,modelos_compativeis,preco_anterior,tipo_peca,codigo_peca,prazo_postagem_dias,retirada_local',
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (!offer) return null;
      const { data: detail, error: detailError } = await supabase
        .from('produtos')
        .select('imagens_url,descricao')
        .eq('id', id)
        .eq('ativo', true)
        .maybeSingle();
      if (detailError) throw detailError;
      return (
        detail && {
          ...offer,
          descricao: detail.descricao,
          photos: Array.isArray(detail.imagens_url) ? detail.imagens_url.filter(publicPhoto) : [],
        }
      );
    },
  });
  const compare = useMarketPreference(user?.id, 'compare');
  const favorites = useMarketPreference(user?.id, 'favorites');
  const [favoriteError, setFavoriteError] = useState(false);
  const seenId = query.data?.id;
  useEffect(() => {
    if (seenId) savePreference(user?.id, 'seen', seenId);
  }, [seenId, user?.id]);
  if (query.isPending) return <p role="status">Abrindo anúncio…</p>;
  if (query.isError)
    return (
      <p role="alert">
        Não foi possível carregar o anúncio.{' '}
        <button className="ux-link" onClick={() => void query.refetch()}>
          Tentar novamente
        </button>
      </p>
    );
  const p = query.data;
  if (!p) return <h1>Anúncio indisponível</h1>;
  const stock = p.estoque ?? 0;
  const ref = params.get('ref');
  const selected = cart.items.find((item) => item.product.id === p.id)?.quantity ?? 0;
  const owned = user?.id === p.loja_id;
  const limit=Math.min(stock,999999);
  const validQty=Number.isInteger(qty)&&qty>=1&&qty<=limit;
  function buy() {
    const url = new URLSearchParams({ produto: id, qtd: String(qty) });
    if (validProductId(ref)) url.set('ref', ref);
    navigate('/checkout?' + url);
  }
  return (
    <>
      <div className="mk-detail">
        <section className="mk-gallery" aria-label="Fotos do produto">
          <div className="mk-main-photo">
            <OfferPhoto src={p.photos[photo]} name={p.nome} />
            {p.photos.length>0 && <button type="button" className="mk-zoom" onClick={()=>gallery.current?.showModal()}><ZoomIn size={18}/> Ampliar</button>}
          </div>
          <dialog ref={gallery} className="mk-lightbox" aria-label="Fotos ampliadas">
            <div><strong>{p.nome}</strong><button onClick={()=>gallery.current?.close()}>Fechar</button></div>
            <OfferPhoto src={p.photos[photo]} name={p.nome}/>
            {p.photos.length>1 && <div><button onClick={()=>setPhoto((photo+p.photos.length-1)%p.photos.length)}>Anterior</button>
              <span>{photo+1} / {p.photos.length}</span><button onClick={()=>setPhoto((photo+1)%p.photos.length)}>Próxima</button></div>}
          </dialog>
          {p.photos.length > 1 && (
            <div className="mk-thumbs">
              {p.photos.map((src, i) => (
                <button
                  key={i}
                  aria-label={'Ver foto ' + (i + 1)}
                  aria-pressed={i === photo}
                  onClick={() => setPhoto(i)}
                >
                  <img src={src} alt="" />
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="mk-buy">
          <Link to={'/marketplace?categoria=' + encodeURIComponent(p.categoria ?? '')}>
            {categoryLabel(p.categoria)}
          </Link>
          <div className="ret-product-heading">
            <h1>{p.nome}</h1>
            <button
              aria-label={favorites.includes(p.id) ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
              aria-pressed={favorites.includes(p.id)}
              onClick={() => setFavoriteError(!savePreference(user?.id, 'favorites', p.id, true))}
            >
              <Heart size={22} />
            </button>
          </div>
          {favoriteError && <p role="alert">Não foi possível salvar neste navegador.</p>}
          <Counterparty role="loja" id={p.loja_id}/>
          <Link className="mk-seller-link" to={'/marketplace?loja=' + p.loja_id}>
            <Store size={16} />
            {p.loja}{' '}
            {[p.cidade, p.estado].filter(Boolean).join(' / ') &&
              ' · ' + [p.cidade, p.estado].filter(Boolean).join(' / ')}
          </Link>
          <Price current={p.preco} previous={p.preco_anterior} />
          {p.prazo_postagem_dias != null && <p>{dispatchLabel(p.prazo_postagem_dias)}</p>}
          {p.retirada_local && <p>Retirada gratuita na loja · combine o horário com o vendedor.</p>}
          <CompareToggle id={p.id} ids={compare} scope={user?.id} />
          {owned ? (
            <Link className="mk-primary" to={'/loja/products/create?editar=' + p.id}>
              Editar meu anúncio
            </Link>
          ) : stock > 0 ? (
            <>
              <div className="mk-count">
                <label htmlFor="mk-quantity">Quantidade</label>
                <div className="mk-stepper">
                  <button aria-label="Diminuir quantidade" disabled={qty<=1} onClick={()=>setQty(Math.max(1,Math.min(limit,Math.floor(qty)-1)))}>−</button>
                  <input id="mk-quantity" type="number" inputMode="numeric" min="1" max={limit} value={qty||''} onChange={e=>setQty(Number(e.target.value))}/>
                  <button aria-label="Aumentar quantidade" disabled={qty>=limit} onClick={()=>setQty(Math.max(1,Math.floor(qty)+1))}>+</button>
                </div>
                <small>{stock} {stock===1?'unidade disponível':'unidades disponíveis'}</small>
              </div>
              <div className="mk-subtotal" aria-live="polite">{validQty?<><span>Subtotal sem frete</span><strong>{formatCurrency(lineValue(p.preco,qty))}</strong></>:
                <span>Escolha uma quantidade inteira de 1 a {limit}.</span>}</div>
              {validQty && selected+qty>limit && <small role="status">Já há {selected} no carrinho. O estoque não permite adicionar mais {qty}.</small>}
              <button
                className="mk-primary"
                disabled={!validQty}
                onClick={buy}
              >
                Comprar agora
              </button>
              <button
                className="mk-secondary"
                disabled={!Number.isInteger(qty) || qty < 1 || qty + selected > Math.min(stock, 999999)}
                onClick={() =>
                  addToCart(
                    {
                      id: p.id,
                      nome: p.nome,
                      preco: p.preco,
                      quantidadeEstoque: stock,
                      imagemPrincipal: p.photos[0]?.startsWith('https://') ? p.photos[0] : '',
                      vendorName: p.loja,
                      tipoEquipamento: [],
                      referral: validProductId(ref) ? ref : undefined,
                    },
                    qty,
                  )
                }
              >
                <ShoppingCart size={17} /> Adicionar ao carrinho
              </button>
              {selected > 0 && <Link to="/carrinho">Ver carrinho ({selected} deste produto)</Link>}
            </>
          ) : (
            <p className="mk-finance-note">Produto esgotado</p>
          )}
        </section>
      </div>
      <div className="mk-columns">
        <section className="mk-panel">
          <h2>Características do produto</h2>
          <dl>
            {[
              ['Categoria', categoryLabel(p.categoria)],
              ['Tipo de produto', p.tipo_peca],
              ['Código da peça', p.codigo_peca],
              ['Marca', p.marca],
              ['Modelo', p.modelo],
              ['Máquinas compatíveis informadas pela loja', p.modelos_compativeis?.join(', ')],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          {!p.modelos_compativeis?.length && (
            <p>
              A loja ainda não informou os modelos de máquina compatíveis.{' '}
              <a className="ux-link" href="#perguntas">
                Ver perguntas ao vendedor
              </a>
            </p>
          )}
          {p.descricao && (
            <>
              <h2>Descrição</h2>
              <p className="mk-description">{p.descricao}</p>
            </>
          )}
        </section>
        {!owned && stock > 0 && Number.isInteger(qty) && qty >= 1 && qty <= Math.min(stock, 999999) && (
          <FreightEstimate items={[{ id: p.id, quantity: qty }]} />
        )}
      </div>
      <div id="perguntas">
        <Questions product={p.id} seller={owned} />
      </div>
      <CompareBar />
    </>
  );
}
export default function MarketProduct() {
  const { id } = useParams();
  return (
    <MarketLayout>
      <Link to="/marketplace" className="mk-back">
        <ChevronLeft size={16} /> Voltar ao Marketplace
      </Link>
      {validProductId(id ?? null) && id ? <Listing key={id} id={id} /> : <h1>Anúncio indisponível</h1>}
    </MarketLayout>
  );
}
