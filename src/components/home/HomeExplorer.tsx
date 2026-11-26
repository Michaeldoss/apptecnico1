import { FormEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight, CalendarDays, MapPin, Search, Wrench } from "lucide-react";
import { equipmentCategories, equipmentTypeLabels } from "@/types/equipment";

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

function CalendarScene() {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const offset = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();

  return <div className="in-calendar-scene" aria-hidden="true">
    <div className="in-calendar-shadow"/>
    <div className="in-calendar-sheet">
      <div className="in-calendar-rings"><i/><i/></div>
      <div className="in-calendar-month">
        <strong>{today.toLocaleDateString("pt-BR", { month: "long" })}</strong><span>{year}</span>
      </div>
      <div className="in-calendar-grid">
        {["D", "S", "T", "Q", "Q", "S", "S"].map((day, i) => <b key={i}>{day}</b>)}
        {Array.from({length: days}, (_, i) => <span key={i} className={i + 1 === today.getDate() ? "is-today" : undefined}
          style={i === 0 ? {gridColumnStart:offset + 1} : undefined}>{i + 1}</span>)}
      </div>
    </div>
  </div>;
}

export default function HomeExplorer() {
  const [view, setView] = useState<"client" | "technician">("client");
  const [equipment, setEquipment] = useState("");
  const [city, setCity] = useState("");
  const cityInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const isClient = view === "client";

  function findTechnician(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (equipment) params.set("equipamento", equipment);
    if (city.trim()) params.set("cidade", city.trim());
    navigate({ pathname: "/encontrar-tecnico", search: params.toString() });
  }

  return <section className="in-hero" aria-labelledby="home-heading">
    <div className="in-frame in-hero-layout">
      <div className="in-hero-copy">
        <div className="in-audience" role="group" aria-label="Escolha seu perfil">
          <button type="button" aria-pressed={isClient} onClick={() => setView("client")}><Search size={15}/> Preciso de um técnico</button>
          <button type="button" aria-pressed={!isClient} onClick={() => setView("technician")}><Wrench size={15}/> Sou técnico</button>
        </div>
        <div className="in-hero-message" key={view}>
          <h1 id="home-heading">{isClient ? <>Encontre um técnico para <em>sua máquina.</em></> : <>Organize seus <em>atendimentos.</em></>}</h1>
          <p>{isClient ? "Qual equipamento precisa de assistência? Escolha o tipo e informe a cidade onde ele está." : "Consulte sua agenda, organize visitas e acompanhe as ordens de serviço de cada cliente."}</p>
        </div>
        {isClient ? <form className="in-quick-search" onSubmit={findTechnician} aria-label="Buscar assistência técnica">
          <div className="in-search-fields">
            <div><label htmlFor="home-equipment">Equipamento</label>
              <select id="home-equipment" name="equipamento" value={equipment} onChange={e => setEquipment(e.target.value)}>
                <option value="">Todos</option>
                {equipmentCategories.map(group => <optgroup key={group.id} label={group.label}>
                  {group.types.map(type => <option key={type} value={type}>{equipmentTypeLabels[type]}</option>)}
                </optgroup>)}
              </select>
            </div>
            <div><label htmlFor="home-city">Cidade</label>
              <input ref={cityInput} id="home-city" name="cidade" value={city} onChange={e => setCity(e.target.value)}
                autoComplete="address-level2" maxLength={100} placeholder="Qualquer cidade"/>
            </div>
          </div>
          <button className="in-btn in-btn-light" type="submit">Encontrar técnico <ArrowRight size={17}/></button>
        </form> : <div className="in-actions in-tech-actions">
          <Link className="in-btn in-btn-light" to="/tecnico/register">Criar perfil técnico <ArrowRight size={17}/></Link>
          <Link className="in-text-link" to="/tecnico/painel">Acessar meu painel <ArrowUpRight size={16}/></Link>
        </div>}
      </div>
      <div className={isClient ? "in-stage" : "in-stage in-stage-calendar"}>
        <div className="in-scene-enter" key={view}>{isClient ? <RegionalMap/> : <CalendarScene/>}</div>
        {isClient ? <button type="button" className="in-map-link" onClick={() => cityInput.current?.focus()}>
          <span className="in-map-icon"><MapPin size={17}/></span> Escolher cidade <ArrowUpRight size={15}/>
        </button> : <Link className="in-map-link" to="/tecnico/agenda"><span className="in-map-icon"><CalendarDays size={17}/></span>Abrir minha agenda <ArrowUpRight size={15}/></Link>}
      </div>
    </div>
  </section>;
}
