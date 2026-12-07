import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { directoryFilters, homeDirectoryParams, openVisit, previousVisit } from '@/lib/directory-visit';
import { BriefcaseBusiness, Store, UserRound, Wrench } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { areaForRole } from '@/components/layout/navigation';
import AssistanceFinder from '@/components/home/AssistanceFinder';
import { useAuth } from '@/context/AuthContext';
import '@/components/home/campaign.css';

const HomeMap = lazy(() => import('./FindTechnician').then(module => ({default:module.TechnicianResults})));

const serviceSteps = [
  ['Escolha quem atende a sua máquina.', 'Busque por equipamento e cidade. Na lista ou no mapa, confira as especialidades do técnico.'],
  ['Peça um orçamento.', 'Na lista de técnicos, selecione “Pedir orçamento” e descreva a falha. Converse pelo chamado e confira os valores antes de aprovar.'],
  ['Acompanhe o serviço.', 'Em Meus serviços, veja o andamento da visita, consulte a ordem de serviço e confirme a conclusão.'],
];

const sellerSteps = [
  ['Cadastre a loja.', 'Informe o nome da loja, o responsável e os dados de acesso. Depois, entre na Central do vendedor.'],
  ['Publique o primeiro anúncio.', 'Inclua fotos, preço, quantidade em estoque e as máquinas compatíveis com a peça.'],
  ['Prepare o envio.', 'Configure a origem e as embalagens em Frete e entrega. Consulte os novos pedidos no painel da loja.'],
];

const clientSteps = [
  ['Crie seu acesso.', 'No cadastro de cliente, informe seu nome, e-mail e senha.'],
  ['Registre seu equipamento.', 'Em Minhas máquinas, salve os dados da máquina que você usa.'],
  ['Abra seu primeiro chamado.', 'Em Solicitar atendimento, descreva o problema e informe a cidade. Depois, volte a Meus serviços para ver a resposta do técnico.'],
];

const jobSteps = [
  ['Encontre uma oportunidade.', 'Pesquise por função, cidade ou tipo de contratação. Abra a vaga para ler as condições da empresa.'],
  ['Envie a candidatura.', 'Entre na sua conta e conte sua experiência com os equipamentos e sua disponibilidade. Envie a apresentação pela própria vaga.'],
  ['Acompanhe a resposta.', 'Em Minhas candidaturas, consulte a etapa da seleção e converse com a empresa.'],
];

function Steps({ items }: { items: string[][] }) {
  return (
    <ol className="sh-guide-steps" role="list">
      {items.map(([title, detail], index) => (
        <li key={title}>
          <span className="sh-step-number" aria-hidden="true">{index + 1}</span>
          <div><strong>{title}</strong><p>{detail}</p></div>
        </li>
      ))}
    </ol>
  );
}

export default function Index() {
  const { userType } = useAuth();
  const area = areaForRole(userType);
  const location = useLocation();
  const navigate = useNavigate();
  const action = useNavigationType();
  const result = useRef<HTMLDivElement>(null);
  const [mapOpen,setMapOpen] = useState(false);
  const query = homeDirectoryParams(previousVisit(location.key)?.filters ?? location.search);
  const directoryQuery = new URLSearchParams(query);
  directoryQuery.set('aba','destaques');
  useEffect(() => {
    if (action !== 'POP' || !previousVisit(location.key) || (location.hash && !['#busca-tecnica','#contratar'].includes(location.hash))) return;
    const frame = requestAnimationFrame(() => document.getElementById('busca-tecnica')?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [action,location.key,location.hash]);
  useEffect(()=>{
    const region = result.current;
    if (!region || mapOpen) return;
    if (!window.IntersectionObserver) { setMapOpen(true); return; }
    const observer = new IntersectionObserver(entries=>{
      if (entries.some(entry=>entry.isIntersecting)) setMapOpen(true);
    },{rootMargin:'120px'});
    observer.observe(region);
    return ()=>observer.disconnect();
  },[mapOpen]);
  function searchMap(params: URLSearchParams, expand = false) {
    const filters = directoryFilters(params);
    const visit = openVisit(location.key, filters, location.state?.directoryView);
    if (expand) {
      navigate({pathname:'/encontrar-tecnico', search:filters, hash:'#mapa-ampliado'}, {state:{directoryView:{...visit}}});
      return;
    }
    setMapOpen(true);
    navigate({pathname:'/', search:filters, hash:location.hash}, {replace:true,state:{directoryView:{...visit}}});
  }
  return (
    <>
      <Navbar />
      <main id="conteudo" className="service-home">
        <header className="sh-hero">
          <div className="sh-frame sh-hero-layout">
            <div className="sh-intro">
              <h1>Encontre um técnico para <em>sua máquina.</em></h1>
              <p>Precisa instalar uma plotter, corrigir uma falha de impressão ou agendar uma visita? Comece pelo equipamento e pela cidade onde ele está.</p>
              <a className="sh-hero-action" href="#busca-tecnica">Encontrar um técnico</a>
            </div>
            <div className="sh-hero-photo">
              <img src="/fotografia/manutencao.webp" width="900" height="780" fetchPriority="high"
                alt="Técnico ajustando os componentes internos de uma máquina na oficina" />
            </div>
          </div>
        </header>

        <nav className="sh-guide-index" aria-label="Nesta página">
          <div className="sh-frame">
            <a href="#contratar"><Wrench size={21} aria-hidden="true" />Contratar um técnico</a>
            <a href="#vender"><Store size={21} aria-hidden="true" />Vender no Marketplace</a>
            <a href="#cliente"><UserRound size={21} aria-hidden="true" />Ser cliente</a>
            <a href="#vagas"><BriefcaseBusiness size={21} aria-hidden="true" />Encontrar vagas</a>
          </div>
        </nav>

        <div className="sh-guide-body">
          <section className="sh-assistance" id="contratar" aria-labelledby="contratar-titulo">
            <h2 id="contratar-titulo">Como contratar um técnico</h2>
            <div id="busca-tecnica" className="sh-search-area" tabIndex={-1}>
              <AssistanceFinder key={query.toString()} initialParams={query} onSearch={searchMap}/>
              <div id="mapa-da-assistencia" className="sh-home-map ux-directory" ref={result} aria-label="Resultado da busca de técnicos no mapa">
                {mapOpen ? <Suspense fallback={<p className="sh-map-loading" role="status">Abrindo mapa…</p>}>
                  <HomeMap key={location.key} params={query} setParams={searchMap} inline/>
                </Suspense> : <p className="sh-map-loading">Mapa de técnicos</p>}
              </div>
            </div>
            <div className="sh-assistance-copy">
              <Steps items={serviceSteps} />
              <div className="sh-actions">
                <Link className="sh-text-link" to={'/encontrar-tecnico?'+directoryQuery} state={{directoryView:previousVisit(location.key) ?? location.state?.directoryView}}>Explorar técnicos</Link>
                {(!area || area === 'cliente') && <Link className="sh-text-link" to="/cliente/servicos">Acompanhar um chamado</Link>}
              </div>
            </div>
          </section>

          <section className="sh-chapter sh-selling" id="vender" aria-labelledby="vender-titulo">
            <div className="sh-chapter-copy">
              <h2 id="vender-titulo">Como vender no Marketplace</h2>
              <Steps items={sellerSteps} />
              <div className="sh-actions">
                {area === 'loja'
                  ? <Link className="sh-button" to="/loja/products/create">Cadastrar produto</Link>
                  : !area && <Link className="sh-button" to="/loja/register" state={{ from: { pathname: '/marketplace/vender' } }}>Cadastrar minha loja</Link>}
                <Link className={area && area !== 'loja' ? 'sh-button' : 'sh-text-link'} to="/marketplace/vender">Abrir Central do vendedor</Link>
              </div>
            </div>
            <img className="sh-chapter-photo" src="/fotografia/componentes.webp" alt="" loading="lazy" width="900" height="620" />
          </section>

          <section className="sh-chapter sh-client" id="cliente" aria-labelledby="cliente-titulo">
            <div className="sh-chapter-copy">
              <h2 id="cliente-titulo">Como ser cliente do Instalei</h2>
              <Steps items={clientSteps} />
              <div className="sh-actions">
                {!area && <>
                  <Link className="sh-button" to="/cliente/register">Criar conta de cliente</Link>
                  <Link className="sh-text-link" to="/cliente/painel">Já sou cliente</Link>
                </>}
                {area === 'cliente' && <>
                  <Link className="sh-button" to="/cliente/solicitar-servico">Solicitar atendimento</Link>
                  <Link className="sh-text-link" to="/cliente/painel">Abrir meu painel</Link>
                </>}
                {area && area !== 'cliente' && <p>Para criar um cadastro de cliente, saia da conta atual pelo menu do seu perfil.</p>}
              </div>
            </div>
            <img className="sh-chapter-photo" src="/fotografia/grafica.webp" alt="" loading="lazy" width="900" height="620" />
          </section>

          <section className="sh-chapter sh-jobs" id="vagas" aria-labelledby="vagas-titulo">
            <div className="sh-chapter-copy">
              <h2 id="vagas-titulo">Como encontrar vagas e se candidatar</h2>
              <Steps items={jobSteps} />
              <div className="sh-actions">
                <Link className="sh-button" to="/oportunidades">Ver vagas abertas</Link>
                <Link className="sh-text-link" to="/oportunidades/candidaturas">Minhas candidaturas</Link>
              </div>
              <p className="sh-employer">Sua empresa está contratando? <Link to="/oportunidades/empresa/nova">Publicar uma vaga</Link></p>
            </div>
            <img className="sh-chapter-photo" src="/fotografia/oficina.webp" alt="" loading="lazy" width="900" height="620" />
          </section>

          <aside className="sh-related" aria-label="Outras formas de participar">
            {(!area || area === 'tecnico') && <div id="tecnicos">
              <h2>Você presta assistência?</h2>
              <p>Informe as máquinas que atende e sua região para aparecer na busca de técnicos.</p>
              <Link className="sh-text-link" to={area === 'tecnico' ? '/tecnico/perfil' : '/tecnico/register'}>
                {area === 'tecnico' ? 'Editar meu perfil técnico' : 'Cadastrar perfil técnico'}
              </Link>
            </div>}
            <div>
              <h2>Quer indicar produtos?</h2>
              <p>Consulte as lojas com programa de afiliados e a comissão oferecida por produto.</p>
              <Link className="sh-text-link" to="/lojas-parceiras">Conhecer as lojas parceiras</Link>
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </>
  );
}
