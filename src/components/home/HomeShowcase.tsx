import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CircuitBoard, Pause, Play, Printer, Store, Wrench } from 'lucide-react';
import { publicPhoto } from '@/lib/marketplace';
import { useHomeShowcase, type Highlight } from './showcase-data';
import './showcase.css';

const labels = { tecnico: 'Técnico', loja: 'Loja', peca: 'Peças', equipamento: 'Equipamentos' };
const icons = { tecnico: Wrench, loja: Store, peca: CircuitBoard, equipamento: Printer };
const speed = 24; // CSS pixels per second, independent of the display refresh rate.

function Card({ item, copy }: { item: Highlight; copy: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const Icon = icons[item.kind];
  const photo = item.photo;
  const initials = item.to.startsWith('/perfil/') && item.name.trim().split(/\s+/).slice(0, 2)
    .map(word => word[0]).join('').toLocaleUpperCase('pt-BR');
  return (
    <Link className="sh-show-card" data-kind={item.kind} to={item.to} tabIndex={copy ? -1 : undefined} draggable={false}>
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
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [inView, setInView] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const holdUntil = useRef(0);
  const userScroll = () => { holdUntil.current = performance.now() + 1100; };

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPlaying(!preference.matches);
    preference.addEventListener('change', onChange);
    const node = viewport.current;
    const observer = node && 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
      : null;
    if (observer && node) observer.observe(node);
    else setInView(true);
    return () => { preference.removeEventListener('change', onChange); observer?.disconnect(); };
  }, []);

  useEffect(() => {
    const node = viewport.current, group = first.current;
    if (!node || !group || !playing || !inView || keyboardFocus) return;
    let frame = 0, last = 0, remainder = 0;
    // Each group has the same width, including the gap after its last card.
    let width = group.getBoundingClientRect().width;
    const resize = new ResizeObserver(() => { width = group.getBoundingClientRect().width; });
    resize.observe(group);
    const tick = (now: number) => {
      if (last && now >= holdUntil.current && width > 0) {
        remainder += speed * Math.min(now - last, 64) / 1000;
        const step = Math.floor(remainder);
        if (step) {
          node.scrollLeft = (node.scrollLeft + step) % width;
          remainder -= step;
        }
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); };
  }, [playing, inView, keyboardFocus]);

  function move(direction: number) {
    const node = viewport.current, group = first.current;
    if (!node || !group?.firstElementChild) return;
    const width = group.getBoundingClientRect().width;
    if (!width) return;
    userScroll();
    const card = group.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(group).columnGap);
    node.scrollLeft = (node.scrollLeft + direction * card + width) % width;
  }

  return (
    <section className="sh-showcase" aria-labelledby="sh-show-title" aria-roledescription="carrossel">
      <div className="sh-frame">
        <header className="sh-show-head">
          <h2 id="sh-show-title">Em destaque no Instalei</h2>
          <div className="sh-show-controls">
            <button type="button" aria-label="Destaque anterior" onClick={() => move(-1)}><ChevronLeft size={18}/></button>
            <button type="button" aria-label={playing ? 'Pausar movimento' : 'Iniciar movimento'} title={playing ? 'Pausar' : 'Reproduzir'} onClick={() => setPlaying(value => !value)}>
              {playing ? <Pause size={15}/> : <Play size={15}/>}
            </button>
            <button type="button" aria-label="Próximo destaque" onClick={() => move(1)}><ChevronRight size={18}/></button>
          </div>
        </header>
        <div className="sh-show-window" ref={viewport}
          onFocus={event => setKeyboardFocus(event.target.matches(':focus-visible'))}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false); }}
          onPointerDown={userScroll} onTouchMove={userScroll} onWheel={userScroll}>
          {[false, true].map(copy => (
            <div key={String(copy)} className="sh-show-group" ref={copy ? undefined : first} aria-hidden={copy || undefined}>
              {items.map(item => <Card key={item.to} item={item} copy={copy}/>)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
