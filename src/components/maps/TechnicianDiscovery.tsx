import { useAuth } from '@/context/AuthContext';
import { serviceRequestUrl, type DirectoryResults } from '@/lib/directory-visit';
import { useDirectoryReturn } from './useDirectoryReturn';
import { useContext, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BadgeCheck, Clock3, MapPin, MessageSquareQuote } from 'lucide-react';
import type { loadOrderTechnicians } from '@/components/service-orders/OrderTechnician';
import { TechnicianAvatar, TechnicianRating, skillLabel, useTechnicianPreviews } from '@/components/reputation/TechnicianIdentity';
import { DirectoryProfileContext, directoryProfileTarget } from './DirectoryProfileContext';
import { coverageText, directoryStates } from '@/lib/service-coverage';
import { compareRanking, performanceLabels, type Ranking } from '@/lib/technician-ranking';

type Tech = Awaited<ReturnType<typeof loadOrderTechnicians>>[number];
export type DirectoryTab = 'destaques' | 'regioes' | 'avaliacoes' | 'mapa';
const regions = [
  ['Norte',['AC','AP','AM','PA','RO','RR','TO']],
  ['Nordeste',['AL','BA','CE','MA','PB','PE','PI','RN','SE']],
  ['Centro-Oeste',['DF','GO','MT','MS']],
  ['Sudeste',['ES','MG','RJ','SP']],
  ['Sul',['PR','RS','SC']],
] as const;

type CardListProps = {items:Tech[];reviews?:boolean;performance?:boolean};
function CardBatch({items,reviews,performance}:CardListProps) {
  const {user,userType}=useAuth();
  const directory=useContext(DirectoryProfileContext);
  const prefix=useId();
  const previews=useTechnicianPreviews(items.map(t=>t.id));
  return <>{items.map(t=>{
    const p=previews.data?.get(t.id);
    const name=t.nome || 'Técnico';
    const skills=t.especialidades ?? [];
    const base=[t.cidade,t.estado].filter(Boolean).join(' / ');
    const scope=t.cobertura_modo && coverageText(t);
    return <li key={t.id} className="ts-card" data-company={!!t.empresarial}>
      <Link className="ts-card-link" {...directoryProfileTarget(t.id,directory,reviews)}
        aria-label={(reviews?'Ler avaliações de ':'Ver perfil de ')+name} aria-describedby={prefix+t.id}>
        <div className="ts-card-body">
          <TechnicianAvatar photo={p?.photo ?? t.foto_perfil_url} name={name}/>
          <div className="ts-card-details">
          <h4>{name}{t.verificado && <BadgeCheck size={18} aria-label="Perfil verificado"/>}</h4>
          {t.empresarial && <p className="ts-skill-line">Assistência técnica empresarial</p>}
          {skills.length>0 && <p className="ts-skill-line">{skills.slice(0,2).map(skillLabel).join(' · ')}</p>}
          <span id={prefix+t.id}><TechnicianRating mean={t.stars} count={t.reviews_count}/></span>
          {(base || scope) && <p className="ts-location"><MapPin size={15} aria-hidden="true"/>{[base,scope].filter(Boolean).join(' · ')}</p>}
          {performance && performanceLabels(t).map(line=><p className="ts-location" key={line}><Clock3 size={15} aria-hidden="true"/>{line}</p>)}
          {p?.excerpt ? <blockquote className="ts-excerpt"><MessageSquareQuote size={16} aria-hidden="true"/><div><small>Cliente{p.excerpt_score ? ' · '+p.excerpt_score+'/5' : ''}</small><span>“{p.excerpt}”</span></div></blockquote>
            : p?.bio && <p className="ts-short-bio">{p.bio}</p>}
          </div>
          <span className="ts-card-cta">{reviews?'Ler avaliações':'Ver perfil'}<ArrowUpRight size={16} aria-hidden="true"/></span>
        </div>
      </Link>
      {(!user || userType==='customer') && user?.id!==t.id &&
        <Link className="ts-quote" to={serviceRequestUrl(t.id,'orcamento',directory?.search ?? new URLSearchParams())}
          state={directory?.serviceOrigin ? {serviceOrigin:directory.serviceOrigin} : undefined}
          aria-label={'Pedir orçamento a '+name}>
          Pedir orçamento
        </Link>}
    </li>;
  })}</>;
}
function Cards({items,reviews=false,performance=false,saved,group}:CardListProps & {saved:DirectoryResults; group:string}) {
  const [pages,setPages]=useState(saved.pages.get(group) ?? 1);
  const batches=Array.from({length:Math.min(pages,Math.ceil(items.length/9))},(_,page)=>items.slice(page*9,(page+1)*9));
  return <>
    <ul className="ts-card-grid">{batches.map((batch,index)=><CardBatch key={index} items={batch} reviews={reviews} performance={performance}/>)}</ul>
    {items.length>pages*9 && <button className="ux-secondary" onClick={()=>{
      saved.pages.set(group,pages+1);
      setPages(pages+1);
    }}>Mostrar mais técnicos</button>}
  </>;
}

type Props = {tab:Exclude<DirectoryTab,'mapa'>; technicians:Tech[]; sort:Ranking; state:string; scope:string; filtered:boolean; saved:DirectoryResults};
export default function TechnicianDiscovery({tab,technicians,sort,state,scope,filtered,saved}:Props) {
  const restore = useDirectoryReturn<HTMLElement>(saved,'cards',technicians.length>0);
  const titles = {destaques:'Técnicos em destaque',regioes:'Técnicos por região',avaliacoes:'Avaliações dos clientes'};
  const descriptions = {
    destaques:'Profissionais que se destacam pela avaliação dos clientes, pelo retorno no chat ou pelo início do serviço.',
    regioes:'Consulte a cobertura de cada profissional. Quem atende o Brasil inteiro aparece em Atendimento nacional.',
    avaliacoes:'Compare a nota e a quantidade de avaliações. Abra o perfil para ler os comentários.',
  };
  const reviewed=technicians.filter(t=>t.reviews_count>0 && t.stars!=null);
  const bestReviews=reviewed.filter(t=>t.stars>=4.5);
  const order=(items:Tech[],criterion:Ranking)=>[...items].sort((a,b)=>compareRanking(a,b,criterion));
  const regional = regions.map(([name,ufs])=>({
    name, items:technicians.filter(t=>t.cobertura_modo!=='brasil' && ufs.some(uf=>(!state || state===uf) && directoryStates(t,state).includes(uf))),
  }));
  const groups = tab==='regioes' ? [
    ...regional, {name:'Atendimento nacional',items:technicians.filter(t=>t.cobertura_modo==='brasil')},
    ...(!state ? [{name:'Região a confirmar',items:technicians.filter(t=>t.cobertura_modo!=='brasil' && !directoryStates(t).length)}] : []),
  ] : tab==='destaques' ? [
    {name:'Melhores avaliações',items:order(bestReviews,'nota').slice(0,3)},
    {name:'Respondem rápido no chat',items:order(technicians.filter(t=>(t.resposta_1h_pct ?? 0)>=80),'resposta').slice(0,3)},
    {name:'Iniciam o serviço rapidamente',items:order(technicians.filter(t=>(t.inicio_24h_pct ?? 0)>=80),'inicio').slice(0,3)},
  ] : [];
  const display=groups.filter(g=>g.items.length);
  const showDirectory=tab==='destaques' && !display.length && technicians.length>0;
  return <section {...restore} className="td-section" aria-labelledby="td-heading">
    <header><h2 id="td-heading">{showDirectory?'Técnicos cadastrados':titles[tab]}</h2><p>{showDirectory?'Confira as especialidades e a região atendida antes de pedir um orçamento.':descriptions[tab]}</p>{scope && <p className="td-scope"><MapPin size={15} aria-hidden="true"/>{scope}</p>}</header>
    {tab==='avaliacoes' ? reviewed.length ? <Cards saved={saved} group="reviews" items={order(reviewed,sort==='padrao'?'nota':sort)} reviews/> :
      <p className="td-empty" role="status">{filtered?'Nenhum técnico com avaliações publicadas corresponde a esses filtros.':'Ainda não há avaliações publicadas para os técnicos.'}</p>
      : display.length ? display.map(({name,items})=><section className="td-group" key={name}><h3>{name}</h3><Cards saved={saved} group={name} items={items} performance={tab==='destaques'}/></section>)
      : (tab==='regioes' || !technicians.length) && <p className="td-empty" role="status">Nenhum técnico localizado para esta seleção.</p>}
    {showDirectory && <Cards saved={saved} group="all" items={technicians}/>}
  </section>;
}
