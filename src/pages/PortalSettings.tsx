import { useState } from 'react';
import { Link } from 'react-router-dom';
import { WhatsAppConfig } from '@/components/technician/WhatsAppConfig';
import Workspace from '@/components/layout/Workspace';
import { areas, type Area } from '@/components/layout/navigation';
export default function PortalSettings({ area }: { area: Area }) {
  const [compact, setCompact] = useState(document.documentElement.dataset.density === 'compact');
  const [status, setStatus] = useState('');
  function change(value: boolean) {
    setCompact(value);
    document.documentElement.dataset.density = value ? 'compact' : 'normal';
    try {
      localStorage.setItem('instalei-density', value ? 'compact' : 'normal');
      setStatus('Preferência salva neste navegador.');
    } catch {
      setStatus('Preferência aplicada nesta sessão.');
    }
  }
  return (
    <Workspace area={area} title="Configurações">
      <div className="ux-help-grid">
        <section className="ux-catalog-card">
          <h2>Visualização do portal</h2>
          <p>Escolha o espaçamento das listas e do menu lateral neste navegador.</p>
          <label>
            <input
              type="checkbox"
              className="mr-2"
              checked={compact}
              onChange={(e) => change(e.target.checked)}
            />
            Usar visualização compacta
          </label>
          {status && <p role="status">{status}</p>}
        </section>
        <section className="ux-catalog-card">
          <h2>Acesso à conta</h2>
          <Link className="ux-link" to="/forgot-password">
            Recuperar senha por e-mail
          </Link>
          <Link className="ux-link" to={area === 'admin' ? '/admin/roles' : areas[area].profile}>
            {area === 'admin' ? 'Consultar perfis de acesso' : 'Editar meus dados'}
          </Link>
        </section>
      </div>
      {(area === 'tecnico' || area === 'loja') && (
        <section className="ux-overview">
          <h2>WhatsApp Business</h2>
          <WhatsAppConfig />
        </section>
      )}
    </Workspace>
  );
}
