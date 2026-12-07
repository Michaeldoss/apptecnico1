import { Link } from 'react-router-dom';
import {
  BriefcaseBusiness, Handshake,
  ShoppingBag, Wrench,
} from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { areaForRole } from '@/components/layout/navigation';
import { useAuth } from '@/context/AuthContext';
import AssistanceFinder from '@/components/home/AssistanceFinder';
import HomeAccess from '@/components/home/HomeAccess';
import '@/components/home/campaign.css';

const steps = [
  ['Escolha o técnico', 'Busque por máquina e cidade. Confira as especialidades dos profissionais cadastrados na lista ou no mapa.'],
  ['Combine o serviço', 'Descreva o problema no chamado. Converse com o técnico e confira o orçamento antes de aprovar.'],
  ['Acompanhe a visita', 'Veja as atualizações do atendimento, consulte a ordem de serviço e confirme quando o trabalho terminar.'],
];

export default function Index() {
  const { userType } = useAuth();
  const area = areaForRole(userType);
  return (
    <>
      <Navbar />
      <main id="conteudo" className="service-home">
        <section className="sh-hero" aria-labelledby="home-heading">
          <div className="sh-frame sh-hero-layout">
            <div className="sh-intro">
              <h1 id="home-heading">Encontre um técnico para <em>sua máquina.</em></h1>
              <p>Compare as especialidades dos técnicos cadastrados na sua região, peça um orçamento e acompanhe o atendimento.</p>
            </div>
            <div className="sh-hero-photo">
              <img src="/fotografia/manutencao.webp" width="900" height="780" fetchPriority="high"
                alt="Técnico ajustando os componentes internos de uma máquina na oficina" />
            </div>
          </div>
        </section>

        <div className="sh-frame">
          <div className="sh-tools">
            <AssistanceFinder />
            <HomeAccess area={area} />
          </div>

          <section className="sh-how" aria-labelledby="how-heading">
            <div className="sh-section-head">
              <h2 id="how-heading">Como contratar assistência</h2>
              <Link className="sh-text-link" to="/servicos">Ver tipos de serviço</Link>
            </div>
            <ol className="sh-steps">
              {steps.map(([title, description]) => (
                <li key={title}><h3>{title}</h3><p>{description}</p></li>
              ))}
            </ol>
          </section>

          <section className="sh-explore" aria-labelledby="explore-heading">
            <h2 id="explore-heading">Mais no Instalei</h2>
            <div className="sh-hub">
              <article className="sh-market">
                <img src="/market/plotter.webp" width="1440" height="600" loading="lazy" alt="" />
                <div className="sh-market-copy">
                  <ShoppingBag size={25} aria-hidden="true" />
                  <h3>Marketplace</h3>
                  <p>Encontre peças, tintas, suprimentos e máquinas nas lojas do setor.</p>
                  <div className="sh-actions">
                    <Link className="sh-button" to="/marketplace">Explorar produtos</Link>
                    <Link className="sh-text-link" to="/marketplace/vender">Vender no Instalei</Link>
                  </div>
                </div>
              </article>
              <article className="sh-side sh-jobs">
                <span className="sh-icon"><BriefcaseBusiness aria-hidden="true" /></span>
                <div><h3>Vagas e oportunidades</h3><p>Encontre trabalho no setor ou publique uma vaga da sua empresa.</p>
                  <div className="sh-actions"><Link className="sh-text-link" to="/oportunidades">Ver vagas</Link>
                    <Link className="sh-text-link" to="/oportunidades/empresa/nova">Publicar vaga</Link></div>
                </div>
              </article>
              <article className="sh-side sh-partners">
                <span className="sh-icon"><Handshake aria-hidden="true" /></span>
                <div><h3>Programa de afiliados</h3><p>Conheça as lojas parceiras e os produtos disponíveis para indicação.</p>
                  <Link className="sh-text-link" to="/lojas-parceiras">Ver lojas parceiras</Link>
                </div>
              </article>
            </div>
          </section>

          <section className="sh-pro" id="tecnicos" aria-labelledby="pro-heading">
            <div className="sh-pro-title"><Wrench size={24} aria-hidden="true" /><h2 id="pro-heading">Você presta assistência técnica?</h2></div>
            <p>Cadastre suas especialidades e sua região de atendimento para receber solicitações de clientes.</p>
            <Link className="sh-button" to={area === 'tecnico' ? '/tecnico/perfil' : '/tecnico/register'}>
              {area === 'tecnico' ? 'Editar meu perfil técnico' : 'Cadastrar perfil técnico'}
            </Link>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
