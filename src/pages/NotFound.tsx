import { Link } from 'react-router-dom';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { useAuth } from '@/context/AuthContext';
import { areas, areaForRole } from '@/components/layout/navigation';
export default function NotFound() {
  const { userType } = useAuth();
  const area = areaForRole(userType);
  return (
    <PublicLayout>
      <PhotoHeading
        title="Página não encontrada"
        description="O endereço pode ter mudado. Escolha por onde continuar."
        photo="oficina"
      />
      <section className="ux-section in-frame ux-inline">
        <Link className="ux-primary" to={area ? areas[area].home : '/'}>
          {area ? 'Voltar ao meu painel' : 'Voltar ao início'}
        </Link>
        <Link className="ux-link" to="/encontrar-tecnico">
          Encontrar técnico
        </Link>
        <Link className="ux-link" to="/support">
          Central de ajuda
        </Link>
      </section>
    </PublicLayout>
  );
}
