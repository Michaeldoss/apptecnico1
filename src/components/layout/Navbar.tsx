import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, ChevronRight, LogOut, Menu, Search } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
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
  publicMenu,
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
  const account = areaForRole(userType);
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState('');
  const returnFocus = useRef<HTMLButtonElement>(null);
  const groups = area ? [...areas[area].groups, ...publicMenu] : publicMenu;
  const searchGroups: MenuGroup[] = [
    ...(account ? areas[account].groups : []),
    ...publicMenu,
    ...(account ? [] : [accessMenu]),
    { label: 'Outras páginas', items: extraPages },
  ];
  const entries = searchGroups
    .flatMap((g) => g.items.map((entry) => ({ ...entry, group: g.label })))
    .filter((entry, i, all) => all.findIndex((e) => e.to === entry.to) === i);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const found = entries.filter((e) =>
    words.every((word) => fold(e.label + ' ' + e.group + ' ' + e.to).includes(word)),
  );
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
            {publicMenu.map((group) => (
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
                      <Link to={to}>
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
              <DropdownMenu>
                <DropdownMenuTrigger className="ux-account">
                  Minha conta <ChevronDown size={14} />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="ux-dropdown" align="end">
                  <DropdownMenuItem asChild>
                    <Link to={areas[account].home}>Meu painel</Link>
                  </DropdownMenuItem>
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
            ) : (
              <>
                <Link className="brand-tech-link" to="/tecnico/register">Sou técnico <ArrowUpRight size={15} /></Link>
                <Link className="ux-login-link" to="/login">
                  Entrar
                </Link>
                <Link className="ux-account" to="/register">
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
              <SheetContent className="ux-drawer">
                <SheetTitle>{area ? areas[area].label : 'Menu do Instalei'}</SheetTitle>
                <SheetDescription className="sr-only">Escolha uma página</SheetDescription>
                <nav aria-label="Navegação móvel">
                  {[...groups, ...(!account ? [accessMenu] : [])].map((group, i) => (
                    <section key={group.label + i}>
                      <h3>{group.label}</h3>
                      {group.items.map(({ to, label, icon: Icon }) => (
                        <Link
                          key={to}
                          aria-current={to === pathname ? 'page' : undefined}
                          to={to}
                          onClick={close}
                        >
                          <Icon size={17} />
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
              placeholder="Ex.: agenda, equipamentos, suporte"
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
            <span aria-current="page">
              {pathname.startsWith('/produto/') || pathname.startsWith('/marketplace/produto/')
                ? 'Anúncio de loja'
                : pathname.startsWith('/store/product/')
                  ? 'Detalhes do produto'
                  : pathname.startsWith('/store/category/')
                    ? 'Categoria do catálogo'
                    : (current?.label ?? 'Página não encontrada')}
            </span>
          </div>
        </nav>
      )}
    </>
  );
}
