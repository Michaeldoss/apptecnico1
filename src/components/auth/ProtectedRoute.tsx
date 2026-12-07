import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

import { useServiceAccess } from '@/components/assistance/team';
import { isServiceOperation } from '@/components/layout/navigation';

function StoreServiceAccess({children}:{children:React.ReactNode}) {
  const team=useServiceAccess();
  if(team.isPending)return <p role="status">Abrindo assistência da loja…</p>;
  if(team.isError)return <button className="ux-secondary" onClick={()=>void team.refetch()}>Tentar abrir a assistência</button>;
  return team.data ? <>{children}</> : <Navigate to="/loja/assistencia" replace/>;
}
interface ProtectedRouteProps {
  children: React.ReactNode;
  userType?: string;
  allowedUserTypes?: string[];
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ 
  children, 
  userType,
  allowedUserTypes = ['customer', 'technician', 'admin', 'company'] 
}) => {
  const { isAuthenticated, userType: currentUserType, isLoading } = useAuth();
  const location = useLocation();

  // If userType is provided, use it as the only allowed type
  const finalAllowedTypes = userType ? [userType] : allowedUserTypes;

  // Security: Remove sensitive logging in production
  if (process.env.NODE_ENV === 'development') {
    console.log('ProtectedRoute - Verificando acesso para:', location.pathname);
    console.log('ProtectedRoute - isAuthenticated:', isAuthenticated);
    console.log('ProtectedRoute - userType:', currentUserType);
  }

  if (isLoading) {
    return (
      <main className="journey-loading" role="status"><span/>Abrindo seu painel…</main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!currentUserType) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (userType==='technician' && currentUserType==='company' && isServiceOperation(location.pathname)) {
    return <StoreServiceAccess>{children}</StoreServiceAccess>;
  }
  if (!finalAllowedTypes.includes(currentUserType)) {
    // Redirecionar para o dashboard apropriado do usuário
    switch (currentUserType) {
      case 'technician':
        return <Navigate to="/tecnico/dashboard" replace />;
      case 'customer':
        return <Navigate to="/cliente/dashboard" replace />;
      case 'company':
        return <Navigate to="/loja/dashboard" replace />;
      case 'admin':
        return <Navigate to="/admin/dashboard" replace />;
      default:
        return <Navigate to="/" replace />;
    }
  }

  return <>{children}</>;
};

export default ProtectedRoute;