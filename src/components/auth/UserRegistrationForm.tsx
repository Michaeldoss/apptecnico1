import { lookupKey } from '@/lib/brasil-cadastro';
import FormAutofill from '@/components/address/FormAutofill';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Eye, EyeOff, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { equipmentTypeLabels } from '@/types/equipment';
import { brazilianStates } from '@/types/technician';
import { destinationAfterLogin, requestedPath } from '@/components/layout/navigation';
import GoogleLoginButton from './GoogleLoginButton';

const profiles = {
  client: { type: 'customer', title: 'Cliente', next: 'Cadastre suas máquinas e abra um chamado.' },
  technician: { type: 'technician', title: 'Técnico', next: 'Informe sua região e o equipamento que você atende para aparecer na busca.' },
  store: { type: 'company', title: 'Lojista', next: 'Cadastre sua loja para publicar produtos e gerenciar o estoque.' },
} as const;
type Kind = keyof typeof profiles;

export default function UserRegistrationForm({ userType }: { userType: Kind }) {
  const formRef = useRef<HTMLFormElement>(null);
  const { state } = useLocation();
  const requested = requestedPath(state?.from);
  const draft = state?.registrationDraft ?? {};
  const profile = profiles[userType];
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [problem, setProblem] = useState('');
  const [waitingEmail, setWaitingEmail] = useState('');
  const [resent, setResent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const password = String(fields.get('password') ?? '');
    setProblem('');
    if (password !== fields.get('confirm')) {
      const input = form.elements.namedItem('confirm') as HTMLInputElement;
      input.setCustomValidity('As senhas precisam ser iguais.');
      input.reportValidity();
      return;
    }
    if(value('cnpj') && !lookupKey('cnpj',value('cnpj'))) {setProblem('Confira o CNPJ informado.'); return;}
    const email = value('email').toLowerCase();
    const details = {
      type: profile.type,
      nome: value('nome'), ...Object.fromEntries(['cep','cidade','estado','endereco','bairro','numero'].map(k=>[k,value(k)]).filter(([,v])=>v)),
      ...(value('cnpj') && (userType==='store' ? {cnpj:value('cnpj').toUpperCase()} : {cpf_cnpj:value('cnpj').toUpperCase()})),
      ...(userType === 'store' && { nome_contato: value('nome'), nome_empresa: value('loja') }),
      ...(userType === 'technician' && { especialidades: [value('equipamento')] }),
    };
    setBusy(true);
    try {
      const result = await signup(email, password, details);
      if (!result.success) {
        setProblem(result.error || 'Não foi possível criar sua conta. Confira os dados.');
      } else if (result.requiresConfirmation) {
        setWaitingEmail(email);
      } else {
        navigate(result.userType ? destinationAfterLogin(result.userType, requested) : result.redirectPath || '/login', { replace: true });
      }
    } catch {
      setProblem('Não foi possível conectar ao Instalei. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setProblem('');
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup', email: waitingEmail,
        options: { emailRedirectTo: window.location.origin + '/login?confirmed=true' },
      });
      if (error) throw error;
      setResent(true);
    } catch {
      setProblem('Não foi possível reenviar agora. Aguarde alguns minutos e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-card">
      {waitingEmail ? (
        <div className="space-y-4" role="status">
          <Mail aria-hidden="true" className="text-primary" />
          <h1 className="text-2xl">Confirme seu e-mail</h1>
          <p>Procure a mensagem do Instalei em <strong className="break-all">{waitingEmail}</strong>. Abra o link para ativar sua conta de {profile.title.toLowerCase()}.</p>
          <p>Depois de entrar, abra seu perfil e envie os comprovantes em <strong>Identidade e documentos</strong>.</p>
          <p>Se já tiver uma conta com esse e-mail, você pode entrar ou recuperar sua senha.</p>
          <Button asChild><Link to="/login" state={state}>Ir para o login</Link></Button>
          <Button variant="outline" type="button" disabled={busy || resent} onClick={resend}>
            {resent ? 'Reenvio solicitado' : 'Reenviar confirmação'}
          </Button>
          {problem && <p role="alert">{problem}</p>}
          <Link className="ux-link" to="/forgot-password" state={state}>Recuperar senha</Link>
        </div>
      ) : (
        <>
          <button className="account-back" type="button" onClick={() => {
            const values = formRef.current && new FormData(formRef.current);
            const registrationDraft = { ...draft };
            for (const key of ['nome', 'email', 'loja', 'cidade', 'estado', 'equipamento','cnpj','cep','bairro','endereco','numero']) {
              if (values?.has(key)) registrationDraft[key] = String(values.get(key) ?? '');
            }
            navigate('/register', { state: { ...state, registrationDraft } });
          }}><ChevronLeft size={16} />Trocar perfil</button>
          <header className="account-heading">
            <h1>Cadastro de {profile.title.toLowerCase()}</h1><p>{profile.next}</p>
          </header>
          <GoogleLoginButton userType={userType} returnTo={requested} />
          <p className="account-divider">ou cadastre-se com e-mail</p>
          <form ref={formRef} className="ux-form-fields" onSubmit={submit}
            onInput={() => (formRef.current?.elements.namedItem('confirm') as HTMLInputElement | null)?.setCustomValidity('')}>
            <fieldset className="account-fields"><legend>{userType === 'store' ? 'Dados da loja' : userType === 'technician' ? 'Dados de atendimento' : 'Seus dados'}</legend>
            <label>{userType==='store'?'CNPJ da loja':'CNPJ, se atuar por empresa'}<input name="cnpj" maxLength={18} defaultValue={draft.cnpj ?? ''} autoCapitalize="characters"/></label>
            {userType === 'store' && <label>Nome da loja<input name="loja" defaultValue={draft.loja ?? ''} required autoComplete="organization" minLength={2} maxLength={120} /></label>}
            <label>{userType === 'store' ? 'Nome do responsável' : 'Seu nome'}<input name="nome" defaultValue={draft.nome ?? ''} required autoComplete="name" minLength={2} maxLength={100} /></label>
            <label>CEP<input name="cep" autoComplete="postal-code" placeholder="00000-000" maxLength={9} pattern="[0-9]{5}-?[0-9]{3}" defaultValue={draft.cep ?? ''}/></label>
            <FormAutofill cep="cep" cnpj="cnpj" fields={{fantasia:'loja'}}/>
            <label>Rua ou avenida<input name="endereco" maxLength={160} defaultValue={draft.endereco ?? ''}/></label>
            <label>Número<input name="numero" maxLength={20} defaultValue={draft.numero ?? ''}/></label>
            <label>Bairro<input name="bairro" maxLength={100} defaultValue={draft.bairro ?? ''}/></label>
              <label>{userType==='technician'?'Cidade de atendimento':'Cidade'}<input name="cidade" defaultValue={draft.cidade ?? ''} required={userType==='technician'} autoComplete="address-level2" minLength={2} maxLength={100} /></label>
              <label>Estado<select name="estado" required={userType==='technician'} defaultValue={draft.estado ?? ''}><option value="">Selecione o estado</option>{brazilianStates.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
            {userType === 'technician' && <>
              <label>Equipamento principal<select name="equipamento" required defaultValue={draft.equipamento ?? ''}><option value="">Selecione o equipamento</option>{Object.entries(equipmentTypeLabels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              <p className="text-sm">Seu nome e suas especialidades aparecem na busca. Sua cidade e seu estado indicam a região no mapa. Depois, você pode marcar sua base de atendimento no perfil.</p>
            </>}
            </fieldset>
            <fieldset className="account-fields"><legend>Dados de acesso</legend>
            <label>E-mail<input name="email" defaultValue={draft.email ?? ''} type="email" autoComplete="email" required maxLength={255} /></label>
            <label>Senha<input name="password" type={visible ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={128} aria-describedby="password-rules" /></label>
            <p id="password-rules" className="text-sm">Use pelo menos 8 caracteres, com maiúscula, minúscula, número e um símbolo como ! ou @.</p>
            <label>Confirmar senha<input name="confirm" type={visible ? 'text' : 'password'} autoComplete="new-password" required /></label>
            <button className="ux-link justify-self-start" type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={16} /> : <Eye size={16} />} {visible ? 'Ocultar senhas' : 'Mostrar senhas'}
            </button>
            </fieldset>
            {problem && <p role="alert" className="ux-notice">{problem}</p>}
            <Button className="account-submit" type="submit" disabled={busy}>{busy ? 'Criando conta…' : 'Criar minha conta'}</Button>
          </form>
          <p className="account-switch">Já tem conta? <Link className="ux-link" to="/login" state={state}>Entrar</Link></p>
        </>
      )}
    </section>
  );
}
