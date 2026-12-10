import { useState, type KeyboardEvent, type ReactNode } from 'react';
import ProfilePosts from "./ProfilePosts";
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { BadgeCheck, ChevronRight, Pencil } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { serviceRequestUrl } from '@/lib/directory-visit';
import { coverageText } from '@/lib/service-coverage';
import { publicPhoto } from '@/lib/marketplace';
import type { SocialProfile } from '@/types/reputation';
import { skillLabel, TechnicianAvatar, TechnicianRating, useTechnicianPreviews } from './TechnicianIdentity';
import { MemberInfo } from '@/components/assistance/TeamMembers';
import '@/components/assistance/service-team.css';
import TrainingList from './TrainingList';

type Props={role:'tecnico'|'cliente';id:string;profile:SocialProfile;owner:boolean;editor:ReactNode;reviews:ReactNode;refresh:()=>Promise<unknown>};
const titles={sobre:'Perfil',equipe:'Equipe',verificacoes:'Credenciais',avaliacoes:'Avaliações'};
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
  const company=tech && Array.isArray(p.equipe);
  const tabs:Tab[]=company?['sobre','equipe','verificacoes','avaliacoes']:['sobre','verificacoes','avaliacoes'];
  const requested=params.get('aba') || location.hash.slice(1).replace('editar-apresentacao','editar');
  const editing=owner && requested==='editar';
  const tab=requested==='formacao' && tech ? 'verificacoes' : tabs.find(t=>t===requested) ?? 'sobre';
  function select(next:Tab|'editar') {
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
  const total=counts.length===5 ? count : p.count;
  const rating=<TechnicianRating mean={mean} count={total}/>;
  const [showAll,setShowAll]=useState(requested==='atendimento');
  const fields=[['Nome',!!p.name?.trim()],['Foto',publicPhoto(p.image)],['Apresentação',!!(p.bio || p.about)?.trim()],['Cidade e estado',!!p.city && !!p.state],...(tech?[['Especialidades',skills.length>0]]:[])] as [string,boolean][];
  const missing=fields.filter(([,ok])=>!ok).map(([label])=>label);
  const verified=p.checks?.identity===true;
  const returnPath=location.state?.fromService;
  const back=typeof returnPath==='string' && /^\/(tecnico|cliente)\/(servicos|mensagens|ordens-servico|agenda)(\?|$)/.test(returnPath)?returnPath:null;
  const checks=[[company?'Identidade da empresa':'Identidade do titular',verified],...(tech && !company?[['Certificado ou comprovante de atividade',p.checks?.qualification],['Registro profissional',p.checks?.registration]]:[])] as [string,boolean][];
  function panel(t:Tab,content:ReactNode){return <section className="np-panel" id={'np-panel-'+t} role="tabpanel" aria-labelledby={'np-tab-'+t} tabIndex={0} hidden={editing || tab!==t}>{content}</section>;}
  return <>
    {tech && location.state?.fromDirectory && <button className="np-return ux-link" onClick={()=>navigate(-1)}>← Voltar à busca</button>}
    {back && <Link className="np-return ux-link" to={back}>{back.includes('/mensagens')?'Voltar à conversa':'Voltar ao atendimento'}</Link>}
    <article className="ts-profile" data-company={company}>
      <header className="ts-head">
        <TechnicianAvatar name={name} photo={p.image}/>
        <div className="ts-title">
          <p>{[company?'Assistência técnica':tech?'Técnico':p.company || 'Cliente', city].filter(Boolean).join(' · ')}</p>
          <h1>{name}{verified && <BadgeCheck size={21} role="img" aria-label="Identidade conferida pelo Instalei"/>}</h1>
          <div className="ts-summary">
            {total>0
              ? <button type="button" className="ts-rating-link" onClick={()=>select('avaliacoes')}>{rating}</button>
              : <span>Sem avaliações</span>}
            {p.completed!=null && p.completed>0 && <span>{p.completed} {p.completed===1?'serviço concluído':'serviços concluídos'}</span>}
          </div>
        </div>
        {owner ? <button type="button" className="ux-secondary ts-action" aria-expanded={editing}
          aria-controls="np-editor" onClick={()=>select(editing?'sobre':'editar')}>
          {!editing && <Pencil size={15} aria-hidden="true"/>}{editing?'Voltar ao perfil':'Editar apresentação'}
        </button> : tech && <Link className="ux-primary ts-action" to={serviceRequestUrl(id,'orcamento',params)}
          state={location.state?.serviceOrigin ? {serviceOrigin: location.state.serviceOrigin} : undefined}>
          Pedir orçamento<ChevronRight size={16} aria-hidden="true"/>
        </Link>}
      </header>
      {owner && <section id="np-editor" className="np-panel" hidden={!editing} aria-labelledby="np-editor-title">
        <h2 id="np-editor-title">Foto e apresentação</h2>
        {editor}
        {missing.length>0 && <p className="np-private">Complete o perfil com {missing.join(', ').toLocaleLowerCase('pt-BR')}.</p>}
      </section>}
      <div className="ts-profile-nav" hidden={editing} role="tablist" aria-label="Neste perfil">
        {tabs.map((t,i)=><button type="button" role="tab" id={'np-tab-'+t}
          key={t} aria-selected={tab===t} tabIndex={tab===t?0:-1} aria-controls={'np-panel-'+t}
          onClick={()=>select(t)} onKeyDown={e=>keyboard(e,i)}>{titles[t]}</button>)}
      </div>
      {panel('sobre',<>
        <div className="np-overview">
          <div>
            <h2>{company?'Sobre a assistência':tech?'Sobre o técnico':'Sobre o cliente'}</h2>
            {p.bio || p.about ? <p className="ts-bio">{p.bio || p.about}</p> :
              owner ? <p>{tech?'Descreva os equipamentos que atende e os serviços que realiza.':'Conte um pouco sobre você.'}</p> :
              <p>{company?'A empresa':tech?'O técnico':'O cliente'} ainda não publicou uma apresentação.</p>}
            {tech && skills.length>0 && <div className="np-equipment">
              <h3>Especialidades</h3>
              <ul className="ts-skills">{(showAll?skills:skills.slice(0,6)).map(s=><li key={s}>{skillLabel(s)}</li>)}</ul>
              {skills.length>6 && <button type="button" className="ux-link" aria-expanded={showAll} onClick={()=>setShowAll(!showAll)}>
                {showAll?'Mostrar menos':'Ver todas as especialidades'}</button>}
            </div>}
          </div>
          <dl className="np-facts">
            {tech && <div><dt>Cobertura</dt><dd>{area.isPending?'Carregando…':area.isError?
              <button type="button" className="ux-link" onClick={()=>void area.refetch()}>Tentar novamente</button>:
              area.data?coverageText(area.data):'Não informada'}</dd></div>}
            {tech && detail?.experience!=null && detail.experience>0 && <div><dt>Experiência</dt><dd>{detail.experience} {detail.experience===1?'ano':'anos'}</dd></div>}
            {company && !!p.equipe?.length && <div><dt>Equipe</dt><dd><button type="button" className="ux-link" onClick={()=>select('equipe')}>
              {p.equipe.length} {p.equipe.length===1?'integrante':'integrantes'}</button></dd></div>}
            {since && Number.isFinite(since.getTime()) && <div><dt>No Instalei desde</dt>
              <dd>{since.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</dd></div>}
            {verified && <div><dt>Identidade</dt><dd>Conferida pelo Instalei</dd></div>}
          </dl>
        </div>
        {tech && <ProfilePosts key={id} id={id} owner={owner}/>}
        {tech && detail?.excerpt && <button type="button" className="np-review" onClick={()=>select('avaliacoes')}>
          <strong>Avaliação de cliente {detail.excerpt_score ? '· '+detail.excerpt_score+'/5' : ''}</strong>
          <span>“{detail.excerpt}”</span><b>Ler avaliações →</b>
        </button>}
        {!tech && <p className="np-private">Visível para o titular e para quem tem um chamado ou pedido com este cliente.</p>}</>)}
      {company && panel('equipe',<><h2>Equipe da assistência</h2>{p.equipe!.length ? <ul className="sa-public-team">
        {p.equipe!.map((member,index)=><li key={index}><MemberInfo member={member}/></li>)}</ul> : <p>A empresa informa o responsável no chamado.</p>}</>)}
      {panel('verificacoes',<><h2>Verificações do perfil</h2><ul className="np-checks">{checks.map(([label,checked])=><li key={label}>
        <span>{label}</span><strong data-checked={!!checked}>{checked?'Conferido pelo Instalei':'Sem confirmação'}</strong></li>)}</ul>
        {owner && <Link className="ux-link" to={company?'/loja/profile':tech?'/tecnico/perfil':'/cliente/perfil'}>Gerenciar comprovantes no meu cadastro</Link>}
        {tech && <TrainingList items={p.training ?? []} owner={owner} refresh={refresh}/>}</>)}
      {panel('avaliacoes',<><h2>Avaliações {tech?'dos clientes':'recebidas'}</h2>
        <div className="ts-reviews-layout"><div className="ts-review-summary">{rating}
          {count>0 && <ul aria-label="Distribuição das avaliações">{[5,4,3,2,1].map(value=><li key={value} aria-label={value+' estrelas: '+counts[value-1]+' avaliações'}>
            <span>{value} ★</span><span className="ts-meter"><i style={{width:100*counts[value-1]/count+'%'}}/></span><span>{counts[value-1]}</span></li>)}</ul>}
        </div><div className="ts-review-feed">{reviews}</div></div></>)}
    </article>
  </>;
}
