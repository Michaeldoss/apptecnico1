import {destinationAfterLogin} from '@/components/layout/navigation';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import UserTypeSelector from './UserTypeSelector';
import { buscarTipoUsuario } from '@/utils/buscarTipoUsuario';

const GoogleAuthCallback: React.FC = () => {
  const navigate = useNavigate();
  const [showTypeSelector, setShowTypeSelector] = useState(false);
  const [userEmail, setUserEmail] = useState('');


  useEffect(() => {
    let active = true;
    const returnToLogin = (googleIssue: 'cancelled' | 'failed' | 'expired') => {
      if (!active) return;
      const requested = sessionStorage.getItem('instalei-after-google');
      const from = requested?.startsWith('/') && !requested.startsWith('//') ? new URL(requested, window.location.origin) : null;
      navigate('/login', { replace: true, state: { googleIssue, from: from?.origin === window.location.origin
        ? { pathname: from.pathname, search: from.search, hash: from.hash } : undefined } });
    };
    const handleGoogleCallback = async () => {
      try {
        const search = new URLSearchParams(window.location.search);
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        const errorKeys = ['error', 'error_code', 'error_description'];
        if (errorKeys.some(key => search.has(key) || fragment.has(key))) {
          const denied = [search, fragment].some(params => params.get('error') === 'access_denied');
          returnToLogin(denied ? 'cancelled' : 'failed');
          return;
        }
        const { data: { session }, error } = await supabase.auth.getSession();
        if (!active) return;
        
        if (error) throw error;
        if (!session) {
          returnToLogin('expired');
          return;
        }

        const user = session.user;

        setUserEmail(user.email || '');

        // Verificar se usuário já tem tipo definido
        const { role } = await buscarTipoUsuario(user.id);
        if (!active) return;

        if (role === 'desconhecido') {
          // Check if there's a pending user type from registration flow
          const pendingType = localStorage.getItem('pendingGoogleUserType');
          
          if (pendingType && ['customer', 'technician', 'company'].includes(pendingType)) {
            // Auto-register with the pending type
            localStorage.removeItem('pendingGoogleUserType');
            await handleUserTypeSelection(pendingType as 'customer' | 'technician' | 'company');
          } else {
            // Novo usuário sem tipo pré-selecionado - mostrar seletor
            setShowTypeSelector(true);
          }
        } else {
          // Usuário existente - redirecionar para dashboard apropriado
          localStorage.removeItem('pendingGoogleUserType');
          redirectToDashboard(role);
        }
      } catch {
        returnToLogin('failed');
      }
    };

    void handleGoogleCallback();
    return () => { active = false; };
  }, [navigate]);

  const redirectToDashboard = (role: string, reload = false) => {
    const roles: Record<string,string>={cliente:'customer',tecnico:'technician',loja:'company',admin:'admin'};
    const requested=sessionStorage.getItem('instalei-after-google')??undefined;
    sessionStorage.removeItem('instalei-after-google');
    const destination = reload && !requested && (role === 'tecnico' || role === 'loja')
      ? (role === 'loja' ? '/loja/profile' : '/tecnico/perfil') : destinationAfterLogin(roles[role] ?? role, requested);
    if(reload)window.location.replace(destination);else navigate(destination,{replace:true});
  };

  const handleUserTypeSelection = async (userType: 'customer' | 'technician' | 'company') => {
    try {
      const tipoMap: Record<string, string> = {
        customer: 'cliente',
        technician: 'tecnico',
        company: 'loja',
      };

      const tipo = tipoMap[userType];

      // Obter dados do usuário
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Usuário não encontrado');

      const nome = user.user_metadata.full_name || user.user_metadata.name || user.email?.split('@')[0] || 'Usuário';


      const { error } = await supabase.rpc('create_user_profile', {
        p_user_type: userType,
        p_user_data: { nome },
      });
      if (error) throw error;

      toast({
        title: "Cadastro concluído!",
        description: "Complete seu perfil para começar a usar a plataforma.",
      });

      await supabase.auth.refreshSession();
      redirectToDashboard(tipo,true);
    } catch (error) {
      setShowTypeSelector(true);
      console.error('Error creating user profile:', error);
      toast({
        variant: "destructive",
        title: "Erro",
        description: "Erro ao criar perfil. Tente novamente.",
      });
    }
  };

  if (showTypeSelector) {
    return (
      <UserTypeSelector
        onSelect={handleUserTypeSelection}
        userEmail={userEmail}
      />
    );
  }

  return (
    <main className="journey-loading" role="status"><span/>Concluindo sua entrada…</main>
  );
};

export default GoogleAuthCallback;
