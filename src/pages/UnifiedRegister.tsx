import { Link, Navigate, useLocation } from 'react-router-dom';
import { Store, UserRound, Wrench } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import AccountLayout from '@/components/auth/AccountLayout';
import UserRegistrationForm from '@/components/auth/UserRegistrationForm';
import { useAuth } from '@/context/AuthContext';
import { destinationAfterLogin, requestedPath } from '@/components/layout/navigation';

const roles = {
  client: { area: 'cliente', title: 'Cliente', action: 'Criar conta de cliente', description: 'Encontre técnicos, abra chamados e acompanhe suas máquinas.', photo: 'grafica', icon: UserRound, path: '/cliente/register' },
  technician: { area: 'tecnico', title: 'Técnico', action: 'Criar conta de técnico', description: 'Mostre sua especialidade, receba chamados e organize as visitas.', photo: 'tecnico', icon: Wrench, path: '/tecnico/register' },
  store: { area: 'loja', title: 'Lojista', action: 'Criar conta de lojista', description: 'Cadastre peças e equipamentos, gerencie estoque e afiliados.', photo: 'componentes', icon: Store, path: '/loja/register' },
} as const;

export default function UnifiedRegister({ role }: { role?: keyof typeof roles }) {
  const { state } = useLocation();
  const { isAuthenticated, userType } = useAuth();
  if (isAuthenticated && userType) return <Navigate to={destinationAfterLogin(userType, requestedPath(state?.from))} replace />;
  if (role) return <AccountLayout area={roles[role].area} photo={roles[role].photo}>
    <UserRegistrationForm key={role} userType={role} />
  </AccountLayout>;
  return <PublicLayout className="role-picker">
    <div className="role-wrap">
      <header className="role-intro">
        <h1>Como você quer usar o Instalei?</h1>
        <p>Escolha seu perfil para criar uma conta.</p>
      </header>
      <div className="role-grid">
        {Object.values(roles).map(({ area, title, action, description, photo, icon: Icon, path }) =>
          <Link key={path} className="role-card" data-portal={area} to={path} state={state} aria-label={action}>
            <div className="role-photo"><img src={'/fotografia/' + photo + '.webp'} alt="" /></div>
            <div className="role-copy">
              <span className="role-icon"><Icon size={21} aria-hidden="true" /></span>
              <h2>{title}</h2><p>{description}</p><span className="role-action">{action}</span>
            </div>
          </Link>)}
      </div>
      <p className="account-switch">Já tem conta? <Link to="/login" state={state}>Entrar</Link></p>
    </div>
  </PublicLayout>;
}
