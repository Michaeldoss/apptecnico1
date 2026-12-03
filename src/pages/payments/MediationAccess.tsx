import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import PublicLayout from '@/components/layout/PublicLayout';
import { MediationDesk } from '@/components/service-orders/ServiceMediation';
export default function MediationAccess() {
  const { user, isLoading } = useAuth();
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState('');
  const status = useQuery({
    queryKey: ['acesso-mediacao', user?.id],
    enabled: !!user,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('estado_acesso_mediacao_os');
      if (error) throw error;
      return data;
    },
  });
  async function send(email: string) {
    setBusy(true);
    setNote('');
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: location.origin + '/mediacao' },
      });
      if (error) throw error;
      setNote(
        'Confira na sua caixa de entrada o link do Instalei. Depois da confirmação, volte a esta página para ativar a revisão.',
      );
    } catch {
      setNote(
        'Não foi possível enviar o link. Confira o endereço e tente novamente em alguns minutos.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <PublicLayout
      showHeader
      title="Central de mediação"
      className="container py-6"
    >
      {isLoading || (user && status.isPending) ? (
        <p role="status">Verificando acesso…</p>
      ) : user && status.isError ? (
        <button className="ux-link" onClick={() => void status.refetch()}>
          Tentar verificar o acesso
        </button>
      ) : user && status.data === 'ativo' ? (
        <MediationDesk />
      ) : (
        <section className="ux-order-sheet">
          {!user ? (
            <form
              className="ux-form"
              onSubmit={(e) => {
                e.preventDefault();
                void send(
                  String(new FormData(e.currentTarget).get('email') ?? ''),
                );
              }}
            >
              <h2>Acesso do revisor</h2>
              <label>
                E-mail autorizado
                <input
                  type="email"
                  required
                  autoComplete="email"
                  name="email"
                />
              </label>
              <button className="ux-primary" disabled={busy}>
                Receber link de acesso
              </button>
            </form>
          ) : status.data === 'pronto' ? (
            <>
              <h2>Ativar acesso à mediação</h2>
              <p>
                Você verificou o e-mail {user.email}. O acesso permite revisar
                ocorrências de terceiros e registrar decisões sobre o
                atendimento.
              </p>
              <button
                className="ux-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setNote('');
                  try {
                    const { error } = await supabase.rpc('ativar_revisao_os');
                    if (error) throw error;
                    await status.refetch();
                  } catch {
                    setNote(
                      'Confira o link mais recente recebido no seu e-mail.',
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Ativar minha mediação
              </button>
            </>
          ) : status.data === 'verificar' ? (
            <>
              <h2>Confirmar seu e-mail de revisão</h2>
              <p>
                Enviaremos um link para {user.email} para verificar que você tem
                acesso à caixa autorizada.
              </p>
              <button
                className="ux-primary"
                disabled={busy}
                onClick={() => void send(user.email)}
              >
                Receber link de confirmação
              </button>
            </>
          ) : (
            <>
              <h2>Acesso restrito à equipe designada</h2>
              <p>
                Esta conta pode acompanhar ocorrências de que participa na área
                de proteção de cada atendimento.
              </p>
              <button
                className="ux-link"
                onClick={async () => {
                  await supabase.auth.signOut({ scope: 'local' });
                  setNote('');
                }}
              >
                Entrar com outra conta
              </button>
            </>
          )}
          {note && <p role="status">{note}</p>}
        </section>
      )}
    </PublicLayout>
  );
}
