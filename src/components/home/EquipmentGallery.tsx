import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays } from "lucide-react";

const machines = [
  { photo: "recorte", title: "Plotter de recorte", query: "equipamento=cutting", width: 1440, alt: "Cabeçote de uma plotter recortando material vermelho" },
  { photo: "impressao-textil", title: "Impressão têxtil", query: "categoria=printers", width: 1200, alt: "Impressora transferindo uma imagem para uma camiseta" },
  { photo: "laser", title: "Corte a laser", query: "categoria=cnc", width: 900, alt: "Cabeçote a laser cortando uma chapa metálica" },
];

export default function EquipmentGallery({ technician }: { technician: boolean }) {
  const [index, setIndex] = useState(0);
  const machine = machines[index];
  const photo = technician ? "tecnico" : machine.photo;
  const to = technician ? "/tecnico/agenda" : "/encontrar-tecnico?" + machine.query;
  const width = technician ? 1200 : machine.width;
  const move = (step: number) => setIndex(current => (current + step + machines.length) % machines.length);
  return <figure className="in-gallery" aria-label={technician ? "Agenda técnica" : "Especialidades em destaque"}>
    <div className="in-gallery-frame">
      <img key={photo} className="in-gallery-photo" src={'/fotografia/' + photo + '.webp'}
        srcSet={'/fotografia/' + photo + '-720.webp 720w, /fotografia/' + photo + '.webp ' + width + 'w'}
        sizes="(max-width: 760px) 100vw, 56vw" fetchPriority="high"
        alt={technician ? "Técnico consultando o painel de uma máquina industrial" : machine.alt}/>
    </div>
    <figcaption className="in-gallery-caption">
        <div aria-live="polite" aria-atomic="true">
          <span className="in-gallery-index">{technician ? <><CalendarDays size={14}/> Área técnica</> : <>Especialidades <b>{String(index + 1).padStart(2, "0")} / 03</b></>}</span>
          <Link to={to}>{technician ? "Abrir minha agenda" : machine.title}<ArrowUpRight size={22}/></Link>
        </div>
        {!technician && <div className="in-gallery-controls">
          <button type="button" aria-label="Foto anterior" onClick={() => move(-1)}><ArrowLeft size={17}/></button>
          <button type="button" aria-label="Próxima foto" onClick={() => move(1)}><ArrowRight size={17}/></button>
        </div>}
    </figcaption>
  </figure>;
}
