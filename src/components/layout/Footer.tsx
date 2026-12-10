import MobileNavigation from './MobileNavigation';
import { Link } from 'react-router-dom';
import { Brand } from './Brand';
import { useAuth } from '@/context/AuthContext';
import { accessMenu, areaForRole, areas, homeShortcuts, publicMenuFor } from './navigation';
export default function Footer() {
  const { userType } = useAuth();
  const area = areaForRole(userType);
  const accountLinks = area
    ? { label: 'Minha conta', items: [{ label: 'Meu painel', to: areas[area].home }, ...homeShortcuts[area]] }
    : accessMenu;
  return (
    <><footer className="in-foot ux-foot">
      <div className="in-frame">
        <div className="in-foot-top">
          <Brand />
          <nav aria-label="Rodapé">
            {[...publicMenuFor(area), accountLinks].map((g) => (
              <div key={g.label}>
                <h3>{g.label}</h3>
                {g.items.map((e) => (
                  <Link to={e.to} key={e.to}>
                    {e.label}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
        <div className="in-foot-bottom">
          <span>© {new Date().getFullYear()} Instalei</span>
          <Link to="/terms">Termos de uso</Link>
          <Link to="/privacy">Privacidade</Link>
          <a href="/fotografia/creditos.txt">Créditos das fotos</a>
        </div>
      </div>
    </footer><MobileNavigation/></>
  );
}
