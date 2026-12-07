import { Link } from 'react-router-dom';
import { ClipboardList, LayoutGrid, Plus, ShieldCheck, Store, UserRound, Wrench } from 'lucide-react';
import { areas, homeShortcuts, type Area } from '@/components/layout/navigation';

const portalIcons = { cliente: UserRound, tecnico: Wrench, loja: Store, admin: ShieldCheck };
const visitorActions = [
  { to: '/cliente/servicos', label: 'Acompanhar chamado', icon: ClipboardList },
  { to: '/cliente/solicitar-servico', label: 'Abrir chamado', icon: Plus },
];

export default function HomeAccess({ area }: { area?: Area }) {
  const Icon = area ? portalIcons[area] : ClipboardList;
  const links = area ? homeShortcuts[area] : visitorActions;
  return (
    <nav className="sh-access" data-portal={area ?? 'cliente'} aria-labelledby="home-access-title">
      <div className="sh-access-head">
        <span className="sh-access-mark"><Icon size={23} aria-hidden="true" /></span>
        <h2 id="home-access-title">{area ? areas[area].label : 'Meus atendimentos'}</h2>
      </div>
      <div className="sh-access-links">
        {links.map(({ to, label, icon: ActionIcon }) => (
          <Link key={to} to={to}><span><ActionIcon size={20} aria-hidden="true" /></span>{label}</Link>
        ))}
      </div>
      {area && <Link className="sh-dashboard" to={areas[area].home}><LayoutGrid size={16} aria-hidden="true" />Abrir painel completo</Link>}
    </nav>
  );
}
