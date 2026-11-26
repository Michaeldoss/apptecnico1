import { Box, Images } from 'lucide-react';
import { lazy, Suspense } from 'react';
import EquipmentGallery from "./EquipmentGallery";
import { FormEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight, MapPin, Search, Wrench } from "lucide-react";
import { equipmentCategories, equipmentTypeLabels } from "@/types/equipment";

const PrintScene=lazy(()=>import('./PrintScene'));

export default function HomeExplorer() {
  const [view, setView] = useState<"client" | "technician">("client");
  const [media,setMedia]=useState<"scene"|"photos">(()=>window.matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)").matches?"scene":"photos");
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
          <p>{isClient ? "Encontre assistência para impressão digital, acabamento e corte na sua região." : "Consulte sua agenda, organize visitas e acompanhe as ordens de serviço de cada cliente."}</p>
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
            <div className="in-city-field"><label htmlFor="home-city">Cidade</label>
              <button type="button" aria-label="Escolher cidade" title="Escolher cidade" onClick={() => cityInput.current?.focus()}><MapPin size={16}/></button>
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
      <div className="ux-media">{isClient&&<div className="ux-media-switch" role="group" aria-label="Visualização da oficina">
          <button aria-pressed={media==='scene'} onClick={()=>setMedia('scene')}><Box size={15}/> Explorar em 3D</button>
          <button aria-pressed={media==='photos'} onClick={()=>setMedia('photos')}><Images size={15}/> Fotografias</button>
        </div>}
        {isClient&&media==='scene'?<Suspense fallback={<div className="ux-scene-load" role="status">Carregando a oficina 3D…</div>}><PrintScene activate/></Suspense>:<EquipmentGallery technician={!isClient}/>}</div>
    </div>
  </section>;
}
