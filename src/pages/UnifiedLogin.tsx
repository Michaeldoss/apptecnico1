import { activePage, areas, destinationAfterLogin, homeShortcuts } from '@/components/layout/navigation';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import GoogleLoginButton from '@/components/auth/GoogleLoginButton';
import GoogleAuthProvider from '@/components/auth/GoogleAuthProvider';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { Eye, EyeOff, Mail, Lock, Loader2, LogIn } from 'lucide-react';

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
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

  const {state}=useLocation();
  const googleMessages: Record<string, string> = {
    cancelled: 'Você cancelou a entrada pelo Google. Para continuar, escolha uma conta ou entre por e-mail.',
    expired: 'Sua tentativa de entrada pelo Google expirou. Toque em Continuar com Google para começar de novo.',
    failed: 'O Instalei não conseguiu concluir a entrada pelo Google. Tente novamente ou entre com seu e-mail e senha.',
  };
  const googleMessage = googleMessages[state?.googleIssue];
  const from=state?.from;
  const requested=typeof from?.pathname==='string' ? from.pathname+(from.search||'')+(from.hash||'') : undefined;
  const requestedLabel = typeof from?.pathname === 'string'
    ? activePage([{ label: 'Atalhos', items: Object.values(homeShortcuts).flat() }], from.pathname)?.label
      ?? activePage(Object.values(areas).flatMap((area) => area.groups), from.pathname)?.label
    : undefined;
  useEffect(()=>{
    if(isAuthenticated&&userType) navigate(destinationAfterLogin(userType,requested),{replace:true});
  },[isAuthenticated,userType,navigate,requested]);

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
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: pendingEmail, options: { emailRedirectTo: window.location.origin + '/login?confirmed=true' } });
      if (error) throw error;
      setResent(true);
      setProblem('Reenvio solicitado. Confira a caixa de entrada e o spam.');
    } catch {
      setProblem('Não foi possível reenviar agora. Aguarde alguns minutos e tente novamente.');
    } finally {
      setIsLoading(false);
    }
  }
  return (
    <div className="in-portal in-login min-h-screen">
      <Navbar />
      
      {/* Hero Section */}
      <section className="in-login-cover">
        <img src="/fotografia/recorte.webp" alt=""/>
        <div><h1>Faça seu login</h1><p>Acesse sua conta e continue de onde parou.</p></div>
      </section>
      
      <main className="flex-grow flex items-center justify-center px-4 py-12 -mt-8 relative z-10">
        <div className="w-full max-w-md mx-auto">
          <Card className="border-0 shadow-2xl bg-white/95 backdrop-blur-xl">
            <CardHeader className="text-center pb-4">
              <div className="w-12 h-12 mx-auto mb-3 bg-primary rounded-full flex items-center justify-center">
                <LogIn className="h-6 w-6 text-white" />
              </div>
              
              <CardTitle className="text-2xl font-bold text-gray-900">
                Entrar na sua conta
              </CardTitle>
              <CardDescription className="text-gray-600">
                {requestedLabel
                  ? <>Entre para continuar em <strong>{requestedLabel}</strong>.</>
                  : 'Use o e-mail e a senha da sua conta.'}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Google Login */}
              <div className="space-y-4">
                {googleMessage && <p role="alert" className="ux-notice">{googleMessage}</p>}
                <GoogleAuthProvider>
                  <GoogleLoginButton returnTo={requested}/>
                </GoogleAuthProvider>
                
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-300"></div>
                  </div>
                  <div className="relative flex justify-center text-sm">
                    <span className="bg-white px-4 text-gray-500">ou continue com email</span>
                  </div>
                </div>
              </div>

              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">{problem&&<p role="alert" className="ux-notice">{problem}</p>}
                  {pendingEmail && <Button type="button" variant="outline" disabled={isLoading || resent} onClick={resendConfirmation}>{resent ? 'Reenvio solicitado' : 'Reenviar confirmação'}</Button>}
                  
                  {/* Email */}
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-gray-700">
                          <Mail className="h-4 w-4" />
                          Email
                        </FormLabel>
                        <FormControl>
                          <Input 
                            type="email"
                            autoComplete="username"
                            placeholder="seu@email.com" 
                            className="h-12"
                            {...field} 
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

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
                      to="/forgot-password" 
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

              {/* Link para cadastro */}
              <div className="text-center pt-4 border-t border-gray-200">
                <p className="text-gray-600 mb-4">Ainda não tem uma conta?</p>
                <Button 
                  variant="outline" 
                  onClick={() => navigate('/register')}
                  className="w-full h-12 font-semibold"
                >
                  Criar nova conta
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
      
      <Footer />
    </div>
  );
};

export default UnifiedLogin;