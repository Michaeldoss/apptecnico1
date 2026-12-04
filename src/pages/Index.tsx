import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness, ClipboardList, Store, Wrench, UserRound,
  Search,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { areaForRole, homeShortcuts } from "@/components/layout/navigation";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { equipmentCategories, equipmentTypeLabels } from "@/types/equipment";
import "@/components/home/campaign.css";

const families = [
  {
    id: "printers",
    title: "Impressão",
    description: "DTF, sublimação, eco-solvente, UV e offset.",
    photo: "grafica",
    alt: "Conferência de uma impressão de grande formato",
  },
  {
    id: "finishing",
    title: "Recorte e acabamento",
    description: "Plotters de recorte, prensas, calandras e carrosséis.",
    photo: "recorte",
    alt: "Plotter trabalhando sobre material de recorte",
  },
  {
    id: "cnc",
    title: "CNC e laser",
    description: "Routers CNC, máquinas de laser CO₂ e gravadoras fiber.",
    photo: "laser",
    alt: "Cabeçote de corte a laser sobre uma chapa",
  },
  {
    id: "others",
    title: "Costura",
    description: "Máquinas de costura para produção têxtil.",
    photo: "costura",
    alt: "Detalhe de uma máquina de costura industrial",
  },
];
export default function Index() {
  const [selected, setSelected] = useState(families[0]);
  const navigate = useNavigate();
  const { userType } = useAuth();
  const area = areaForRole(userType);
  const shortcuts = area ? homeShortcuts[area] : [
    { label: "Preciso de assistência", to: "/encontrar-tecnico", icon: UserRound },
    { label: "Quero atender como técnico", to: "/tecnico/register", icon: Wrench },
    { label: "Quero cadastrar minha loja", to: "/loja/register", icon: Store },
  ];
  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim())
        query.set(name, value.trim());
    }
    navigate({ pathname: "/encontrar-tecnico", search: query.toString() });
  }
  return (
    <>
      <Navbar />
      <main id="conteudo" className="press-home">
        <section className="hero" aria-labelledby="home-heading">
          <div className="visual-stage">
            <picture className="hero-art">
              <source media="(max-width: 640px)" srcSet="/marca/campanha-840.webp"/>
              <img src="/marca/campanha.webp" width="1536" height="1024" fetchPriority="high" alt="Plotter imprimindo uma flor em vermelho, magenta e amarelo"/>
            </picture>
          </div>
          <div className="wrap hero-inner">
            <h1 id="home-heading">
              Quem cuida
              <br /> da sua
              <br /> máquina?
            </h1>
            <p>
              Encontre técnicos e peças para equipamentos de impressão, corte e acabamento.
            </p>
            <div className="hero-actions">
              <Dialog>
                <DialogTrigger className="btn light">
                  <Search aria-hidden="true" /> Encontrar técnico
                </DialogTrigger>
                <DialogContent className="brand-find">
                  <DialogTitle>Encontrar técnico</DialogTitle>
                  <DialogDescription>
                    Busque por equipamento, cidade ou pelos dois.
                  </DialogDescription>
                  <form className="ux-form-fields" onSubmit={find}>
                    <label htmlFor="home-equipment">Equipamento</label>
                    <select
                      id="home-equipment"
                      name="equipamento"
                      defaultValue=""
                    >
                      <option value="">Todos os equipamentos</option>
                      {equipmentCategories.map((group) => (
                        <optgroup key={group.id} label={group.label}>
                          {group.types.map((type) => (
                            <option key={type} value={type}>
                              {equipmentTypeLabels[type]}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <label htmlFor="home-city">Cidade</label>
                    <input
                      id="home-city"
                      name="cidade"
                      autoComplete="address-level2"
                      maxLength={100}
                      placeholder="Digite sua cidade"
                    />
                    <button className="ux-primary" type="submit">
                      <Search size={18} /> Buscar técnicos
                    </button>
                  </form>
                </DialogContent>
              </Dialog>
              {(!area || area === "cliente") && (
                <Link className="hero-track" to="/cliente/servicos">
                  <ClipboardList size={18} aria-hidden="true" /> Acompanhar chamado
                </Link>
              )}
            </div>
          </div>
        </section>
        <section className="quick">
          <div className="wrap">
            <h2>O que você precisa fazer?</h2>
            <nav aria-label="Atalhos para tarefas">
              {shortcuts.map(({ label, to, icon: Icon }) => (
                <Link to={to} key={to}>
                  <span className="shortcut-icon"><Icon size={20} aria-hidden="true" /></span>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </section>
        <section className="directory wrap" aria-labelledby="family-title">
          <div className="directory-copy">
            <h2 id="family-title">
              Qual é o seu
              <br /> equipamento?
            </h2>
            <p>
              Escolha a família da sua máquina para buscar quem atende esse
              equipamento.
            </p>
            <div
              className="family-buttons"
              role="group"
              aria-label="Famílias de equipamentos"
            >
              {families.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={selected.id === f.id}
                  onClick={() => setSelected(f)}
                >
                  {f.title}
                  <ArrowRight className="icon" />
                </button>
              ))}
            </div>
          </div>
          <div className="family-feature">
            <img
              src={"/fotografia/" + selected.photo + ".webp"}
              alt={selected.alt}
              loading="lazy"
              width="900"
              height="620"
            />
            <div className="family-caption" aria-live="polite">
              <div>
                <h3>{selected.title}</h3>
                <p>{selected.description}</p>
              </div>
              <Link
                className="btn ink-button"
                to={"/encontrar-tecnico?categoria=" + selected.id}
                aria-label={"Ver técnicos de " + selected.title.toLowerCase()}
              >
                Ver técnicos <ArrowRight />
              </Link>
            </div>
          </div>
        </section>
        <div className="features wrap">
          <section className="feature parts">
            <div className="feature-media">
              <img
                src="/marca/pecas.webp"
                alt="Ilustração de uma cabeça de impressão, um damper e um cabo flat"
                loading="lazy"
              />
            </div>
            <div className="feature-copy">
              <h2>
                Precisa de
                <br /> uma peça?
              </h2>
              <p>
                Encontre anúncios de lojas de impressão e compare peças para o seu equipamento.
              </p>
              <Link to="/marketplace" className="btn ink-button">
                Acessar Marketplace <ArrowRight />
              </Link>
            </div>
          </section>
          <section className="feature technician" id="tecnicos">
            <div className="feature-media">
              <img
                src="/fotografia/tecnico.webp"
                alt="Técnico operando um painel industrial"
                loading="lazy"
              />
            </div>
            <div className="feature-copy">
              <h2>
                Você é<br /> técnico?
              </h2>
              <p>
                Cadastre suas especialidades e sua região de atendimento para
                que clientes encontrem você.
              </p>
              <Link to="/tecnico/register" className="btn light">
                Cadastrar meu perfil <ArrowRight />
              </Link>
            </div>
          </section>
        </div>
        <section className="home-jobs wrap" aria-labelledby="home-jobs-title">
          <BriefcaseBusiness aria-hidden="true"/>
          <div><h2 id="home-jobs-title">Vagas e oportunidades</h2>
            <p>Trabalhe no setor ou encontre um profissional para a sua empresa.</p></div>
          <Link className="btn ink-button" to="/oportunidades">Explorar vagas <ArrowRight/></Link>
        </section>
        <section className="faq wrap">
          <div>
            <h2>
              Dúvidas
              <br /> frequentes.
            </h2>
            <Link className="text-link" to="/support">
              Central de ajuda <ArrowUpRight size={18} />
            </Link>
          </div>
          <div className="questions">
            <details open>
              <summary>Como encontro um técnico na minha cidade?</summary>
              <div>
                Em <Link to="/encontrar-tecnico">Encontrar técnico</Link>,
                escolha o equipamento e informe sua cidade. Consulte os perfis
                na lista de resultados.
              </div>
            </details>
            <details>
              <summary>Onde acompanho um chamado que já abri?</summary>
              <div>
                Entre na sua conta de cliente e abra{" "}
                <Link to="/cliente/servicos">Meus serviços</Link> para consultar
                o andamento dos seus atendimentos.
              </div>
            </details>
            <details>
              <summary>Como cadastro minhas máquinas?</summary>
              <div>
                Acesse <Link to="/cliente/equipamentos">Meus equipamentos</Link>{" "}
                na área do cliente para adicionar a máquina e registrar os dados
                do modelo.
              </div>
            </details>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
