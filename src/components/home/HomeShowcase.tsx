import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CircuitBoard, Printer, Store, Wrench } from 'lucide-react';
import { publicPhoto } from '@/lib/marketplace';
import { useHomeShowcase, type Highlight } from './showcase-data';
import './showcase.css';

const labels = { tecnico: 'Técnico', loja: 'Loja', peca: 'Peças', equipamento: 'Equipamentos' };
const icons = { tecnico: Wrench, loja: Store, peca: CircuitBoard, equipamento: Printer };
const speed = 32; // CSS pixels per second, independent of the display refresh rate.

function shiftCard(viewport: HTMLElement, group: HTMLElement, direction: number) {
  const firstCard = group.firstElementChild;
  const width = group.getBoundingClientRect().width;
  if (!firstCard || !width) return;
  const stride = firstCard.getBoundingClientRect().width + parseFloat(getComputedStyle(group).columnGap);
  viewport.scrollLeft = (viewport.scrollLeft + direction * stride + width) % width;
}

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
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [inView, setInView] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const holdUntil = useRef(0);
  const userScroll = () => { holdUntil.current = performance.now() + 1100; };

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(preference.matches);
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
    if (!node || !group || !inView || keyboardFocus) return;

    if (reducedMotion) {
      // Still rotate the highlights, with an instant card change instead of a sliding animation.
      const interval = window.setInterval(() => {
        if (!document.hidden && performance.now() >= holdUntil.current) shiftCard(node, group, 1);
      }, 3500);
      return () => window.clearInterval(interval);
    }

    let width = group.getBoundingClientRect().width;
    const resize = new ResizeObserver(() => { width = group.getBoundingClientRect().width; });
    resize.observe(group);

    let frame = 0;
    let lastTime: number | undefined;
    let position = node.scrollLeft;
    let lastScroll = position;
    const tick = (now: number) => {
      const scroll = node.scrollLeft;
      if (lastTime === undefined || now < holdUntil.current || scroll !== lastScroll) {
        position = scroll;
      } else if (width > 0) {
        // Keep subpixel progress even when the browser rounds scrollLeft at the current zoom.
        position = (position + speed * (now - lastTime) / 1000) % width;
        node.scrollLeft = position;
      }
      lastScroll = node.scrollLeft;
      lastTime = now;
      frame = requestAnimationFrame(tick);
    };
    const resetClock = () => { lastTime = undefined; };
    document.addEventListener('visibilitychange', resetClock);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener('visibilitychange', resetClock);
    };
  }, [reducedMotion, inView, keyboardFocus]);

  function move(direction: number) {
    userScroll();
    if (viewport.current && first.current) shiftCard(viewport.current, first.current, direction);
  }

  return (
    <section className="sh-showcase" aria-labelledby="sh-show-title" aria-roledescription="carrossel">
      <div className="sh-frame">
        <header className="sh-show-head">
          <h2 id="sh-show-title">Em destaque no Instalei</h2>
          <div className="sh-show-controls">
            <button type="button" aria-label="Destaque anterior" onClick={() => move(-1)}><ChevronLeft size={18}/></button>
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
