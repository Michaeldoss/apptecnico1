import { Link } from 'react-router-dom';
import { Brand } from './Brand';
import { publicMenu, accessMenu } from './navigation';
export default function Footer() {
  return (
    <footer className="in-foot ux-foot">
      <div className="in-frame">
        <div className="in-foot-top">
          <Brand />
          <nav aria-label="Rodapé">
            {[...publicMenu, accessMenu].map((g) => (
              <div key={g.label}>
                <h3>{g.label}</h3>
                {g.items
                  .filter((e) => !['/login', '/register'].includes(e.to))
                  .map((e) => (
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
    </footer>
  );
}
