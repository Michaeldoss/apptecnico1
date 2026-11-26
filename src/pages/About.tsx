import { Link } from 'react-router-dom';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
export default function About() {
  return (
    <PublicLayout>
      <PhotoHeading
        title="Sobre o Instalei"
        description="Uma plataforma da Doss Group para quem trabalha com impressão digital, corte e acabamento."
        photo="oficina"
      />
      <section className="in-frame ux-section ux-about">
        <img
          loading="lazy"
          src="/fotografia/grafica.webp"
          alt="Conferência de uma impressão em oficina gráfica"
        />
        <div>
          <h2>Quem vive a produção sabe o que uma máquina parada significa.</h2>
          <p>
            O Instalei nasceu da experiência da Doss Group com clientes, oficinas e revendas. Quando uma
            máquina para, a primeira dificuldade é encontrar alguém que conheça aquele equipamento e atenda
            naquela região.
          </p>
          <p>
            Aqui o cliente descreve o que aconteceu, o técnico organiza os atendimentos e a loja apresenta
            suas peças e equipamentos.
          </p>
          <div className="ux-inline">
            <Link className="ux-primary" to="/encontrar-tecnico">
              Encontrar técnico
            </Link>
            <Link className="ux-link" to="/tecnico/register">
              Sou técnico
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
