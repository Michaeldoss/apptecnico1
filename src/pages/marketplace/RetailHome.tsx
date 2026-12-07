import { ShoppingTools } from './Discovery';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Package, Search, Store } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useCart } from '@/hooks/useCart';
import { useAuth } from '@/context/AuthContext';
import { useMarketPreference } from '@/lib/market-preferences';
import { publicPhoto } from '@/lib/marketplace';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';

const campaigns = [
  {
    image: 'carnaval',
    title: 'Carnaval em cores',
    text: 'Tintas para impressão digital',
    action: 'Explorar tintas',
    to: '/marketplace?categoria=tintas',
    alt: 'Campanha de Carnaval com uma profissional segurando um frasco de tinta.',
  },
  {
    image: 'plotter',
    title: 'Máquinas de impressão',
    text: 'Conheça os equipamentos anunciados pelas lojas.',
    action: 'Ver máquinas',
    to: '/marketplace?categoria=equipamento-usado',
    alt: 'Impressora de grande formato produzindo uma estampa colorida.',
  },
];
type Tile = {
  title: string;
  name: string;
  action: string;
  to: string;
  art: number;
  photo?: string | null;
  price?: number;
  promotion?: boolean;
};
const defaults: Tile[] = [
  {
    title: 'Tintas para impressão',
    name: 'DTF, sublimação e UV',
    action: 'Explorar tintas',
    to: '/marketplace?categoria=tintas',
    art: 3,
  },
  {
    title: 'Dampers',
    name: 'Reposição para o sistema de tinta',
    action: 'Ver dampers',
    to: '/marketplace?categoria=damper',
    art: 1,
  },
  {
    title: 'Cabeças de impressão',
    name: 'Peças para a sua impressora',
    action: 'Ver cabeças',
    to: '/marketplace?categoria=cabeca-impressao',
    art: 0,
  },
  {
    title: 'Manutenção',
    name: 'Cappings e estações de limpeza',
    action: 'Ver cappings',
    to: '/marketplace?categoria=capping',
    art: 2,
  },
  {
    title: 'Máquinas usadas',
    name: 'Equipamentos de impressão',
    action: 'Ver máquinas',
    to: '/marketplace?categoria=equipamento-usado',
    art: 4,
  },
  {
    title: 'Venda no Instalei',
    name: 'Anuncie para quem trabalha com impressão.',
    action: 'Conhecer a central',
    to: '/marketplace/vender',
    art: 5,
    promotion: true,
  },
];
export default function RetailHome() {
  const [index, setIndex] = useState(0);
  const c = campaigns[index];
  const { user } = useAuth();
  const { cart } = useCart();
  const seen = useMarketPreference(user?.id, 'seen');
  const fav = useMarketPreference(user?.id, 'favorites');
  const [lastSearch] = useMarketPreference(user?.id, 'searches');
  const ids = [...new Set([seen[0], fav[0], cart.items[0]?.product.id].filter(Boolean))].sort();
  const personalized = useQuery({
    queryKey: ['market-home-cards', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('marketplace_offers')
        .select('id,nome,capa,preco')
        .in('id', ids);
      if (error) throw error;
      return data;
    },
  });
  const tiles = defaults.map((t) => ({ ...t }));
  function productTile(slot: number, id: string | undefined, title: string, action: string, path?: string) {
    const p = personalized.data?.find((o) => o.id === id);
    if (p)
      tiles[slot] = {
        title,
        name: p.nome,
        action,
        to: path || '/marketplace/produto/' + p.id,
        art: -1,
        photo: p.capa,
        price: p.preco,
      };
  }
  productTile(0, seen[0], 'Visto recentemente', 'Voltar ao anúncio');
  productTile(1, cart.items[0]?.product.id, 'Seu carrinho', 'Ir para o carrinho', '/carrinho');
  if (lastSearch)
    tiles[2] = {
      title: 'Sua última busca',
      name: lastSearch,
      action: 'Refazer busca',
      to: '/marketplace?' + new URLSearchParams({ q: lastSearch }),
      art: -2,
    };
  productTile(4, fav[0], 'Seus favoritos', 'Ver favoritos', '/marketplace?lista=favoritos');
  return (
    <>
      <div className="ret-stage">
        <section
          aria-label="Campanhas do Marketplace"
          aria-roledescription="carrossel"
          className={'ret-hero ret-hero-' + c.image}
        >
          <picture key={c.image}>
            <source media="(max-width:600px)" srcSet={'/market/' + c.image + '-mobile.webp'} />
            <img fetchPriority="high" src={'/market/' + c.image + '.webp'} alt={c.alt} />
          </picture>
          <div className="ret-hero-inner">
            <div className="ret-campaign-copy" aria-live="polite">
              <p>{c.text}</p>
              <h1>{c.title}</h1>
              <Link to={c.to}>
                {c.action} <ArrowRight size={17} />
              </Link>
            </div>
          </div>
          <button
            className="ret-prev"
            aria-label="Banner anterior"
            onClick={() => setIndex((index - 1 + campaigns.length) % campaigns.length)}
          >
            <ChevronLeft />
          </button>
          <button
            className="ret-next"
            aria-label="Próximo banner"
            onClick={() => setIndex((index + 1) % campaigns.length)}
          >
            <ChevronRight />
          </button>
          <div className="ret-dots">
            {campaigns.map((item, i) => (
              <button
                key={item.image}
                aria-label={'Mostrar banner ' + item.title}
                aria-pressed={index === i}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        </section>
      </div>
      <nav className="ret-tiles" aria-label="Atalhos de compra">
        {tiles.map((t) => (
          <Link className={t.promotion ? 'ret-tile ret-tile-promo' : 'ret-tile'} key={t.title} to={t.to}>
            <h2>{t.title}</h2>
            {t.promotion ? (
              <div className="ret-promo-visual">
                <Store size={32} />
              </div>
            ) : publicPhoto(t.photo) ? (
              <img className="ret-product-photo" src={t.photo} alt="" />
            ) : t.art >= 0 ? (
              <span aria-hidden="true" className={'ret-packshot pack-' + t.art} />
            ) : (
              <span className="ret-tile-symbol" aria-hidden="true">
                {t.art === -2 ? <Search size={30} /> : <Package size={30} />}
              </span>
            )}
            <p>{t.name}</p>
            {t.price !== undefined && <strong>{formatCurrency(t.price)}</strong>}
            <span className="ret-tile-action">{t.action}</span>
          </Link>
        ))}
      </nav>
      <ShoppingTools />
      <section className="ret-tech">
        <h2>Compre por tecnologia</h2>
        <div>
          {[
            { name: 'Impressão DTF', category: 'pecas-dtf', photo: 'impressao-textil-720' },
            { name: 'Impressão UV', category: 'pecas-uv', photo: 'impressora' },
            { name: 'Eco-solvente', category: 'eco-solvente', photo: 'grafica' },
            { name: 'Sublimação', category: 'sublimacao', photo: 'prensa' },
            { name: 'CNC', category: 'cnc', photo: 'laser-720' },
          ].map((t) => (
            <Link key={t.category} to={'/marketplace?categoria=' + t.category}>
              <img src={'/fotografia/' + t.photo + '.webp'} loading="lazy" alt="" />
              <span>{t.name}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
