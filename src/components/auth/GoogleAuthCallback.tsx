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
      if (active) navigate('/login', { replace: true, state: { googleIssue } });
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
    const destination=destinationAfterLogin(roles[role]??role,requested);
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
        isOpen={showTypeSelector}
        onSelect={handleUserTypeSelection}
        userEmail={userEmail}
      />
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
        <p className="text-muted-foreground">Processando login...</p>
      </div>
    </div>
  );
};

export default GoogleAuthCallback;
