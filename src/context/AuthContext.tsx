import { buscarTipoUsuario } from '@/utils/buscarTipoUsuario';
// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { loginSchema, signupSchema, createRateLimiter } from '@/lib/validation';
import type { Session } from '@supabase/supabase-js';

export type UserType = 'technician' | 'customer' | 'admin' | 'company' | null;
type ResolvedUserType = Exclude<UserType, null>;

interface AuthActionResult {
  success: boolean;
  userType?: ResolvedUserType;
  redirectPath?: string;
  requiresConfirmation?: boolean;
  error?: string;
  errorCode?: 'rate_limit' | 'validation' | 'auth' | 'profile_missing' | 'security';
  retryAfterSeconds?: number;
}

interface AuthContextType {
  isAuthenticated: boolean;
  userType: UserType;
  user: any | null;
  session: Session | null;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  signup: (email: string, password: string, userData: any) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  isLoading: boolean;
}

const AUTH_REDIRECT_PATHS: Record<ResolvedUserType, string> = {
  customer: '/cliente/dashboard',
  technician: '/tecnico/dashboard',
  company: '/loja/dashboard',
  admin: '/admin/dashboard',
};

const loginLimiter = createRateLimiter(5, 15 * 60 * 1000);
const signupLimiter = createRateLimiter(3, 60 * 60 * 1000);

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<any | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userType, setUserType] = useState<UserType>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const checkUserTypeInTables = async (userId: string): Promise<UserType> => {
    const { role } = await buscarTipoUsuario(userId);
    return role === 'desconhecido' ? null : ({cliente:'customer',tecnico:'technician',loja:'company',admin:'admin'} as const)[role];
  };

  const resetAuthState = () => {
    setUser(null);
    setSession(null);
    setUserType(null);
    setIsAuthenticated(false);
  };

  const login = async (email: string, password: string): Promise<AuthActionResult> => {
    const validationResult = loginSchema.safeParse({ email, password });

    if (!validationResult.success) {
      const message = validationResult.error.errors[0].message;
      toast({ variant: 'destructive', title: 'Erro de validação', description: message });
      return { success: false, error: message, errorCode: 'validation' };
    }

    const normalizedEmail = validationResult.data.email.trim().toLowerCase();

    const rateLimit = loginLimiter.attempt(normalizedEmail);

    if (!rateLimit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(rateLimit.retryAfter / 1000));
      const minutes = Math.ceil(retryAfterSeconds / 60);
      const waitMessage = minutes > 1 ? `${minutes} minutos` : `${retryAfterSeconds} segundos`;

      toast({
        variant: 'destructive',
        title: 'Muitas tentativas',
        description: `Detectamos várias tentativas de login. Aguarde ${waitMessage} antes de tentar novamente.`,
      });

      return {
        success: false,
        error: 'Limite de tentativas de login atingido',
        errorCode: 'rate_limit',
        retryAfterSeconds,
      };
    }

    console.log('🔐 Tentando login para:', normalizedEmail);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (error) {
      console.error('❌ Erro no login:', error);

      let errorMessage = 'Erro ao fazer login. Tente novamente.';
      let requiresConfirmation = false;

      if (error.message.includes('Invalid login credentials')) {
        errorMessage = 'Email ou senha incorretos. Verifique suas credenciais.';
      } else if (error.message.includes('Email not confirmed')) {
        errorMessage = 'Email não confirmado. Verifique sua caixa de entrada.';
        requiresConfirmation = true;
      }

      toast({
        variant: 'destructive',
        title: 'Falha no login',
        description: errorMessage,
      });

      return {
        success: false,
        error: errorMessage,
        errorCode: 'auth',
        requiresConfirmation,
      };
    }

    if (data?.user && data?.session) {
      console.log('✅ Login autenticado no Supabase:', data.user.id);

      setUser(data.user);
      setSession(data.session);
      setIsAuthenticated(true);

      const detectedUserType = await checkUserTypeInTables(data.user.id);

      setUserType(detectedUserType);
      console.log('👤 Tipo de usuário identificado no login:', detectedUserType);

      if (detectedUserType) {
        loginLimiter.reset(normalizedEmail);

        const redirectPath = AUTH_REDIRECT_PATHS[detectedUserType];

        toast({
          title: 'Login realizado com sucesso!',
          description: 'Bem-vindo de volta! Redirecionando para seu painel...',
        });

        return {
          success: true,
          userType: detectedUserType,
          redirectPath,
        };
      }

      toast({
        variant: 'destructive',
        title: 'Perfil não encontrado',
        description:
          'Seu login foi aceito, mas seu cadastro não foi encontrado como cliente, técnico, loja ou administrador.',
      });

      await supabase.auth.signOut();
      resetAuthState();

      return {
        success: false,
        error: 'Perfil de usuário não encontrado',
        errorCode: 'profile_missing',
      };
    }

    return {
      success: false,
      error: 'Sessão não foi criada.',
      errorCode: 'auth',
    };
  };

  const signup = async (email: string, password: string, userData: any): Promise<AuthActionResult> => {
    const validationResult = await signupSchema.safeParseAsync({
      email,
      password,
      confirmPassword: password,
      nome: userData.nome,
      type: userData.type,
    });

    if (!validationResult.success) {
      const message = validationResult.error.errors[0].message;

      toast({
        variant: 'destructive',
        title: 'Erro',
        description: message,
      });

      return {
        success: false,
        error: message,
        errorCode: 'validation',
      };
    }

    const normalizedEmail = validationResult.data.email.trim().toLowerCase();

    const rateLimit = signupLimiter.attempt(normalizedEmail);

    if (!rateLimit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(rateLimit.retryAfter / 1000));
      const minutes = Math.ceil(retryAfterSeconds / 60);
      const waitMessage = minutes > 1 ? `${minutes} minutos` : `${retryAfterSeconds} segundos`;

      toast({
        variant: 'destructive',
        title: 'Muitas tentativas',
        description: `Detectamos várias tentativas de cadastro. Aguarde ${waitMessage} antes de tentar novamente.`,
      });

      return {
        success: false,
        error: 'Limite de tentativas de cadastro atingido',
        errorCode: 'rate_limit',
        retryAfterSeconds,
      };
    }

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: validationResult.data.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login?confirmed=true`,
        data: {
          ...userData,
          name: validationResult.data.nome,
          user_type: validationResult.data.type,
        },
      },
    });

    console.log('🔐 Resultado do signUp:', {
      id: data?.user?.id,
      error,
    });

    if (error || !data.user) {
      const message = error?.message || 'Erro desconhecido';

      toast({
        variant: 'destructive',
        title: 'Erro no cadastro',
        description: message,
      });

      return {
        success: false,
        error: message,
        errorCode: 'auth',
      };
    }

    signupLimiter.reset(normalizedEmail);
    if (!data.session) {
      return { success: true, requiresConfirmation: true, redirectPath: '/login?message=confirm_email' };
    }
    const role = await checkUserTypeInTables(data.user.id);
    if (!role) {
      return { success: false, error: 'Não foi possível abrir seu perfil. Entre novamente ou procure a central de ajuda.', errorCode: 'profile_missing' };
    }
    setUser(data.user);
    setSession(data.session);
    setUserType(role);
    setIsAuthenticated(true);
    return { success: true, userType: role, redirectPath: AUTH_REDIRECT_PATHS[role] };
  };

  const logout = async () => {
    console.log('🚪 Iniciando logout completo...');

    try {
      resetAuthState();
      localStorage.clear();
      sessionStorage.clear();

      try {
        const { error } = await supabase.auth.signOut();
        if (error) {
          console.warn('⚠️ Aviso no signOut do Supabase:', error.message);
        }
      } catch (error) {
        console.warn('⚠️ Erro no signOut do Supabase ignorado:', error);
      }

      toast({
        title: 'Logout realizado',
        description: 'Sessão encerrada com sucesso!',
      });

      setTimeout(() => {
        window.location.href = '/';
      }, 500);
    } catch (error) {
      console.error('💥 Erro crítico no logout:', error);

      resetAuthState();
      localStorage.clear();
      sessionStorage.clear();

      toast({
        title: 'Logout forçado',
        description: 'Sessão encerrada com limpeza forçada.',
      });

      setTimeout(() => {
        window.location.href = '/';
      }, 500);
    }
  };

  const hardReset = async () => {
    console.log('🔄 Executando hard reset do sistema de autenticação...');

    resetAuthState();
    localStorage.clear();
    sessionStorage.clear();

    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.warn('Erro no signOut durante hard reset:', error);
    }

    console.log('✅ Hard reset concluído');
  };

  useEffect(() => {
    const shouldReset = localStorage.getItem('force_auth_reset');

    if (shouldReset) {
      localStorage.removeItem('force_auth_reset');
      hardReset();
    }

    let revision=0;
    let currentId: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,currentSession)=>{
      const version=++revision;
      clearTimeout(timer);
      const account=currentSession?.user;
      setSession(currentSession);
      setUser(account??null);
      setIsAuthenticated(!!account);
      if(!account){currentId=undefined;setUserType(null);setIsLoading(false);return;}
      if(currentId!==account.id){setUserType(null);setIsLoading(true);}
      currentId=account.id;
      // Supabase releases the authentication lock after this callback returns.
      timer=setTimeout(async()=>{
        try {
          const role=await checkUserTypeInTables(account.id);
          if(version!==revision)return;
          setUserType(role);
          if(!role && !['/auth/callback','/reset-password','/mediacao'].includes(window.location.pathname)){
            toast({variant:'destructive',title:'Perfil não encontrado',description:'Acesse a central de ajuda se o problema continuar.'});
            await supabase.auth.signOut();
          }
        }catch{if(version===revision)setUserType(null);}
        finally{if(version===revision)setIsLoading(false);}
      },0);
    });
    return ()=>{revision++;clearTimeout(timer);subscription.unsubscribe();};
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        userType,
        user,
        session,
        login,
        signup,
        logout,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
