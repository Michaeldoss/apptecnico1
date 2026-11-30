import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, House, LayoutGrid } from 'lucide-react';
import { areas, activePage, type Area } from './navigation';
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
  const selected = activePage(section.groups, pathname);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    setMobile(false);
  }, [pathname]);
  const demonstration =
    area === 'loja' &&
    ['/loja/orders', '/loja/financeiro', '/loja/financial', '/loja/avaliacoes'].includes(pathname);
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
              <entry.icon size={17} />
              {entry.label}
            </Link>
          ))}
        </section>
      ))}
    </nav>
  );
  return (
    <div className={'in-workspace ux-workspace in-' + area}>
      <Navbar area={area} />
      <div className="ux-work-frame">
        <aside className="ux-rail">
          <Link className="ux-rail-heading" to={section.home}>
            <LayoutGrid size={20} />
            {section.label}
          </Link>
          {navigation}
        </aside>
        <main className="ux-work-main" id="conteudo">
          <div className="ux-work-trail">
            <Link to="/" aria-label="Início">
              <House size={15} />
            </Link>
            <ChevronRight size={13} />
            <Link to={section.home}>{section.label}</Link>
            <ChevronRight size={13} />
            <span>{selected?.label ?? title}</span>
          </div>
          <button
            className="ux-work-menu"
            type="button"
            aria-expanded={mobile}
            aria-controls="portal-submenu"
            onClick={() => setMobile((v) => !v)}
          >
            <LayoutGrid size={17} aria-hidden="true" />
            {mobile ? 'Fechar menu do portal' : 'Abrir menu do portal'}
            <ChevronDown size={15} aria-hidden="true" />
          </button>
          {mobile && (
            <div id="portal-submenu" className="ux-mobile-rail">
              {navigation}
            </div>
          )}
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
                  {pathname === '/loja/orders'
                    ? 'Pedidos da loja'
                    : pathname === '/loja/avaliacoes'
                      ? 'Avaliações da loja'
                      : 'Movimentações da loja'}
                </h2>
                <p>
                  {pathname === '/loja/avaliacoes'
                    ? 'A coleta de avaliações de compras ainda não está integrada.'
                    : 'As cotações do catálogo são encaminhadas por e-mail. A plataforma ainda não registra pedidos e recebimentos de vendas online da loja.'}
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
