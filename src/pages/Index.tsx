import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronDown, Layers3, Printer, ScanLine, Wrench, Store } from "lucide-react";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import HomeExplorer from "@/components/home/HomeExplorer";
import { equipmentCategories, equipmentTypeLabels } from "@/types/equipment";

const paths = [
  { title: "Para clientes", text: "Cadastre suas máquinas, peça orçamentos e acompanhe cada visita.", link: "Acessar portal do cliente", to: "/cliente/register", icon: Layers3 },
  { title: "Para técnicos", text: "Apresente suas especialidades e organize chamados, agenda e ordens de serviço.", link: "Acessar portal do técnico", to: "/tecnico/register", icon: Wrench },
  { title: "Para lojas", text: "Apresente seus equipamentos e gerencie seu catálogo na plataforma.", link: "Acessar portal da loja", to: "/loja/register", icon: Store },
];

export default function Index() {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const expanded = equipmentCategories.find(category => category.id === expandedId);
  return <div className="in-home">
    <Navbar />
    <main>
      <HomeExplorer/>
      <section className="in-directories in-frame" aria-labelledby="in-catalog-title">
        <div className="in-section-title"><h2 id="in-catalog-title">Qual é o seu equipamento?</h2><Link className="in-all" to="/encontrar-tecnico">Ver todos <ArrowRight size={17}/></Link></div>
        <div className="in-categories">
          {equipmentCategories.map((category, i) => {
            const Icon = [Printer, ScanLine, Layers3, Wrench][i % 4];
            return <div className="in-category" key={category.id} data-open={expandedId === category.id}>
              <Link to={'/encontrar-tecnico?categoria=' + category.id}><Icon size={21}/><span>{category.label}</span></Link>
              <button type="button" aria-label={'Tipos de equipamento em ' + category.label} aria-expanded={expandedId === category.id}
                aria-controls="in-equipment-types" onClick={() => setExpandedId(expandedId === category.id ? null : category.id)}><ChevronDown size={17}/></button>
            </div>;
          })}
        </div>
        <div id="in-equipment-types" hidden={!expanded} className="in-equipment-types">
          {expanded && <><h3>{expanded.label}</h3><div>{expanded.types.map(type => <Link key={type} to={'/encontrar-tecnico?equipamento=' + type}>
            {equipmentTypeLabels[type]} <ArrowUpRight size={14}/></Link>)}</div></>}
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
