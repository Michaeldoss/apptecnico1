import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Layers3, MapPin, Printer, ScanLine, Wrench, Store, Search } from "lucide-react";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { equipmentCategories } from "@/types/equipment";

function RegionalMap() {
  return <div className="in-map" aria-hidden="true">
    <div className="in-map-light"/>
    <div className="in-map-stack"><div className="in-map-base"/><div className="in-map-rim"/><div className="in-map-surface">
      <div className="in-city-grid"/><i className="in-road in-road-a"/><i className="in-road in-road-b"/>
      <i className="in-route"/><i className="in-beacon"/><i className="in-beacon in-beacon-end"/>
    </div></div>
    <div className="in-marker"><i/></div>
  </div>;
}

const paths = [
  { title: "Para clientes", text: "Cadastre suas máquinas, peça orçamentos e acompanhe cada visita.", link: "Acessar portal do cliente", to: "/cliente/register", icon: Layers3 },
  { title: "Para técnicos", text: "Apresente suas especialidades e organize chamados, agenda e ordens de serviço.", link: "Acessar portal do técnico", to: "/tecnico/register", icon: Wrench },
  { title: "Para lojas", text: "Apresente seus equipamentos e gerencie seu catálogo na plataforma.", link: "Acessar portal da loja", to: "/loja/register", icon: Store },
];

export default function Index() {
  return <div className="in-home">
    <Navbar />
    <main>
      <section className="in-hero">
        <div className="in-frame in-hero-layout">
          <div className="in-hero-copy">
            <div className="in-context"><span/> Assistência técnica especializada</div>
            <h1>Encontre um técnico para <em>sua máquina.</em></h1>
            <p>Busque profissionais por região e equipamento. Da instalação ao reparo, acompanhe o atendimento em um só lugar.</p>
            <div className="in-actions"><Link to="/encontrar-tecnico" className="in-btn in-btn-light"><Search size={18}/> Encontrar técnico</Link><Link className="in-text-link" to="/tecnico/register">Sou técnico <ArrowUpRight size={17}/></Link></div>
          </div>
          <div className="in-stage">
            <RegionalMap/>
            <Link className="in-map-link" to="/encontrar-tecnico"><span className="in-map-icon"><MapPin size={18}/></span><span>Busca por região</span><ArrowUpRight size={16}/></Link>
          </div>
        </div>
      </section>
      <section className="in-directories in-frame" aria-labelledby="in-catalog-title">
        <div className="in-section-title"><h2 id="in-catalog-title">Qual é o seu equipamento?</h2><Link className="in-all" to="/encontrar-tecnico">Ver todos <ArrowRight size={17}/></Link></div>
        <div className="in-categories">
          {equipmentCategories.map((category, i) => {
            const Icon = [Printer, ScanLine, Layers3, Wrench][i % 4];
            return <Link key={category.id} to={'/encontrar-tecnico?categoria=' + encodeURIComponent(category.id)}><Icon size={21}/><span>{category.label}</span><ArrowUpRight size={15}/></Link>;
          })}
        </div>
      </section>
      <section className="in-portals"><div className="in-frame">
        <div className="in-section-title"><h2>Seu espaço no Instalei</h2></div>
        <div className="in-paths">{paths.map(({title,text,link,to,icon:Icon}) => <article key={to}>
          <div className="in-path-icon"><Icon size={22}/></div><h3>{title}</h3><p>{text}</p><Link to={to}>{link}<ArrowRight size={16}/></Link>
        </article>)}</div>
      </div></section>
    </main><Footer/>
  </div>;
}
