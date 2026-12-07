import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { logoNeedsDarkBackdrop } from './brandAnalysis';
import { publicPhoto } from '@/lib/marketplace';
import type { SocialProfile, StorefrontStyle } from '@/types/reputation';

export const defaultStorefront: StorefrontStyle = {
  title:'', tagline:'', color:'#483568', align:'left', shape:'round', height:212, size:84,
  zoom:100, x:0, y:0, coverZoom:100, coverX:50, coverY:50,
};
export const storefrontBio = (p: SocialProfile) => p.storefront?.revision ? p.bio || '' : p.bio || p.about || '';
type Props = {
  profile: SocialProfile; style?: StorefrontStyle; logo?: string | null; cover?: string | null;
  compact?: boolean; dragTarget?: 'logo'|'cover'; onMove?: (values: Partial<StorefrontStyle>)=>void;
};
export function StoreHeader({profile,style,logo=profile.image,cover=profile.storefront?.cover,compact,dragTarget,onMove}: Props) {
  const look = style ?? {...defaultStorefront,...profile.storefront?.style};
  const [lightLogo,setLightLogo]=useState<string|null>(null);
  const title = look.title.trim() || profile.name || 'Loja';
  const Title = compact ? 'h2' : 'h1';
  const drag = useRef<{id:number; startX:number; startY:number; x:number; y:number; width:number; height:number; logo:boolean} | null>(null);
  function start(e: PointerEvent<HTMLElement>) {
    if (!onMove || !dragTarget || e.button !== 0) return;
    const frame = (e.target as Element).closest('.store-logo');
    if ((dragTarget==='logo') !== !!frame || (frame ? !publicPhoto(logo) : !publicPhoto(cover))) return;
    const box = (frame || e.currentTarget).getBoundingClientRect();
    drag.current = {id:e.pointerId,startX:e.clientX,startY:e.clientY,x:frame?look.x:look.coverX,y:frame?look.y:look.coverY,width:box.width,height:box.height,logo:!!frame};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d=drag.current;
    if (!d || d.id!==e.pointerId || !onMove) return;
    const limit=(n:number)=>Math.round(Math.max(d.logo?-60:0,Math.min(d.logo?60:100,n)));
    const direction=d.logo?1:-1;
    const x=limit(d.x+direction*(e.clientX-d.startX)*100/d.width);
    const y=limit(d.y+direction*(e.clientY-d.startY)*100/d.height);
    onMove(d.logo?{x,y}:{coverX:x,coverY:y});
  }
  const location=[profile.city,profile.state].filter(Boolean).join(' / ');
  const year=new Date(profile.since).getFullYear();
  const css={'--store-color':look.color,'--store-height':look.height+'px','--store-size':look.size+'px'} as CSSProperties;
  return <header className={'store-head'+(onMove?' store-head-edit':'')} style={css} data-align={look.align} data-drag={onMove ? dragTarget : undefined}
    onPointerDown={start} onPointerMove={move} onLostPointerCapture={()=>{drag.current=null;}}>
    {publicPhoto(cover) && <img className="store-cover" alt="" draggable={false} src={cover} style={{
      objectPosition:look.coverX+'% '+look.coverY+'%',transformOrigin:look.coverX+'% '+look.coverY+'%',transform:'scale('+look.coverZoom/100+')',
    }}/>}
    <div className="store-head-content">
      <span className="store-logo" data-shape={look.shape} data-dark={!!logo && logo===lightLogo}>
        {publicPhoto(logo)?<img src={logo} alt={'Logo de '+title} onLoad={e=>setLightLogo(logoNeedsDarkBackdrop(e.currentTarget)?logo:null)} draggable={false} style={{
          transform:'translate('+look.x+'%, '+look.y+'%) scale('+look.zoom/100+')',
        }}/>:<span aria-hidden="true">{title.slice(0,1)}</span>}
      </span>
      <div className="store-head-copy"><small>Loja no Instalei</small><Title>{title}</Title>
        {look.tagline.trim() && <p className="store-tagline">{look.tagline}</p>}
        <p>{[location,Number.isFinite(year)?'Desde '+year:''].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  </header>;
}
