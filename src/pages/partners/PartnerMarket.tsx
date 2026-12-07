import { SocialCard } from '@/components/reputation/Reputation';
import FreightEstimate from '@/components/commerce/FreightEstimate';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Store } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { areaForRole } from '@/components/layout/navigation';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/format';
import type { PartnerOffer } from '@/types/storePartners';
import { LoadError, ShareLink, percent, unwrap, usePartnerLinks, validId } from './partnerUi';
import './partners.css';

export function ShopDirectory() {
  const { user } = useAuth();
  const [term, setTerm] = useState('');
  const q = useQuery({
    queryKey: ['partner-directory', user?.id],
    queryFn: async () => unwrap(await supabase.rpc('partner_directory')) ?? [],
  });
  if (q.isPending) return <p role="status">Buscando lojas…</p>;
  if (q.isError) return <LoadError retry={q.refetch} />;
  if (!q.data.length)
    return (
      <div className="cp-section">
        {!user && (
          <Link className="ux-link" to="/login" state={{ from: { pathname: '/lojas-parceiras' } }}>
            Entrar para ver ofertas por convite
          </Link>
        )}
        <h2>Nenhuma loja com ofertas no momento</h2>
        <p>
          As lojas aparecem aqui quando publicam produtos com comissão. Ofertas por convite ficam visíveis ao
          entrar com o e-mail convidado.
        </p>
      </div>
    );
  const shops = q.data.filter((s) =>
    [s.shop, s.city, s.state]
      .join(' ')
      .toLocaleLowerCase('pt-BR')
      .includes(term.trim().toLocaleLowerCase('pt-BR')),
  );
  return (
    <section className="cp-stack">
      <label className="ux-list-filter">
        Buscar loja
        <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Nome ou cidade" />
      </label>
      <div className="ux-help-grid">
        {shops.map((s) => (
          <article key={s.shop_id} className="cp-section">
            <Store aria-hidden="true" />
            <h2>{s.shop}</h2>
            <p>{[s.city, s.state].filter(Boolean).join(' · ')}</p>
            <p>
              {s.products} {s.products === 1 ? 'produto com comissão' : 'produtos com comissão'}
            </p>
            <Link className="ux-primary" to={'/lojas-parceiras/' + s.shop_id}>
              Ver produtos <ArrowUpRight size={16} />
            </Link>
          </article>
        ))}
      </div>
      {!shops.length && <p>Nenhuma loja encontrada para essa busca.</p>}
    </section>
  );
}
function OfferPhoto({ offer }: { offer: PartnerOffer }) {
  return offer.photo && /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(offer.photo) ? (
    <img className="partner-photo" src={offer.photo} alt={offer.product} loading="lazy" />
  ) : null;
}
function JoinProduct({ offer, existing }: { offer: PartnerOffer; existing?: string }) {
  const { user, userType } = useAuth(),
    location = useLocation(),
    cache = useQueryClient();
  const join = useMutation({
    mutationFn: async () =>
      unwrap(await supabase.rpc('partner_join', { p_shop: offer.shop_id, p_product: offer.product_id })),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['partner-links', user?.id] }),
  });
  if (!user)
    return (
      <Link className="ux-primary" to="/login" state={{ from: { pathname: location.pathname } }}>
        Entrar para me afiliar
      </Link>
    );
  if (user.id === offer.shop_id)
    return (
      <Link className="ux-link" to="/loja/afiliados">
        Gerenciar esta oferta
      </Link>
    );
  if (!['customer', 'company', 'technician'].includes(userType ?? '')) return null;
  const token = existing ?? join.data;
  return token ? (
    <ShareLink id={token} />
  ) : (
    <>
      <button className="ux-primary" disabled={join.isPending} onClick={() => join.mutate()}>
        {join.isPending ? 'Gerando link…' : 'Afiliar-me a este produto'}
      </button>
      {join.isError && (
        <p role="alert">Não foi possível concluir a afiliação. Atualize a vitrine e tente novamente.</p>
      )}
    </>
  );
}
function Storefront({ id }: { id: string }) {
  const { user, userType } = useAuth(),
    area = areaForRole(userType);
  const offers = useQuery({
    queryKey: ['partner-offers', id, user?.id],
    queryFn: async () => unwrap(await supabase.rpc('partner_offers_for', { p_shop: id })) ?? [],
  });
  const links = usePartnerLinks();
  if (offers.isPending) return <p role="status">Consultando ofertas…</p>;
  if (offers.isError) return <LoadError retry={offers.refetch} />;
  if (!offers.data.length)
    return (
      <p className="ux-empty">
        Esta loja está sem ofertas de afiliação ativas.{' '}
        <Link className="ux-link" to="/lojas-parceiras">
          Ver outras lojas
        </Link>{' '}
        {!user && (
          <Link className="ux-link" to="/login" state={{ from: { pathname: '/lojas-parceiras/' + id } }}>
            Entrar para ver meus convites
          </Link>
        )}
      </p>
    );
  return (
    <>
      <h2 className="partner-heading">Produtos para afiliação</h2>
      {user && area && area !== 'admin' && (
        <Link className="ux-link" to={'/' + area + '/afiliados?aba=links'}>
          Meus links de indicação
        </Link>
      )}
      <p className="partner-note">
        A cotação guarda o percentual vigente. A primeira indicação confirmada pelo comprador tem prioridade
        por 30 dias nesta loja e neste produto.
      </p>
      <div className="ux-help-grid">
        {offers.data.map((o) => (
          <article key={o.product_id} className="cp-section partner-product">
            <OfferPhoto offer={o} />
            <h3>{o.product}</h3>
            {o.invite_only && <small>Oferta por convite</small>}
            <p>{formatCurrency(o.price)}</p>
            <strong className="partner-rate">{percent(o.rate)} de comissão</strong>
            <JoinProduct
              offer={o}
              existing={
                links.data?.find((l) => l.product_id === o.product_id && l.shop_id === o.shop_id && l.active)
                  ?.link_id
              }
            />
          </article>
        ))}
      </div>
    </>
  );
}
function Referral({ id }: { id: string }) {
  const { user } = useAuth();
  const request = useRef(crypto.randomUUID()),
    [sent, setSent] = useState(false);
  const q = useQuery({
    queryKey: ['partner-referral', id],
    queryFn: async () => unwrap(await supabase.rpc('partner_referral', { p_link: id })),
  });
  const submit = useMutation({
    mutationFn: async (v: { name: string; email: string }) =>
      unwrap(
        await supabase.rpc('partner_quote', {
          p_link: id,
          p_request: request.current,
          p_name: v.name,
          p_email: v.email,
        }),
      ),
    onSuccess: () => setSent(true),
  });
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!submit.isPending)
      submit.mutate({ name: String(form.get('name')).trim(), email: String(form.get('email')).trim() });
  }
  if (q.isPending) return <p role="status">Consultando produto…</p>;
  if (q.isError) return <LoadError retry={q.refetch} />;
  if (!q.data)
    return (
      <p className="ux-empty">
        Esta indicação está indisponível.{' '}
        <Link className="ux-link" to="/lojas-parceiras">
          Ver lojas com ofertas
        </Link>
      </p>
    );
  const o = q.data;
  return (
    <article className="cp-section partner-ref">
      <div>
        <Link className="ux-link" to={'/lojas-parceiras/' + o.shop_id}>
          {o.shop}
        </Link>
        <h2>{o.product}</h2>
        <Link className="ux-link" to={'/marketplace/produto/' + o.product_id + '?ref=' + id}>Ver anúncio no Marketplace</Link>
        <OfferPhoto offer={o} />
        <p>{o.description}</p>
        <strong>{formatCurrency(o.price)}</strong>
        <FreightEstimate items={[{id:o.product_id,quantity:1}]}/>
      </div>
      {sent ? (
        <div role="status">
          <h3>Cotação enviada à loja</h3>
          <p>A loja pode responder pelo e-mail informado.</p>
          {!user && (
            <Link className="ux-link" to="/login" state={{ from: { pathname: '/indicacao/' + id } }}>
              Entrar para confirmar a indicação
            </Link>
          )}
        </div>
      ) : (
        <form className="ux-form" onSubmit={send}>
          <h3>Pedir cotação à loja</h3>
          <label>
            Seu nome
            <input name="name" autoComplete="name" required minLength={2} maxLength={120} />
          </label>
          <label>
            E-mail para resposta
            <input
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={user?.email ?? ''}
              readOnly={!!user?.email}
              key={user?.id ?? 'guest'}
              required
              maxLength={254}
            />
          </label>
          {user ? (
            <p>
              A primeira cotação com e-mail confirmado reserva a indicação por 30 dias para este produto e
              loja.
            </p>
          ) : (
            <p>
              Você pode cotar como visitante ou{' '}
              <Link className="ux-link" to="/login" state={{ from: { pathname: '/indicacao/' + id } }}>
                entrar para proteger a primeira indicação por 30 dias
              </Link>
              .
            </p>
          )}
          <p>Seu nome e e-mail serão enviados a {o.shop} para atender esta cotação.</p>
          <button className="ux-primary" disabled={submit.isPending}>
            {submit.isPending ? 'Enviando…' : 'Solicitar cotação'}
          </button>
          {submit.isError && (
            <p role="alert">
              {[
                'Confira seu nome e e-mail.',
                'Esta indicação está pausada.',
                'Aguarde alguns minutos antes de enviar outra cotação.',
              ].includes(submit.error?.message)
                ? submit.error.message
                : 'Não foi possível enviar a cotação. Tente novamente.'}
            </p>
          )}
        </form>
      )}
    </article>
  );
}
export default function PartnerMarket({ mode }: { mode: 'directory' | 'shop' | 'referral' }) {
  const { shopId, linkId } = useParams();
  const id = (mode === 'shop' ? shopId : linkId) ?? '';
  return (
    <PublicLayout section="catalogo">
      <PhotoHeading
        title={
          mode === 'directory'
            ? 'Lojas com afiliados'
            : mode === 'shop'
              ? 'Vitrine da loja'
              : 'Produto indicado'
        }
        photo="componentes"
        photoSrc="/marca/pecas.webp"
      >
        {mode !== 'directory' && (
          <Link className="in-text-link" to="/lojas-parceiras">
            Ver todas as lojas
          </Link>
        )}
      </PhotoHeading>
      <section className="ux-section in-frame">
        {mode === 'directory' ? (
          <ShopDirectory />
        ) : !validId(id) ? (
          <p className="ux-empty">Endereço inválido.</p>
        ) : mode === 'shop' ? (
          <><SocialCard key={id} role="loja" id={id} compact/><Storefront key={id} id={id}/></>
        ) : (
          <Referral key={id} id={id} />
        )}
      </section>
    </PublicLayout>
  );
}
