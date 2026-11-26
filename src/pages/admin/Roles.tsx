import { Link } from 'react-router-dom';
import AdminLayout from '@/components/layout/AdminLayout';
import { areas } from '@/components/layout/navigation';
export default function Roles() {
  return (
    <AdminLayout
      title="Perfis de acesso"
      subtitle="Consulte as áreas disponíveis para cada tipo de conta."
      action={
        <Link className="ux-primary" to="/admin/usuarios">
          Consultar usuários
        </Link>
      }
    >
      <div className="ux-help-grid">
        {Object.entries(areas).map(([key, area]) => (
          <article className="ux-catalog-card" key={key}>
            <h2>{area.label}</h2>
            {area.groups.map((g) => (
              <p key={g.label}>
                <strong>{g.label}</strong>
                <br />
                {g.items.map((i) => i.label).join(' · ')}
              </p>
            ))}
          </article>
        ))}
      </div>
    </AdminLayout>
  );
}
