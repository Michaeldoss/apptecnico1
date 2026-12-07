import { Link } from 'react-router-dom';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';

const services = [
  {
    name: 'Instalação',
    photo: 'tecnico',
    text: 'Prepare a chegada da máquina, a montagem e os primeiros testes.',
    type: 'installation',
  },
  {
    name: 'Manutenção preventiva',
    photo: 'componentes',
    text: 'Planeje a revisão da máquina antes de uma parada de produção.',
    type: 'maintenance',
  },
  {
    name: 'Reparo de equipamentos',
    photo: 'manutencao',
    text: 'Descreva a falha para pedir uma avaliação técnica.',
    type: 'repair',
  },
  {
    name: 'Orientação técnica',
    photo: 'bancada',
    text: 'Encontre quem possa orientar sua operação ou avaliar o atendimento remoto.',
    type: 'consultation',
  },
];
export default function Services() {
  return (
    <PublicLayout section="assistencia">
      <PhotoHeading
        title="Serviços técnicos"
        description="Escolha o tipo de atendimento para sua máquina."
        photo="manutencao"
      />
      <section className="in-frame ux-section">
        <h2>De que sua máquina precisa?</h2>
        <div className="ux-services">
          {services.map((s) => (
            <article className="in-service-card" key={s.type}>
              <img src={'/fotografia/' + s.photo + '.webp'} alt="" loading="lazy" />
              <div>
                <h3>{s.name}</h3>
                <p>{s.text}</p>
                <Link className="ux-link" to={'/cliente/solicitar-servico?tipo=' + s.type}>
                  Solicitar atendimento
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
