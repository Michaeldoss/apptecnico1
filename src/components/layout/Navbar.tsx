import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, ChevronRight, LayoutGrid, LogOut, Menu, Search, Settings } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useServiceAccess } from '@/components/assistance/team';
import { AlertBell } from '@/components/service-orders/AlertBell';
import { Brand } from './Brand';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  accessMenu,
  activePage,
  areaForRole,
  areas,
  extraPages,
  homeShortcuts,
  navigationTone,
  publicMenuFor,
  type Area,
  type MenuGroup,
} from './navigation';

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
export default function Navbar({ area }: { area?: Area }) {
  const { isAuthenticated, userType, logout } = useAuth();
  const serviceAccess=useServiceAccess();
  const account = areaForRole(userType);
  const { pathname, search: locationSearch, hash } = useLocation();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState('');
  const returnFocus = useRef<HTMLButtonElement>(null);
  const customerProfile = /^\/perfil\/cliente\/[^/]+\/?$/.test(pathname);
  const technicianProfile = /^\/perfil\/tecnico\/[^/]+\/?$/.test(pathname);
  const publicMenu = publicMenuFor(account);
  const groups = publicMenu;
  const searchGroups: MenuGroup[] = [
    ...(account ? [{ label: 'Minha conta', items: [{ label: 'Meu painel', to: areas[account].home, icon: LayoutGrid }] }] : []),
    { label: 'Atalhos', items: homeShortcuts[account ?? 'cliente'] },
    ...(account ? areas[account].groups : []),
    ...publicMenu,
    ...(account ? [] : [accessMenu]),
    { label: 'Outras páginas', items: extraPages },
  ];
  const entries = searchGroups.flatMap((g) => g.items.map((entry) => ({ ...entry, group: g.label })));
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matches = entries.filter((e) =>
    words.every((word) => fold(e.label + ' ' + e.group + ' ' + e.to).includes(word)),
  );
  const found = matches.filter((entry, i) => matches.findIndex((e) => e.to === entry.to) === i);
  const close = () => {
    setMenu(false);
    setSearch(false);
  };
  useEffect(() => {
    setMenu(false);
    setSearch(false);
    setQuery('');
  }, [pathname]);
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setMenu(false);
        setSearch((value) => !value);
      }
    };
    window.addEventListener('keydown', open);
    return () => window.removeEventListener('keydown', open);
  }, []);
  const current = activePage(
    [...publicMenu, accessMenu, { label: 'Páginas', items: extraPages }],
    pathname,
  );
  return (
    <>
      <header className="in-nav ux-nav">
        <a
          className="ux-skip"
          href="#conteudo"
          onClick={(e) => {
            const main =
              document.querySelector<HTMLElement>('main') ?? document.querySelector<HTMLElement>('h1');
            if (main) {
              e.preventDefault();
              main.tabIndex = -1;
              main.focus();
              main.scrollIntoView();
            }
          }}
        >
          Ir para o conteúdo
        </a>
        <div className="in-frame in-nav-row">
          <Brand />
          <nav className="ux-desktop-nav" aria-label="Navegação principal">
            {publicMenu.map((group) => group.label === 'Comunidade' ? (
              <Link className="ux-menu-trigger" key={group.label} to="/comunidade" aria-current={pathname === '/comunidade' ? 'page' : undefined}>Comunidade</Link>
            ) : group.label === 'Marketplace' ? (
              <Link key={group.label} className="ux-menu-trigger" to="/marketplace"
                data-active={pathname.startsWith('/marketplace') || pathname === '/carrinho' || pathname === '/checkout'}
                aria-current={pathname === '/marketplace' ? 'page' : undefined}>Marketplace</Link>
            ) : (
              <DropdownMenu key={group.label}>
                <DropdownMenuTrigger
                  className="ux-menu-trigger"
                  data-active={group.items.includes(current!)}
                >
                  {group.label}
                  <ChevronDown size={14} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="ux-dropdown">
                  {group.items.map(({ to, label, icon: Icon }) => (
                    <DropdownMenuItem asChild key={to}>
                      <Link to={to} aria-current={current?.to === to ? 'page' : undefined}>
                        <Icon size={17} />
                        {label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ))}
          </nav>
          <div className="ux-nav-actions">
            {(account === 'cliente' || account === 'tecnico') && <AlertBell area={account} />}
            {account==='loja' && serviceAccess.data===true && <AlertBell area="tecnico"/>}
            <button
              ref={returnFocus}
              type="button"
              aria-label="Buscar página"
              title="Buscar página (Ctrl+K)"
              onClick={() => {
                setQuery('');
                setSearch(true);
              }}
              className="ux-search-trigger"
            >
              <Search size={19} />
              <span>Buscar página</span>
            </button>
            {isAuthenticated && account ? (
              <div className="ux-account-controls">
                <Link className="ux-account ux-panel-link" to={areas[account].home} aria-label="Meu painel">
                  <LayoutGrid className="portal-small-panel" size={18} aria-hidden="true" /><span>Meu painel</span>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger className="ux-account-options" aria-label="Opções da conta">
                    <ChevronDown size={16} aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="ux-dropdown" align="end">
                    <DropdownMenuItem asChild>
                      <Link to={areas[account].profile}>
                        {account === 'admin' ? 'Configurações' : 'Meu perfil'}
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void logout()}>
                      <LogOut size={16} /> Sair
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <>
                <Link className="brand-tech-link" to="/tecnico/register">Sou técnico <ArrowUpRight size={15} /></Link>
                <Link className="ux-login-link" to="/login"
                  state={pathname === '/comunidade' ? {from:{pathname,search:locationSearch,hash}} : undefined}>
                  Entrar
                </Link>
                <Link className="ux-account ux-register-link" to="/register">
                  Criar conta
                </Link>
              </>
            )}
            <Sheet open={menu} onOpenChange={setMenu}>
              <SheetTrigger asChild>
                <button className="ux-menu-mobile" aria-label="Abrir menu">
                  <Menu size={21} />
                </button>
              </SheetTrigger>
              <SheetContent className="ux-drawer" data-portal={area && area !== 'admin' ? area : undefined}>
                <SheetTitle>{'Menu do Instalei'}</SheetTitle>
                <SheetDescription className="sr-only">Escolha uma página</SheetDescription>
                <nav aria-label="Navegação móvel">
                  {account && (
                    <section>
                      <h3>Conta conectada</h3>
                      <Link to={areas[account].home} onClick={close}><LayoutGrid size={17} /> Meu painel</Link>
                      <Link to={areas[account].profile} onClick={close}>
                        <Settings size={17} /> {account === 'admin' ? 'Configurações' : 'Meu perfil'}
                      </Link>
                      <button className="ux-drawer-signout" type="button" onClick={() => { close(); void logout(); }}>
                        <LogOut size={17} /> Sair da conta
                      </button>
                    </section>
                  )}
                  {[...groups, ...(!account ? [accessMenu] : [])].map((group, i) => (
                    <section key={group.label + i}>
                      {group.label !== 'Marketplace' && <h3>{group.label}</h3>}
                      {group.items.map(({ to, label, icon: Icon }) => (
                        <Link
                          key={to}
                          aria-current={activePage([group], pathname)?.to === to ? 'page' : undefined}
                          to={to}
                          onClick={close}
                        >
                          <Icon className="portal-nav-icon" data-ink={navigationTone(Icon)} size={17} aria-hidden="true" />
                          {label}
                        </Link>
                      ))}
                    </section>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent
          className="ux-search-dialog"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            returnFocus.current?.focus();
          }}
        >
          <DialogTitle>Buscar uma página</DialogTitle>
          <DialogDescription className="sr-only">
            Pesquise por atividade, como agenda, equipamento ou suporte.
          </DialogDescription>
          <div className="ux-find-box">
            <Search size={19} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ex.: chamado, agenda ou peças"
              aria-label="Nome da página"
            />
          </div>
          <div className="ux-results" aria-label="Páginas encontradas">
            {found.map(({ to, label, group, icon: Icon }) => (
              <Link key={to} to={to} onClick={close}>
                <Icon size={18} />
                <span>
                  {label}
                  <small>{group}</small>
                </span>
                <ChevronRight size={15} />
              </Link>
            ))}
            {found.length === 0 && <p>Nenhuma página encontrada. Tente uma palavra como “suporte”.</p>}
          </div>
        </DialogContent>
      </Dialog>
      {!area && pathname !== '/' && (
        <nav className="ux-crumbs" aria-label="Caminho da página">
          <div className="in-frame">
            <Link to="/">Início</Link>
            <ChevronRight size={13} />
            {technicianProfile && <><Link to="/encontrar-tecnico">Encontrar técnico</Link><ChevronRight size={13}/></>}
            <span aria-current="page">
              {technicianProfile ? 'Perfil do técnico' : customerProfile ? 'Perfil do cliente' : pathname.startsWith('/produto/') || pathname.startsWith('/marketplace/produto/')
                ? 'Anúncio de loja'
                : pathname.startsWith('/store/product/')
                  ? 'Detalhes do produto'
                  : pathname.startsWith('/store/category/')
                    ? 'Categoria do catálogo'
                    : pathname.startsWith('/indicacao/') ? 'Indicação de produto'
                  : pathname === '/reset-password' ? 'Redefinir senha'
                  : pathname === '/auth/callback' ? 'Acesso à conta'
                  : (current?.label ?? 'Página não encontrada')}
            </span>
          </div>
        </nav>
      )}
    </>
  );
}
