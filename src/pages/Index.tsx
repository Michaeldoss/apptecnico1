import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronDown, ClipboardList, CalendarDays, ShoppingBag } from "lucide-react";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import HomeExplorer from "@/components/home/HomeExplorer";
import { equipmentCategories, equipmentTypeLabels } from "@/types/equipment";

const paths = [
  { title: "Para clientes", text: "Cadastre suas máquinas, peça orçamentos e acompanhe cada visita.", link: "Acessar portal do cliente", to: "/cliente/painel", photo: "grafica" },
  { title: "Para técnicos", text: "Apresente suas especialidades e organize chamados, agenda e ordens de serviço.", link: "Acessar portal do técnico", to: "/tecnico/painel", photo: "tecnico" },
  { title: "Para lojas", text: "Apresente seus equipamentos e gerencie seu catálogo na plataforma.", link: "Acessar portal da loja", to: "/loja/dashboard", photo: "oficina" },
];

const categoryPhotos: Record<string, string> = { printers: "impressora", finishing: "prensa", cnc: "laser", others: "costura" };

export default function Index() {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const expanded = equipmentCategories.find(category => category.id === expandedId);
  return <div className="in-home">
    <Navbar />
    <main>
      <HomeExplorer/>
      <nav className="ux-fast in-frame" aria-label="Ações rápidas">
        <Link to="/cliente/solicitar-servico"><ClipboardList/>Solicitar atendimento<ArrowUpRight size={16}/></Link>
        <Link to="/cliente/servicos"><CalendarDays/>Acompanhar meu serviço<ArrowUpRight size={16}/></Link>
        <Link to="/store"><ShoppingBag/>Consultar peças<ArrowUpRight size={16}/></Link>
      </nav>
      <section className="in-directories in-frame" aria-labelledby="in-catalog-title">
        <div className="in-section-title"><h2 id="in-catalog-title">Qual é o seu equipamento?</h2><Link className="in-all" to="/encontrar-tecnico">Ver todos <ArrowRight size={17}/></Link></div>
        <div className="in-categories">
          {equipmentCategories.map(category => {
            const title = category.id === "others" ? "Costura" : category.label;
            return <div className="in-category" key={category.id} data-open={expandedId === category.id}>
              <Link aria-label={title} to={'/encontrar-tecnico?categoria=' + category.id}><img loading="lazy" src={'/fotografia/' + categoryPhotos[category.id] + '.webp'} alt=""/>
                <span><small>{category.types.length} {category.types.length === 1 ? "tipo de máquina" : "tipos de máquina"}</small>{title}</span></Link>
              <button type="button" aria-label={'Tipos de equipamento em ' + title} aria-expanded={expandedId === category.id}
                aria-controls="in-equipment-types" onClick={() => setExpandedId(expandedId === category.id ? null : category.id)}><ChevronDown size={17}/></button>
            </div>;
          })}
        </div>
        <div id="in-equipment-types" hidden={!expanded} className="in-equipment-types">
          {expanded && <><h3>{expanded.id === "others" ? "Costura" : expanded.label}</h3><div>{expanded.types.map(type => <Link key={type} to={'/encontrar-tecnico?equipamento=' + type}>
            {equipmentTypeLabels[type]} <ArrowUpRight size={14}/></Link>)}</div></>}
        </div>
      </section>
      <section className="in-portals"><div className="in-frame">
        <div className="in-section-title"><h2>Seu espaço no Instalei</h2></div>
        <div className="in-paths">{paths.map(({title,text,link,to,photo}) => <article key={to}>
          <img loading="lazy" src={'/fotografia/' + photo + '.webp'} alt=""/><div className="in-path-content"><h3>{title}</h3><p>{text}</p><Link to={to}>{link}<ArrowRight size={16}/></Link></div>
        </article>)}</div>
      </div></section>
    </main><Footer/>
  </div>;
}
