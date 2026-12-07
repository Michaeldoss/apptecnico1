import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock3, MapPin, Star, Wrench } from 'lucide-react';
import type { loadOrderTechnicians } from '@/components/service-orders/OrderTechnician';
import { profileUrl, ratingText } from '@/components/reputation/Reputation';
import { coverageText } from '@/lib/service-coverage';
import { compareRanking, performanceLabels, type Ranking } from '@/lib/technician-ranking';
import { equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { serviceTypeLabels } from '@/types/technician';

type Tech = Awaited<ReturnType<typeof loadOrderTechnicians>>[number];
export type DirectoryTab = 'destaques' | 'regioes' | 'avaliacoes' | 'mapa';
const regions = [
  ['Norte',['AC','AP','AM','PA','RO','RR','TO']],
  ['Nordeste',['AL','BA','CE','MA','PB','PE','PI','RN','SE']],
  ['Centro-Oeste',['DF','GO','MT','MS']],
  ['Sudeste',['ES','MG','RJ','SP']],
  ['Sul',['PR','RS','SC']],
] as const;

export function directoryStates(t:Tech):readonly string[] {
  return t.cobertura_modo==='estados' ? t.cobertura_estados ?? [] : t.estado ? [t.estado.trim().toUpperCase()] : [];
}

function Cards({items,reviews=false,performance=false}:{items:Tech[];reviews?:boolean;performance?:boolean}) {
  const [limit,setLimit] = useState(9);
  return <>
    <ul className="td-people">{items.slice(0,limit).map(t=>{
      const url=profileUrl('tecnico',t.id);
      const skill=t.especialidades?.[0];
      return <li key={t.id}>
        <div className="td-person-title">{t.foto_perfil_url && /^https?:\/\//.test(t.foto_perfil_url)
          ? <img src={t.foto_perfil_url} alt="" loading="lazy"/> : <span className="td-monogram" aria-hidden="true">{t.nome?.trim().slice(0,1) || <Wrench size={18}/>}</span>}
          <div><Link to={url} className="td-name">{t.nome || 'Técnico'}</Link>
          {skill && <p>{equipmentTypeLabels[skill as EquipmentType] ?? serviceTypeLabels[skill] ?? skill}</p>}</div></div>
        <p><MapPin size={15} aria-hidden="true"/>{[t.cidade,t.estado].filter(Boolean).join(' / ') || 'Base não informada'}</p>
        <p>{coverageText(t)}</p>
        {performance && performanceLabels(t).map(line=><p key={line}><Clock3 size={15} aria-hidden="true"/>{line}</p>)}
        <Link className="td-profile-link" to={url+(reviews?'#avaliacoes':'')} aria-label={(reviews?'Ler avaliações de ':'Ver perfil de ')+(t.nome || 'técnico')}>
          {t.reviews_count>0 && t.stars!=null ? <><Star size={15} aria-hidden="true"/>{ratingText(t.stars,t.reviews_count)}</> : 'Ver perfil'}<ArrowUpRight size={15} aria-hidden="true"/>
        </Link>
      </li>;
    })}</ul>
    {items.length>limit && <button className="ux-secondary" onClick={()=>setLimit(n=>n+9)}>Mostrar mais técnicos</button>}
  </>;
}

type Props = {tab:Exclude<DirectoryTab,'mapa'>; technicians:Tech[]; sort:Ranking; state:string; scope:string; filtered:boolean};
export default function TechnicianDiscovery({tab,technicians,sort,state,scope,filtered}:Props) {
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
    name, items:technicians.filter(t=>t.cobertura_modo!=='brasil' && ufs.some(uf=>(!state || state===uf) && directoryStates(t).includes(uf))),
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
  return <section className="td-section" aria-labelledby="td-heading">
    <header><h2 id="td-heading">{titles[tab]}</h2><p>{descriptions[tab]}</p>{scope && <p className="td-scope"><MapPin size={15} aria-hidden="true"/>{scope}</p>}</header>
    {tab==='avaliacoes' ? reviewed.length ? <Cards items={order(reviewed,sort==='padrao'?'nota':sort)} reviews/> :
      <p className="td-empty" role="status">{filtered?'Nenhum técnico com avaliações publicadas corresponde a esses filtros.':'Ainda não há avaliações publicadas para os técnicos.'}</p>
      : display.length ? display.map(({name,items})=><section className="td-group" key={name}><h3>{name}</h3><Cards items={items} performance={tab==='destaques'}/></section>)
      : <p className="td-empty" role="status">{tab==='regioes'?'Nenhum técnico localizado para esta seleção.':
        'Ainda não há histórico suficiente para destacar profissionais nesta seleção.'}</p>}
    {tab==='destaques' && !display.length && technicians.length>0 && <section className="td-group"><h3>Conheça os técnicos cadastrados</h3><Cards items={technicians.slice(0,6)}/></section>}
  </section>;
}
