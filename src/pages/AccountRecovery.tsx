import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
export default function AccountRecovery({ reset = false }: { reset?: boolean }) {
  const [valid, setValid] = useState<boolean | null>(reset ? null : true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!reset) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setValid(!!data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setValid(!!session);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [reset]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setError('');
    if (reset && form.get('password') !== form.get('confirm')) {
      setError('As senhas precisam ser iguais.');
      return;
    }
    setBusy(true);
    try {
      const result = reset
        ? await supabase.auth.updateUser({ password: String(form.get('password')) })
        : await supabase.auth.resetPasswordForEmail(String(form.get('email')).trim(), {
            redirectTo: window.location.origin + '/reset-password',
          });
      if (result.error) throw result.error;
      setDone(true);
    } catch {
      setError(
        reset
          ? 'Não foi possível alterar a senha. Solicite um novo link ou tente novamente.'
          : 'Não foi possível solicitar o link agora. Tente novamente em instantes.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <PublicLayout>
      <PhotoHeading
        title={reset ? 'Redefinir senha' : 'Recuperar senha'}
        description={
          reset
            ? 'Escolha uma nova senha para sua conta.'
            : 'Receba o link de recuperação no seu e-mail de cadastro.'
        }
        photo="bancada"
      />
      <section className="in-frame ux-section ux-recovery">
        <div className="ux-form">
          {done ? (
            <div role="status">
              <h2>{reset ? 'Senha atualizada' : 'Verifique seu e-mail'}</h2>
              <p>
                {reset
                  ? 'Sua senha já foi alterada.'
                  : 'Se houver uma conta com esse endereço, você receberá o link de recuperação.'}
              </p>
            </div>
          ) : valid === false ? (
            <p>
              O link expirou ou a sessão é inválida. <Link to="/forgot-password">Solicitar outro link</Link>
            </p>
          ) : valid === null ? (
            <p role="status">Verificando link…</p>
          ) : (
            <form className="ux-form-fields" onSubmit={submit}>
              {reset ? (
                <>
                  <label>
                    Nova senha
                    <input
                      type="password"
                      name="password"
                      minLength={8}
                      placeholder="Pelo menos 8 caracteres"
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <label>
                    Confirmar senha
                    <input type="password" name="confirm" autoComplete="new-password" required />
                  </label>
                </>
              ) : (
                <label>
                  E-mail de cadastro
                  <input name="email" type="email" autoComplete="email" required />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="ux-primary" disabled={busy}>
                {busy ? 'Aguarde…' : reset ? 'Salvar nova senha' : 'Enviar link de recuperação'}
              </button>
            </form>
          )}
          <Link className="ux-link" to="/login">
            Voltar para entrar
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
