import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, House, LayoutGrid, Store, Wrench, UserRound, ShieldCheck } from 'lucide-react';
import { areas, activePage, navigationTone, type Area } from './navigation';
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from '@/components/ui/sheet';
import Navbar from './Navbar';
import Footer from './Footer';

export type WorkspaceProps = { title: string; subtitle?: string; action?: ReactNode; children: ReactNode };
export default function Workspace({
  area,
  title,
  subtitle,
  action,
  children,
}: WorkspaceProps & { area: Area }) {
  const { pathname } = useLocation();
  const section = areas[area];
  const PortalIcon = { loja: Store, tecnico: Wrench, cliente: UserRound, admin: ShieldCheck }[area];
  const selected = activePage(section.groups, pathname);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    setMobile(false);
  }, [pathname]);
  const demonstration =
    area === 'loja' &&
    ['/loja/financeiro', '/loja/financial', '/loja/avaliacoes'].includes(pathname);
  const navigation = (
    <nav aria-label={'Páginas de ' + section.label}>
      {section.groups.map((group) => (
        <section key={group.label}>
          <h3>{group.label}</h3>
          {group.items.map((entry) => (
            <Link
              key={entry.to}
              aria-current={entry === selected ? 'page' : undefined}
              to={entry.to}
              onClick={() => setMobile(false)}
            >
              <entry.icon className="portal-nav-icon" data-ink={navigationTone(entry.icon)} size={17} aria-hidden="true"/>
              {entry.label}
            </Link>
          ))}
        </section>
      ))}
    </nav>
  );
  return (
    <div className={'in-workspace ux-workspace in-' + area} data-page={pathname} data-portal={area === 'admin' ? undefined : area}>
      <Navbar area={area} />
      <div className="ux-work-frame">
        <aside className="ux-rail">
          <Link className="ux-rail-heading" to={section.home}>
            <span className="portal-emblem"><PortalIcon size={20} aria-hidden="true" /></span>
            {section.label}
          </Link>
          {navigation}
        </aside>
        <main className="ux-work-main" id="conteudo">
          <nav className="ux-work-trail" aria-label="Caminho da página">
            <Link to="/" aria-label="Início">
              <House size={15} />
            </Link>
            <ChevronRight size={13} />
            <Link to={section.home}>{section.label}</Link>
            <ChevronRight size={13} />
            <span aria-current="page">{title === section.label ? 'Visão geral' : title}</span>
          </nav>
          <Sheet open={mobile} onOpenChange={setMobile}>
            <SheetTrigger asChild>
              <button type="button" className="ux-work-menu"><LayoutGrid size={17} aria-hidden="true"/> {section.label} <ChevronDown size={15} aria-hidden="true"/></button>
            </SheetTrigger>
            <SheetContent side="left" className="portal-drawer" data-portal={area === 'admin' ? undefined : area}>
              <SheetTitle>{section.label}</SheetTitle>
              <SheetDescription className="sr-only">Escolha uma página do seu painel.</SheetDescription>
              {navigation}
            </SheetContent>
          </Sheet>
          <header className="ux-work-heading">
            <div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {action && <div className="ux-work-action">{action}</div>}
          </header>
          <div className="ux-work-content">
            {demonstration ? (
              <section className="ux-order-sheet">
                <h2>
                  {pathname === '/loja/avaliacoes'
                      ? 'Avaliações da loja'
                      : 'Movimentações da loja'}
                </h2>
                <p>
                  {pathname === '/loja/avaliacoes'
                    ? 'A coleta de avaliações de compras ainda não está integrada.'
                    : 'O checkout com pagamento protegido está em preparação. As cotações da loja continuam disponíveis.'}
                </p>
                <Link className="ux-link" to="/loja/products">
                  Abrir meus produtos
                </Link>
                <details>
                  <summary>Ver exemplo com dados de demonstração</summary>
                  <div className="ux-demo">{children}</div>
                </details>
              </section>
            ) : (
              children
            )}
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
