import { activePage, areas, destinationAfterLogin, homeShortcuts, requestedPath } from '@/components/layout/navigation';
import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { 
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage 
} from '@/components/ui/form';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import GoogleLoginButton from '@/components/auth/GoogleLoginButton';
import AccountLayout from '@/components/auth/AccountLayout';
import { Eye, EyeOff, Mail, Lock, Loader2, LogIn } from 'lucide-react';

const loginSchema = z.object({
  email: z.string().email('Informe um e-mail válido'),
  password: z.string().min(1, 'Senha é obrigatória'),
});

type LoginFormData = z.infer<typeof loginSchema>;

const UnifiedLogin = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [problem,setProblem]=useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [resent, setResent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  const { login, userType, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const { state, search, hash } = useLocation();
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.slice(1));
  const confirmationError = query.get('confirmed') === 'true' &&
    [query, fragment].some(params => ['error', 'error_code', 'error_description'].some(key => params.has(key)));
  const expiredLink = [query, fragment].some(params => params.get('error_code') === 'otp_expired');
  const googleMessages: Record<string, string> = {
    cancelled: 'Você cancelou a entrada pelo Google. Para continuar, escolha uma conta ou entre por e-mail.',
    expired: 'Sua tentativa de entrada pelo Google expirou. Toque em Continuar com Google para começar de novo.',
    failed: 'O Instalei não conseguiu concluir a entrada pelo Google. Tente novamente ou entre com seu e-mail e senha.',
  };
  const googleMessage = googleMessages[state?.googleIssue];
  const from=state?.from;
  const requested=requestedPath(from);
  const requestedLabel = typeof from?.pathname === 'string'
    ? activePage([{ label: 'Atalhos', items: Object.values(homeShortcuts).flat() }], from.pathname)?.label
      ?? activePage(Object.values(areas).flatMap((area) => area.groups), from.pathname)?.label
    : undefined;
  const serviceOrigin = from?.state?.serviceOrigin;
  useEffect(()=>{
    if (!isAuthenticated || !userType) return;
    const destination = destinationAfterLogin(userType, requested);
    const keepPoint = destination.split(/[?#]/)[0] === '/cliente/solicitar-servico' && serviceOrigin;
    navigate(destination, {replace:true, state:keepPoint ? {serviceOrigin} : undefined});
  },[isAuthenticated,userType,navigate,requested,serviceOrigin]);

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    
    try {
      setProblem('');
      setPendingEmail('');
      setResent(false);
      const result=await login(data.email, data.password);
      if (result?.requiresConfirmation) setPendingEmail(data.email.trim());
      if(result && !result.success)setProblem(result.error || 'Não foi possível entrar. Confira o e-mail e a senha.');
    } catch (error) {
      console.error('❌ Erro no login:', error);
      toast({
        variant: "destructive",
        title: "Erro no login",
        description: "Email ou senha incorretos. Tente novamente.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  async function resendConfirmation() {
    if (isLoading || !(await form.trigger('email'))) return;
    const email = form.getValues('email').trim().toLowerCase();
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin + '/login?confirmed=true' } });
      if (error) throw error;
      setResent(true);
      setProblem('');
    } catch {
      setProblem('Não foi possível reenviar agora. Aguarde alguns minutos e tente novamente.');
    } finally {
      setIsLoading(false);
    }
  }
  return (
    <AccountLayout photo="recorte">
      <section className="account-card">
        <header className="account-heading">
          <h1>Entrar no Instalei</h1>
          <p>{requestedLabel ? <>Entre para continuar em <strong>{requestedLabel}</strong>.</> : 'Acesse seu painel com a sua conta.'}</p>
        </header>
        {confirmationError && !resent && !problem && <p role="alert" className="ux-notice">
          {expiredLink ? 'Este link expirou ou já foi usado. Tente entrar. Se a confirmação continuar pendente, solicite outro e-mail.'
            : 'O Instalei não conseguiu concluir a confirmação pelo link. Informe seu e-mail abaixo para receber uma nova confirmação.'}
        </p>}
        {googleMessage && <p role="alert" className="ux-notice">{googleMessage}</p>}
        <GoogleLoginButton returnTo={requested} />
        <p className="account-divider">ou entre com e-mail</p>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">{problem&&<p role="alert" className="ux-notice">{problem}</p>}

                  
                  {/* Email */}
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-gray-700">
                          <Mail className="h-4 w-4" />
                          E-mail
                        </FormLabel>
                        <FormControl>
                          <Input 
                            type="email"
                            autoComplete="username"
                            placeholder="seu@email.com" 
                            className="h-12"
                            {...field}
                            onChange={event => { field.onChange(event); setResent(false); setPendingEmail(''); setProblem(''); }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {(pendingEmail || confirmationError) && <div>
                    <Button type="button" variant="outline" disabled={isLoading || resent} onClick={resendConfirmation}>Reenviar confirmação</Button>
                    {resent && <p role="status" className="account-note">Reenvio solicitado. Abra a mensagem mais recente na caixa de entrada ou no spam.</p>}
                  </div>}

                  {/* Senha */}
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-gray-700">
                          <Lock className="h-4 w-4" />
                          Senha
                        </FormLabel>
                        <div className="relative">
                          <FormControl>
                            <Input
                              type={showPassword ? "text" : "password"}
                              autoComplete="current-password"
                              placeholder="Sua senha"
                              className="h-12 pr-12"
                              {...field}
                            />
                          </FormControl>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-12 px-3 hover:bg-transparent"
                            aria-label={showPassword?"Ocultar senha":"Mostrar senha"}
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </Button>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Esqueci a senha */}
                  <div className="text-right">
                    <Link 
                      to="/forgot-password" state={state}
                      className="text-sm text-blue-600 hover:text-blue-800 font-medium"
                    >
                      Esqueci minha senha
                    </Link>
                  </div>

                  {/* Botão de login */}
                  <Button
                    type="submit"
                    className="w-full h-12 bg-primary hover:opacity-90 text-white font-semibold text-lg"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                    ) : (
                      <LogIn className="h-5 w-5 mr-2" />
                    )}
                    Entrar
                  </Button>
                </form>
              </Form>

        <p className="account-switch">Ainda não tem conta? <Link to="/register" state={state}>Criar conta</Link></p>
      </section>
    </AccountLayout>
  );
};

export default UnifiedLogin;