import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Package, Search, ShoppingCart, Store } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import { useCart } from '@/hooks/useCart';
import { publicPhoto } from '@/lib/marketplace';
import './marketplace.css';

export function OfferPhoto({ src, name }: { src?: string | null; name: string }) {
  const [broken, setBroken] = useState('');
  return publicPhoto(src) && broken !== src ? (
    <img src={src} alt={name} loading="lazy" onError={() => setBroken(src)} />
  ) : (
    <span className="mk-no-photo">
      <Package size={38} aria-hidden="true" />
      <small>Sem foto do produto</small>
    </span>
  );
}
export function SellLink({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Link className={className} to="/marketplace/vender">
      {children}
    </Link>
  );
}
export default function MarketLayout({ children }: { children: ReactNode }) {
  const [params] = useSearchParams();
  const term = params.get('q') || '';
  const [draft, setDraft] = useState(term);
  const { cart } = useCart();
  const navigate = useNavigate();
  useEffect(() => setDraft(term), [term]);
  function search(e: FormEvent) {
    e.preventDefault();
    const q = draft.trim();
    navigate(q ? '/marketplace?' + new URLSearchParams({ q }) : '/marketplace');
  }
  return (
    <PublicLayout className="mk">
      <div className="mk-toolbar">
        <div className="mk-frame">
          <Link to="/marketplace" className="mk-word">
            <Store aria-hidden="true" size={22} /> Marketplace
          </Link>
          <form onSubmit={search} role="search" aria-label="Pesquisar no Marketplace">
            <input
              aria-label="Buscar peças, marcas ou modelos"
              maxLength={100}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Buscar peças, marcas ou modelos"
            />
            <button aria-label="Pesquisar anúncios">
              <Search size={20} />
            </button>
          </form>
          <nav aria-label="Compras e vendas">
            <SellLink>Vender</SellLink>
            <Link to="/minhas-compras">Minhas compras</Link>
            <Link to="/carrinho" aria-label={'Carrinho, ' + cart.itemCount + ' itens'}>
              <ShoppingCart size={20} />
              <span>{cart.itemCount}</span>
            </Link>
          </nav>
        </div>
      </div>
      <div className="mk-frame mk-body">{children}</div>
    </PublicLayout>
  );
}
