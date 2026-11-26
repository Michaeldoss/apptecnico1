import { buscarTipoUsuario } from '@/utils/buscarTipoUsuario';
// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { loginSchema, signupSchema, createRateLimiter } from '@/lib/validation';
import type { Session, User } from '@supabase/supabase-js';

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

const normalizeText = (value?: unknown): string => {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const USER_TYPE_ALIASES: Record<ResolvedUserType, string[]> = {
  technician: [
    'tecnico',
    'tecnica',
    'tecnico parceiro',
    'tecnico credenciado',
    'tecnico instalador',
    'tecnico assistencia',
    'tecnico campo',
    'tecnico externo',
    'tecnico especialista',
    'tecnic',
    'instalador',
    'especialista',
    'profissional tecnico',
    'suporte tecnico',
  ],
  customer: [
    'cliente',
    'client',
    'customer',
    'contratante',
    'solicitante',
    'demandante',
    'usuario final',
  ],
  company: [
    'loja',
    'company',
    'store',
    'empresa',
    'lojista',
    'revenda',
    'parceiro',
    'fornecedor',
    'seller',
    'comercial',
  ],
  admin: ['admin', 'administrador', 'gestor', 'suporte'],
};

const resolveUserTypeAlias = (rawValue?: unknown): ResolvedUserType | null => {
  const normalized = normalizeText(rawValue);
  if (!normalized) return null;

  const searchTargets = new Set(normalized.split(' '));
  searchTargets.add(normalized);

  for (const [userType, aliases] of Object.entries(USER_TYPE_ALIASES) as [
    ResolvedUserType,
    string[],
  ][]) {
    for (const alias of aliases) {
      const a = normalizeText(alias);
      if (!a) continue;
      if (searchTargets.has(a) || normalized.includes(a)) return userType;
    }
  }

  if (normalized.includes('tec')) return 'technician';
  if (normalized.includes('client')) return 'customer';
  if (normalized.includes('loj') || normalized.includes('empres') || normalized.includes('store')) {
    return 'company';
  }
  if (normalized.includes('admin') || normalized.includes('gestor')) return 'admin';

  return null;
};

const extractUserTypeFromMetadata = (user: User | null): ResolvedUserType | null => {
  if (!user) return null;

  const candidates: unknown[] = [
    (user as any)?.user_metadata?.user_type,
    (user as any)?.user_metadata?.tipo_usuario,
    (user as any)?.user_metadata?.perfil,
    (user as any)?.user_metadata?.role,
    (user as any)?.user_metadata?.type,
    (user as any)?.app_metadata?.user_type,
    (user as any)?.app_metadata?.tipo_usuario,
    (user as any)?.app_metadata?.perfil,
    (user as any)?.app_metadata?.role,
    (user as any)?.app_metadata?.type,
  ];

  for (const c of candidates) {
    const r = resolveUserTypeAlias(c);
    if (r) return r;
  }

  return null;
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

  const checkUserTypeInTables = async (userId: string, metadataHint?: ResolvedUserType | null): Promise<UserType> => {
    const { role } = await buscarTipoUsuario(userId);
    if (role !== 'desconhecido') return {cliente:'customer',tecnico:'technician',loja:'company',admin:'admin'}[role] as ResolvedUserType;
    return metadataHint && metadataHint !== 'admin' ? metadataHint : null;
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

      const metadataUserType =
        extractUserTypeFromMetadata(data.user) || extractUserTypeFromMetadata(data.session.user);

      const detectedUserType = await checkUserTypeInTables(data.user.id, metadataUserType);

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

    try {
      const { data: securityCheck, error: securityError } = await supabase.rpc(
        'secure_user_registration',
        {
          p_email: normalizedEmail,
          p_password: validationResult.data.password,
          p_user_type: userData.type,
          p_user_data: userData,
        }
      );

      const securityResponse = securityCheck as { success?: boolean; message?: string } | null;

      if (securityError) {
        const msg = securityError.message?.toLowerCase?.() ?? '';
        const isMissingRpc =
          msg.includes('secure_user_registration') &&
          (msg.includes('not found') || msg.includes('does not exist'));

        if (!isMissingRpc) {
          const message = securityError.message || 'Falha na validação de segurança';

          toast({
            variant: 'destructive',
            title: 'Erro de Segurança',
            description: message,
          });

          return {
            success: false,
            error: message,
            errorCode: 'security',
          };
        }
      } else if (securityResponse && securityResponse.success === false) {
        const message = securityResponse.message || 'Falha na validação de segurança';

        toast({
          variant: 'destructive',
          title: 'Erro de Segurança',
          description: message,
        });

        return {
          success: false,
          error: message,
          errorCode: 'security',
        };
      }
    } catch (securityError: any) {
      const msg = securityError?.message?.toLowerCase?.() ?? '';
      const isMissingRpc =
        msg.includes('secure_user_registration') &&
        (msg.includes('not found') || msg.includes('does not exist'));

      if (!isMissingRpc) {
        console.error('Security validation failed:', securityError);

        const message = securityError?.message || 'Falha na validação de segurança';

        toast({
          variant: 'destructive',
          title: 'Erro de Segurança',
          description: message,
        });

        return {
          success: false,
          error: message,
          errorCode: 'security',
        };
      }
    }

    console.log('🔐 Iniciando signup...', {
      email: normalizedEmail,
      userType: userData.type,
    });

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: validationResult.data.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login?confirmed=true`,
        data: {
          user_type: userData.type,
          name: userData.nome,
          ...userData,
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

    if (!data.session && data.user && !data.user.email_confirmed_at) {
      toast({
        title: 'Cadastro realizado com sucesso!',
        description: 'Verifique seu email e confirme a conta antes de fazer login.',
      });

      signupLimiter.reset(normalizedEmail);

      setTimeout(() => {
        window.location.href = '/login?message=confirm_email';
      }, 2000);

      return {
        success: true,
        requiresConfirmation: true,
        redirectPath: '/login',
      };
    }

    const userId = data.user.id;

    try {
      const { data: profileResult, error: profileError } = await supabase.rpc(
        'create_user_profile',
        {
          p_user_type: userData.type,
          p_user_data: userData,
        }
      );

      if (profileError || !(profileResult as any)?.success) {
        console.warn('⚠️ Profile creation may have failed, but continuing...', profileError);
      }
    } catch (error) {
      console.warn('⚠️ Profile creation error may be handled by trigger:', error);
    }

    signupLimiter.reset(normalizedEmail);

    if (data.session) {
      setUser(data.user);
      setSession(data.session);
      setIsAuthenticated(true);

      const metadataUserType =
        extractUserTypeFromMetadata(data.user) ||
        extractUserTypeFromMetadata(data.session.user) ||
        resolveUserTypeAlias(userData?.type);

      const detectedUserType = await checkUserTypeInTables(userId, metadataUserType);

      setUserType(detectedUserType);

      if (detectedUserType) {
        const redirectPath = AUTH_REDIRECT_PATHS[detectedUserType];

        toast({
          title: 'Cadastro realizado',
          description: 'Bem-vindo! Redirecionando para seu dashboard...',
        });

        setTimeout(() => {
          window.location.href = redirectPath;
        }, 1000);

        return {
          success: true,
          userType: detectedUserType,
          redirectPath,
        };
      }

      toast({
        variant: 'destructive',
        title: 'Erro no redirecionamento',
        description:
          'Conta criada, mas não foi possível identificar o tipo de usuário. Tente fazer login.',
      });

      return {
        success: false,
        error: 'Tipo de usuário não identificado após cadastro',
        errorCode: 'profile_missing',
      };
    }

    toast({
      title: 'Cadastro realizado',
      description: 'Verifique seu email para confirmar a conta e fazer login.',
    });

    setTimeout(() => {
      window.location.href = '/login';
    }, 2000);

    return {
      success: true,
      requiresConfirmation: true,
      redirectPath: '/login',
    };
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
          const role=await checkUserTypeInTables(account.id,extractUserTypeFromMetadata(account));
          if(version!==revision)return;
          setUserType(role);
          if(!role && !['/auth/callback','/reset-password'].includes(window.location.pathname)){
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
