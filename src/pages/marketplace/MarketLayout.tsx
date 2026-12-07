import FormAutofill from '@/components/address/FormAutofill';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronDown,
  Heart,
  MapPin,
  Package,
  Search,
  ShoppingCart,
  Store,
  UserRound,
} from 'lucide-react';
import { Brand } from '@/components/layout/Brand';
import Footer from '@/components/layout/Footer';
import { areaForRole, areas } from '@/components/layout/navigation';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/hooks/useCart';
import { categoryGroups, publicPhoto } from '@/lib/marketplace';
import { savePreference, useMarketPreference } from '@/lib/market-preferences';
import './marketplace.css';
import './market-retail.css';
import './market-discovery.css';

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
function DeliveryLocation({ scope }: { scope?: string }) {
  const [saved] = useMarketPreference(scope, 'cep');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  function apply(e: FormEvent) {
    e.preventDefault();
    const cep = draft.replace(/\D/g, '');
    if (!/^\d{8}$/.test(cep)) {
      setError('Informe oito dígitos.');
      return;
    }
    if (!savePreference(scope, 'cep', cep)) {
      setError('Não foi possível salvar o CEP neste navegador.');
      return;
    }
    setOpen(false);
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setDraft(saved || '');
        setError('');
      }}
    >
      <PopoverTrigger className="ret-location">
        <MapPin size={20} />
        <span>
          Entregar em<strong>{saved ? saved.slice(0, 5) + '-' + saved.slice(5) : 'Informar CEP'}</strong>
        </span>
      </PopoverTrigger>
      <PopoverContent className="ret-pop ret-cep" align="start">
        <h2>Local de entrega</h2>
        <form onSubmit={apply}>
          <label>
            CEP para calcular o frete
            <input
              inputMode="numeric"
              name="cep" autoComplete="postal-code"
              placeholder="00000-000"
              maxLength={9}
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <FormAutofill cep="cep" address={false}/>
          <button className="mk-primary">Usar CEP</button>
        </form>
        {error && <p role="alert">{error}</p>}
        {saved && (
          <button
            className="ux-link"
            onClick={() => {
              savePreference(scope, 'cep', '');
              setOpen(false);
            }}
          >
            Remover CEP deste navegador
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
export default function MarketLayout({ children }: { children: ReactNode }) {
  const [params] = useSearchParams();
  const term = params.get('q') || '';
  const [draft, setDraft] = useState(term);
  const [categories, setCategories] = useState(false);
  const { user, userType, logout } = useAuth();
  const area = areaForRole(userType);
  const { cart } = useCart();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  useEffect(() => setDraft(term), [term]);
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = draft.trim();
    if (q) savePreference(user?.id, 'searches', q);
    const next = pathname === '/marketplace' ? new URLSearchParams(params) : new URLSearchParams();
    next.delete('pagina');
    if (q) next.set('q', q); else next.delete('q');
    navigate('/marketplace' + (next.size ? '?' + next : ''));
  }
  return (
    <div className="ret-page">
      <header className="ret-header">
        <a className="ux-skip" href="#conteudo">
          Ir para o conteúdo
        </a>
        <div className="ret-head-frame">
          <Brand marketplace />
          <form className="ret-search" onSubmit={submit} role="search" aria-label="Pesquisar no Marketplace">
            <input
              value={draft}
              maxLength={100}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Buscar produtos e marcas"
              placeholder={pathname === '/marketplace' && params.get('categoria') ? 'Buscar nesta categoria por tipo, código ou máquina…' : 'Buscar produto, código da peça ou máquina…'}
            />
            <button aria-label="Pesquisar anúncios">
              <Search size={21} />
            </button>
          </form>
          <Link to="/marketplace/vender" className="ret-promo">
            <Store size={18} />
            <strong>Central do vendedor</strong>
            <ArrowUpRight size={16} />
          </Link>
          <DeliveryLocation scope={user?.id} />
          <nav className="ret-nav" aria-label="Departamentos do Marketplace">
            <Popover open={categories} onOpenChange={setCategories}>
              <PopoverTrigger>
                Categorias <ChevronDown size={12} />
              </PopoverTrigger>
              <PopoverContent className="ret-pop ret-categories" align="start">
                <h2>Categorias</h2>
                <div>
                  {categoryGroups.map(group => <section key={group.label}><h3>{group.label}</h3><div>
                    {group.categories.map((c) => (
                    <Link
                      key={c.value}
                      to={'/marketplace?categoria=' + c.value}
                      onClick={() => setCategories(false)}
                    >
                      {c.label}
                    </Link>
                  ))}</div></section>)}
                </div>
              </PopoverContent>
            </Popover>
            <Link to="/marketplace?ofertas=1">Ofertas</Link>
            <Link to="/marketplace?estoque=1">Em estoque</Link>
            <Link to="/marketplace?categoria=equipamento-usado">Máquinas</Link>
            <Link to="/lojas-parceiras">Afiliados</Link>
            <SellLink>Vender</SellLink>
            <Link to="/">Instalei</Link>
          </nav>
          <nav className="ret-account" aria-label="Minha conta e compras">
            {user && area ? (
              <Popover>
                <PopoverTrigger>
                  <UserRound size={17} />
                  <span>Minha conta</span>
                  <ChevronDown size={12} />
                </PopoverTrigger>
                <PopoverContent className="ret-pop ret-account-pop">
                  <Link to={areas[area].home}>Meu painel</Link>
                  <Link to={areas[area].profile}>Meu perfil</Link>
                  <button onClick={() => void logout()}>Sair</button>
                </PopoverContent>
              </Popover>
            ) : (
              <Link to="/login" state={{ from: { pathname, search } }}>
                <UserRound size={17} />
                <span>Entrar</span>
              </Link>
            )}
            <Link to="/minhas-compras">Compras</Link>
            <Link aria-label="Favoritos" to="/marketplace?lista=favoritos">
              <Heart size={17} />
              <span>Favoritos</span>
            </Link>
            <Link aria-label={'Carrinho, ' + cart.itemCount + ' itens'} to="/carrinho">
              <ShoppingCart size={20} />
              {cart.itemCount > 0 && <b>{cart.itemCount}</b>}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mk ret-main" id="conteudo" tabIndex={-1}>
        <div className="mk-frame mk-body">{children}</div>
      </main>
      <Footer />
    </div>
  );
}
