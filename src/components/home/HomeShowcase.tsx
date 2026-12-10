import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CircuitBoard, Printer, Store, Wrench } from 'lucide-react';
import { publicPhoto } from '@/lib/marketplace';
import { useHomeShowcase, type Highlight } from './showcase-data';
import './showcase.css';

const labels = { tecnico: 'Técnico', loja: 'Loja', peca: 'Peças', equipamento: 'Equipamentos' };
const icons = { tecnico: Wrench, loja: Store, peca: CircuitBoard, equipamento: Printer };
function Card({ item }: { item: Highlight }) {
  const [failed, setFailed] = useState<string | null>(null);
  const Icon = icons[item.kind];
  const photo = item.photo;
  const initials = item.to.startsWith('/perfil/') && item.name.trim().split(/\s+/).slice(0, 2)
    .map(word => word[0]).join('').toLocaleUpperCase('pt-BR');
  return (
    <Link className="sh-show-card" data-kind={item.kind} to={item.to} draggable={false}>
      <span className="sh-show-photo">
        {photo && photo !== failed && (photo.startsWith('/fotografia/') || photo.startsWith('/marca/') || publicPhoto(photo))
          ? <img alt="" src={photo} loading="lazy" draggable={false} onError={() => setFailed(photo)}/>
          : initials ? <b aria-hidden="true">{initials}</b> : <Icon size={27} strokeWidth={1.5} aria-hidden="true"/>}
      </span>
      <span className="sh-show-copy"><small>{labels[item.kind]}</small><strong>{item.name}</strong><span>{item.detail}</span></span>
    </Link>
  );
}

export default function HomeShowcase() {
  const items = useHomeShowcase();
  const viewport=useRef<HTMLDivElement>(null);
  const [edges,setEdges]=useState({first:true,last:true});
  useLayoutEffect(()=>{
    const node=viewport.current;
    if(!node)return;
    function measure(){
      if(!node)return;
      const {scrollLeft,scrollWidth,clientWidth}=node;
      const first=scrollLeft<=1, last=scrollLeft+clientWidth>=scrollWidth-1;
      setEdges(prev=>prev.first===first && prev.last===last?prev:{first,last});
    }
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener('scroll',measure,{passive:true});
    return ()=>{observer.disconnect();node.removeEventListener('scroll',measure);};
  },[items.length]);

  function move(direction:number) {
    const node=viewport.current;
    if(node) node.scrollBy({left:direction*node.clientWidth});
  }

  return (
    <section className="sh-frame sh-showcase" aria-labelledby="sh-show-title">
      <header>
        <h2 id="sh-show-title">Em destaque no Instalei</h2>
        {!(edges.first && edges.last) && <div>
          <button type="button" aria-label="Destaques anteriores" disabled={edges.first} onClick={()=>move(-1)}><ArrowLeft size={20}/></button>
          <button type="button" aria-label="Próximos destaques" disabled={edges.last} onClick={()=>move(1)}><ArrowRight size={20}/></button>
        </div>}
      </header>
      <div className="sh-show-window" ref={viewport}>
        {items.map(item=><Card key={item.kind+item.to} item={item}/>)}
      </div>
    </section>
  );
}
