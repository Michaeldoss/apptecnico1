import { useState, type KeyboardEvent, type ReactNode } from 'react';
import ProfilePosts from "./ProfilePosts";
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { BadgeCheck, BriefcaseBusiness, CalendarDays, ChevronRight, MapPin, ShieldCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { serviceRequestUrl } from '@/lib/directory-visit';
import { coverageText } from '@/lib/service-coverage';
import { publicPhoto } from '@/lib/marketplace';
import type { SocialProfile } from '@/types/reputation';
import { coverPhoto, skillLabel, TechnicianAvatar, TechnicianRating, useTechnicianPreviews } from './TechnicianIdentity';
import { MemberInfo } from '@/components/assistance/TeamMembers';
import '@/components/assistance/service-team.css';
import TrainingList from './TrainingList';

type Props={role:'tecnico'|'cliente';id:string;profile:SocialProfile;owner:boolean;editor:ReactNode;reviews:ReactNode;refresh:()=>Promise<unknown>};
const titles={equipe:'Equipe',sobre:'Sobre',atendimento:'Atendimento',formacao:'Formação',verificacoes:'Verificações',avaliacoes:'Avaliações',editar:'Editar apresentação'};
type Tab=keyof typeof titles;

export default function NetworkProfile({role,id,profile:p,owner,editor,reviews,refresh}:Props) {
  const tech=role==='tecnico';
  const preview=useTechnicianPreviews(tech?[id]:[]);
  const detail=preview.data?.get(id);
  const area=useQuery({queryKey:['service-coverage',id],enabled:tech,queryFn:async()=>{
    const {data,error}=await supabase.from('cobertura_tecnicos').select('cobertura_modo,cobertura_estados,cobertura_raio_km').eq('tecnico_id',id).maybeSingle();
    if(error) throw error;
    return data;
  }});
  const location=useLocation();
  const navigate=useNavigate();
  const [params,setParams]=useSearchParams();
  const tabs:Tab[]=tech?['sobre','atendimento','formacao','verificacoes','avaliacoes']:['sobre','verificacoes','avaliacoes'];
  const company=Array.isArray(p.equipe);
  if(company)tabs.splice(2,0,'equipe');
  if(owner)tabs.push('editar');
  const requested=params.get('aba') || location.hash.slice(1).replace('editar-apresentacao','editar');
  const tab=tabs.find(t=>t===requested) ?? 'sobre';
  function select(next:Tab) {
    const query=new URLSearchParams(params);query.set('aba',next);
    setParams(query,{replace:true,preventScrollReset:true,state:location.state});
  }
  function keyboard(e:KeyboardEvent<HTMLButtonElement>,idx:number) {
    const nextIndex=({'ArrowRight':(idx+1)%tabs.length,'ArrowLeft':(idx-1+tabs.length)%tabs.length,Home:0,End:tabs.length-1})[e.key];
    if(nextIndex===undefined)return;
    e.preventDefault();select(tabs[nextIndex]);document.getElementById('np-tab-'+tabs[nextIndex])?.focus({preventScroll:true});
  }
  const skills=p.skills ?? [],name=p.name || (tech?'Técnico':'Cliente');
  const city=[p.city,p.state].filter(Boolean).join(' / ');
  const since=p.since && new Date(p.since);
  const counts=(tech?detail?.ratings:p.distribution) ?? [];
  const count=counts.reduce((sum,n)=>sum+n,0);
  const mean=count ? counts.reduce((sum,n,i)=>sum+n*(i+1),0)/count : p.mean;
  const rating=<TechnicianRating mean={mean} count={counts.length===5?count:p.count}/>;
  const [showAll,setShowAll]=useState(false);
  const fields=[['Nome',!!p.name?.trim()],['Foto',publicPhoto(p.image)],['Apresentação',!!(p.bio || p.about)?.trim()],['Cidade e estado',!!p.city && !!p.state],...(tech?[['Especialidades',skills.length>0]]:[])] as [string,boolean][];
  const filled=fields.filter(([,ok])=>ok).length;
  const verified=p.checks?.identity===true;
  const returnPath=location.state?.fromService;
  const back=typeof returnPath==='string' && /^\/tecnico\/(servicos|mensagens|ordens-servico|agenda)(\?|$)/.test(returnPath)?returnPath:null;
  const checks=[[company?'Identidade da empresa':'Identidade do titular',verified],...(tech && !company?[['Certificado ou comprovante de atividade',p.checks?.qualification],['Registro profissional',p.checks?.registration]]:[])] as [string,boolean][];
  function panel(t:Tab,content:ReactNode){return <section className="np-panel" id={'np-panel-'+t} role="tabpanel" aria-labelledby={'np-tab-'+t} tabIndex={0} hidden={tab!==t}>{content}</section>;}
  return <>
    {tech && location.state?.fromDirectory && <button className="np-return ux-link" onClick={()=>navigate(-1)}>← Voltar à busca</button>}
    {back && <Link className="np-return ux-link" to={back}>{back.startsWith('/tecnico/mensagens')?'Voltar à conversa':'Voltar ao atendimento'}</Link>}
    <article className="ts-profile">
      <header><div className="ts-profile-cover" aria-hidden="true"><img src={tech?coverPhoto(id,skills):'/fotografia/oficina.webp'} alt=""/></div>
        <div className="ts-head"><TechnicianAvatar name={name} photo={p.image}/>
          <div className="ts-title"><h1>{name}{verified && <BadgeCheck size={24} aria-label="Identidade conferida"/>}</h1>
            <p>{company?'Assistência técnica empresarial':tech?(skills[0]?skillLabel(skills[0]):'Assistência técnica'):(p.company || 'Cliente no Instalei')}{city && ' · '+city}</p>
            <button type="button" className="ts-rating-link" onClick={()=>select('avaliacoes')} aria-label="Ver avaliações">{rating}</button></div>
          {owner ? <button type="button" className="ux-secondary ts-action" onClick={()=>select('editar')}>Editar apresentação</button>
            : tech && <Link className="ux-primary ts-action" to={serviceRequestUrl(id,'orcamento',params)} state={location.state?.serviceOrigin ? {serviceOrigin: location.state.serviceOrigin} : undefined}>Pedir orçamento<ChevronRight size={16}/></Link>}
        </div></header>
      <div className="ts-profile-nav" role="tablist" aria-label="Neste perfil">{tabs.map((t,i)=><button type="button" role="tab" id={'np-tab-'+t}
        key={t} aria-selected={tab===t} tabIndex={tab===t?0:-1} aria-controls={'np-panel-'+t} onClick={()=>select(t)} onKeyDown={e=>keyboard(e,i)}>{titles[t]}</button>)}</div>
      {panel('sobre',<><h2>{company?'Sobre a assistência':tech?'Sobre o técnico':'Sobre o cliente'}</h2>
        {p.bio || p.about ? <p className="ts-bio">{p.bio || p.about}</p>:<p>{company?'A empresa':tech?'O técnico':'O cliente'} ainda não publicou uma apresentação.</p>}
        <ul className="ts-facts">
          {since && Number.isFinite(since.getTime()) && <li><CalendarDays size={16}/>No Instalei desde {since.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</li>}
          {city && <li><MapPin size={16}/>{city}</li>}
          {tech && detail?.experience>0 && <li><BriefcaseBusiness size={16}/>{detail.experience} {detail.experience===1?'ano':'anos'} de experiência</li>}
          {p.completed!=null && <li><BriefcaseBusiness size={16}/>{p.completed} {p.completed===1?'atendimento concluído':'atendimentos concluídos'} no Instalei</li>}
          {verified && <li><ShieldCheck size={16}/>Identidade conferida pelo Instalei</li>}
        </ul>
        {tech && <ProfilePosts key={id} id={id} owner={owner}/>}
        {tech && detail?.excerpt && <button type="button" className="np-review" onClick={()=>select('avaliacoes')}>
          <strong>Avaliação de cliente {detail.excerpt_score ? '· '+detail.excerpt_score+'/5' : ''}</strong>
          <span>“{detail.excerpt}”</span><b>Ler avaliações →</b>
        </button>}
        <div className="np-progress"><strong>{filled===fields.length?'Apresentação completa':'Preenchimento da apresentação'}</strong>
          <span>{filled} de {fields.length} itens</span><progress value={filled} max={fields.length} aria-label="Preenchimento da apresentação"/>
          <small>{fields.map(([label])=>label).join(' · ')}</small></div>
        {!tech && <p className="np-private">Visível para o titular e para quem tem um chamado ou pedido com este cliente.</p>}</>)}
      {tech && panel('atendimento',<><h2>Atendimento e especialidades</h2>
        {city && <p className="ts-fact"><MapPin size={16}/>Base em {city}</p>}
        {area.isPending?<p>Carregando cobertura…</p>:area.isError?<button className="ux-link" onClick={()=>void area.refetch()}>Carregar região de atendimento</button>:
          <p>{area.data?coverageText(area.data):'Área de atendimento ainda não informada.'}</p>}
        {skills.length>0 ? <><ul className="ts-skills">{(showAll?skills:skills.slice(0,8)).map(s=><li key={s}>{skillLabel(s)}</li>)}</ul>
        {skills.length>8 && <button className="ux-link" aria-expanded={showAll} onClick={()=>setShowAll(!showAll)}>{showAll?'Mostrar menos':'Ver todas as especialidades'}</button>}</>:<p>Especialidades ainda não informadas.</p>}</>)}
      {company && panel('equipe',<><h2>Equipe da assistência</h2>{p.equipe!.length ? <ul className="sa-public-team">
        {p.equipe!.map((member,index)=><li key={index}><MemberInfo member={member}/></li>)}</ul> : <p>A empresa informa o responsável no chamado.</p>}</>)}
      {tech && panel('formacao',<TrainingList items={p.training ?? []} owner={owner} refresh={refresh}/>)}
      {panel('verificacoes',<><h2>Verificações do perfil</h2><ul className="np-checks">{checks.map(([label,checked])=><li key={label}>
        <span>{label}</span><strong data-checked={!!checked}>{checked?'Conferido pelo Instalei':'Sem confirmação'}</strong></li>)}</ul>
        {owner && <Link className="ux-link" to={company?'/loja/profile':tech?'/tecnico/perfil':'/cliente/perfil'}>Gerenciar comprovantes no meu cadastro</Link>}</>)}
      {panel('avaliacoes',<><h2>Avaliações {tech?'dos clientes':'recebidas'}</h2>
        <div className="ts-reviews-layout"><div className="ts-review-summary">{rating}
          {count>0 && <ul aria-label="Distribuição das avaliações">{[5,4,3,2,1].map(value=><li key={value} aria-label={value+' estrelas: '+counts[value-1]+' avaliações'}>
            <span>{value} ★</span><span className="ts-meter"><i style={{width:100*counts[value-1]/count+'%'}}/></span><span>{counts[value-1]}</span></li>)}</ul>}
        </div><div className="ts-review-feed">{reviews}</div></div></>)}
      {owner && panel('editar',editor)}
    </article>
  </>;
}
