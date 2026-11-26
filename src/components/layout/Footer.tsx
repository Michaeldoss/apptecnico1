import { Link } from "react-router-dom";
import { Brand } from "./Brand";

const sections = [
  { title: "Plataforma", links: [["Encontrar técnico","/encontrar-tecnico"],["Serviços","/servicos"],["Loja","/store"],["Vender equipamento","/sell-equipment"]] },
  { title: "Acessos", links: [["Portal do cliente","/cliente/register"],["Portal do técnico","/tecnico/register"],["Portal da loja","/loja/register"],["Meu painel técnico","/tecnico/painel"]] },
  { title: "Instalei", links: [["Sobre","/about"],["Contato","/contact"],["Perguntas frequentes","/faq"],["Suporte","/support"]] },
];
export default function Footer() {
  return <footer className="in-foot"><div className="in-frame">
    <div className="in-foot-top"><Brand/><nav aria-label="Rodapé">{sections.map(section => <div key={section.title}>
      <h3>{section.title}</h3>{section.links.map(([label,to]) => <Link key={to} to={to}>{label}</Link>)}
    </div>)}</nav></div>
    <div className="in-foot-bottom"><span>© {new Date().getFullYear()} Instalei</span><a href="/fotografia/creditos.txt">Créditos das fotos</a><Link to="/contact">Fale com o Instalei</Link></div>
  </div></footer>;
}
