import { useState, type FormEvent } from 'react';
import { UserRound, Wrench, Store } from 'lucide-react';
import { areaForRole } from '@/components/layout/navigation';
import AccountLayout from './AccountLayout';

type Role = 'customer' | 'technician' | 'company';
export default function UserTypeSelector({ onSelect, userEmail }: {
  onSelect: (role: Role) => Promise<void>; userEmail: string;
}) {
  const [selected, setSelected] = useState<Role>('customer');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await onSelect(selected); } finally { setBusy(false); }
  }
  return <AccountLayout photo="tecnico">
    <section className="account-card">
      <header className="account-heading"><h1>Escolha seu perfil</h1><p>Conclua o cadastro de {userEmail}.</p></header>
      <form onSubmit={submit}><fieldset className="google-roles" disabled={busy}>
        <legend className="sr-only">Tipo de conta</legend>
        {([['customer','Cliente','Encontrar assistência',UserRound],['technician','Técnico','Prestar serviços',Wrench],['company','Lojista','Anunciar peças e equipamentos',Store]] as const).map(([value,title,description,Icon]) =>
          <label key={value} data-portal={areaForRole(value)}><Icon aria-hidden="true"/><span><strong>{title}</strong><small>{description}</small></span>
            <input type="radio" name="perfil" checked={selected === value} onChange={() => setSelected(value)}/></label>)}
      </fieldset><button className="ux-primary account-submit" disabled={busy}>{busy ? 'Criando perfil…' : 'Concluir cadastro'}</button></form>
    </section>
  </AccountLayout>;
}
