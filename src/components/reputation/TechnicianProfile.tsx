import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, BriefcaseBusiness, CalendarDays, ChevronRight, MapPin, MessageSquare, Wrench } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { coverageText } from '@/lib/service-coverage';
import type { SocialProfile } from '@/types/reputation';
import { coverPhoto, skillLabel, TechnicianAvatar, TechnicianRating, useTechnicianPreviews } from './TechnicianIdentity';

type Props = {id:string;profile:SocialProfile;owner:boolean;editor:ReactNode;reviews:ReactNode};
export default function TechnicianProfile({id,profile:p,owner,editor,reviews}:Props) {
  const preview=useTechnicianPreviews([id]);
  const detail=preview.data?.get(id);
  const area=useQuery({queryKey:['service-coverage',id],queryFn:async()=>{
    const {data,error}=await supabase.from('cobertura_tecnicos').select('cobertura_modo,cobertura_estados,cobertura_raio_km').eq('tecnico_id',id).maybeSingle();
    if(error) throw error;
    return data;
  }});
  const skills=p.skills ?? [];
  const name=p.name || 'Técnico';
  const city=[p.city,p.state].filter(Boolean).join(' / ');
  const since=p.since && new Date(p.since);
  const counts=detail?.ratings ?? [];
  const count=counts.reduce((sum,n)=>sum+n,0);
  const mean=count ? counts.reduce((sum,n,i)=>sum+n*(i+1),0)/count : p.mean;
  const [showAll,setShowAll]=useState(false);
  const rating=<TechnicianRating mean={mean} count={detail?count:p.count}/>;
  return <article className="ts-profile">
    <header>
      <div className="ts-profile-cover" aria-hidden="true"><img src={coverPhoto(id,skills)} alt=""/></div>
      <div className="ts-head">
        <TechnicianAvatar name={name} photo={p.image}/>
        <div className="ts-title"><h1>{name}{detail?.verified && <BadgeCheck size={24} aria-label="Perfil verificado"/>}</h1>
          <p>{skills[0]?skillLabel(skills[0]):'Assistência técnica'}{city && ' · '+city}</p>
          <a href="#avaliacoes" className="ts-rating-link">{rating}</a></div>
        {owner ? <a className="ux-secondary ts-action" href="#editar-apresentacao" onClick={()=>{const panel=document.querySelector<HTMLDetailsElement>('#editar-apresentacao details');if(panel) panel.open=true;}}>Editar apresentação</a>
          : <Link className="ux-primary ts-action" to={'/cliente/solicitar-servico?tipo=orcamento&tecnico='+id}>Pedir orçamento<ChevronRight size={16}/></Link>}
      </div>
    </header>
    <nav className="ts-profile-nav" aria-label="Neste perfil"><a href="#sobre">Sobre</a><a href="#atendimento">Atendimento</a><a href="#avaliacoes">Avaliações</a></nav>
    <div className="ts-details">
      <section id="sobre"><h2>Sobre o técnico</h2>
        {p.bio || p.about ? <p className="ts-bio">{p.bio || p.about}</p> : <p>Este técnico ainda não publicou uma apresentação.</p>}
        <ul className="ts-facts">
          {since && Number.isFinite(since.getTime()) && <li><CalendarDays size={16}/>No Instalei desde {since.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</li>}
          {detail?.experience>0 && <li><BriefcaseBusiness size={16}/>{detail.experience} {detail.experience===1?'ano':'anos'} de experiência</li>}
        </ul>
      </section>
      <section id="atendimento"><h2>Atendimento e especialidades</h2>
        {city && <p className="ts-fact"><MapPin size={16}/>Base em {city}</p>}
        {area.data && <p>{coverageText(area.data)}</p>}
        {area.isError && <button className="ux-link" onClick={()=>void area.refetch()}>Carregar região de atendimento</button>}
        {skills.length>0 ? <><ul className="ts-skills">{(showAll?skills:skills.slice(0,8)).map(s=><li key={s}>{skillLabel(s)}</li>)}</ul>
          {skills.length>8 && <button className="ux-link" aria-expanded={showAll} onClick={()=>setShowAll(!showAll)}>{showAll?'Mostrar menos':'Ver todas as especialidades'}</button>}</> :
          <p className="ts-fact"><Wrench size={16}/>Especialidades ainda não informadas.</p>}
      </section>
    </div>
    {owner && <section id="editar-apresentacao" className="ts-owner">{editor}</section>}
    <section className="ts-feedback" id="avaliacoes"><h2><MessageSquare size={20}/>Avaliações</h2>
      <div className="ts-reviews-layout"><div className="ts-review-summary">{rating}
        {count>0 && <ul aria-label="Distribuição das avaliações">{[5,4,3,2,1].map(value=><li key={value} aria-label={value+' estrelas: '+counts[value-1]+' avaliações'}>
          <span>{value} ★</span><span className="ts-meter"><i style={{width:100*counts[value-1]/count+'%'}}/></span><span>{counts[value-1]}</span>
        </li>)}</ul>}</div><div className="ts-review-feed">{reviews}</div></div>
    </section>
  </article>;
}
