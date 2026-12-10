import { House, LayoutDashboard, LogIn, Store, UsersRound, Wrench } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { areaForRole, areas } from './navigation';
import { useCommunityPreference } from './CommunityPreference';
import './mobile-navigation.css';

export default function MobileNavigation() {
  const { userType } = useAuth();
  const { pathname, search, hash } = useLocation();
  const area = areaForRole(userType);
  const preference = useCommunityPreference();
  const panel = area && pathname.startsWith('/' + area + '/');
  const market = pathname.startsWith('/marketplace') || pathname.startsWith('/perfil/loja/');
  const technicians = pathname === '/encontrar-tecnico' || pathname.startsWith('/perfil/tecnico/');
  if (!(pathname === '/' || technicians || market || pathname === '/comunidade' ||
    pathname === '/oportunidades' || panel) || area === 'admin') return null;

  const links = [
    { to: '/', label: 'Início', icon: House, active: pathname === '/' },
    { to: '/encontrar-tecnico', label: 'Técnicos', icon: Wrench, active: technicians },
    { to: '/marketplace', label: 'Loja', icon: Store, active: market },
    ...(!panel || preference.data === true ? [
      { to: '/comunidade', label: 'Comunidade', icon: UsersRound, active: pathname === '/comunidade' },
    ] : []),
    area ? { to: areas[area].home, label: 'Painel', icon: LayoutDashboard, active: panel } :
      { to: '/login', label: 'Entrar', icon: LogIn, active: false },
  ];
  return <nav className="mobile-dock" aria-label="Atalhos do Instalei">
    {links.map(({ to, label, icon: Icon, active }) => (
      <Link key={to} to={to} aria-current={active ? 'location' : undefined}
        state={to === '/login' ? {from:{pathname,search,hash}} : undefined}
        onClick={event => {
          if (pathname === to && !search && !hash && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
            event.preventDefault();
            window.scrollTo({ top: 0 });
          }
        }}>
        <Icon size={21} aria-hidden="true" strokeWidth={active ? 2.5 : 1.8}/>
        {label}
      </Link>
    ))}
  </nav>;
}
