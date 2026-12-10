import NetworkProfile from './NetworkProfile';
import { RatingStars, scoreLabel, TechnicianRating } from './TechnicianIdentity';
import { useContext, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, MessageSquare, Star, UserRound } from 'lucide-react';
import { DirectoryProfileContext, directoryProfileTarget } from '@/components/maps/DirectoryProfileContext';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { prepareProductPhoto } from '@/lib/productPhoto';
import { publicPhoto } from '@/lib/marketplace';
import type { ReputationRole, Review, ReviewContext, SocialProfile } from '@/types/reputation';
import { StoreHeader, storefrontBio } from './StoreHeader';
import { StorefrontEditor } from './StorefrontEditor';
import './reputation.css';
import './storefront.css';

export const names = {loja:'Loja', tecnico:'Técnico', cliente:'Cliente'};
export const profileUrl = (role: ReputationRole,id: string) => '/perfil/' + role + '/' + id;
export function ratingText(mean: number | null, count: number) {
  return count && mean != null ? scoreLabel(mean) + ' · ' + count + (count===1?' avaliação':' avaliações') : 'Sem avaliações';
}
function useProfile(role: ReputationRole,id: string,offset=0,storefront=false) {
  const { user }=useAuth();
  return useQuery({queryKey:['social-profile',user?.id ?? 'visitante',role,id,offset,storefront],enabled:!!id,staleTime:30000,
    placeholderData:(old,last)=>last?.queryKey[1]===(user?.id ?? 'visitante') && last.queryKey[2]===role && last.queryKey[3]===id ? old : undefined,
    queryFn:async()=>{
    const res=storefront ? await supabase.rpc('storefront_profile',{p_id:id,p_offset:offset}) : await supabase.rpc('social_profile',{p_role:role,p_id:id,p_offset:offset});
    if(res.error) throw res.error;
    return res.data;
  }});
}
export function ProfileLink({role,id,mean,count}:{role:ReputationRole;id:string;mean?:number|null;count?:number}) {
  const directory = useContext(DirectoryProfileContext);
  const target = role === 'tecnico' && directory ? directoryProfileTarget(id, directory) : {to: profileUrl(role, id)};
  return <Link className="rep-link" {...target}><Star size={15} aria-hidden="true"/>
    {count==null?'Ver perfil e avaliações':ratingText(mean ?? null,count)}<ChevronRight size={14}/></Link>;
}
export function Counterparty({role,id,compact=false}:{role:ReputationRole;id:string;compact?:boolean}) {
  const profile=useProfile(role,id);
  const location=useLocation();
  if(compact){
    const p=profile.data;
    if(!p && role==='cliente')return null;
    const note=p?.count && p.mean!=null?'★ '+scoreLabel(p.mean)+' ('+p.count+')':'';
    return <Link className="im-profile-link" to={profileUrl(role,id)} state={{fromService:location.pathname+location.search}}
      aria-label={'Ver perfil e avaliações'+(note?' · '+note:'')}>{note && note+' · '}Ver perfil</Link>;
  }
  if(role==='cliente'){
    const p=profile.data;
    if(profile.isPending) return <small role="status">Carregando perfil do cliente…</small>;
    if(profile.isError) return <button type="button" className="ux-link" onClick={()=>void profile.refetch()}>Recarregar perfil do cliente</button>;
    if(!p)return <small>Perfil do cliente indisponível para esta conta.</small>;
    const comment=p.rows.find(r=>r.body?.trim());
    return <Link className="np-client-reference" to={profileUrl(role,id)} state={{fromService:location.pathname+location.search}}>
      <strong>{p.name || 'Cliente'}</strong><TechnicianRating mean={p.mean} count={p.count}/>
      {comment && <span className="np-comment">“{comment.body}”</span>}
      <span className="np-client-link">Ver perfil e avaliações do cliente <ChevronRight size={15}/></span>
    </Link>;
  }
  return <ProfileLink role={role} id={id} mean={profile.data?.mean} count={profile.data?.count}/>;
}
function feedback(error: unknown) {
  return typeof error==='object' && error && 'message' in error && typeof error.message==='string' ? error.message : 'Não foi possível salvar. Tente novamente.';
}
const stamp=(date:string)=>new Date(date).toLocaleDateString('pt-BR');
export function ReviewForm({context,id,showUnavailable=false}:{context:ReviewContext;id:string;showUnavailable?:boolean}) {
  const {user}=useAuth();
  const cache=useQueryClient();
  const [score,setScore]=useState(0),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const query=useQuery({queryKey:['review-order',user?.id,context,id],enabled:!!user,queryFn:async()=>{
    const res=await supabase.rpc('review_order',{p_context:context,p_id:id});
    if(res.error) throw res.error;return res.data;
  }});
  if(query.isError) return <button className="ux-link" onClick={()=>void query.refetch()}>Recarregar avaliação</button>;
  const info=query.data;
  if(query.isPending && showUnavailable) return <p role="status">Consultando avaliação…</p>;
  if(!info || (!info.eligible && !info.mine)) return showUnavailable ? <p role="status">Este atendimento não está disponível para avaliação.</p> : null;
  const subject={loja:'a loja',tecnico:'o técnico',cliente:'o cliente'}[info.role];
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); if(busy || !score) return;
    const body=String(new FormData(e.currentTarget).get('comentario') ?? '');
    setBusy(true);setMessage('');
    try {
      const res=await supabase.rpc('review_submit',{p_context:context,p_id:id,p_score:score,p_body:body});
      if(res.error) throw res.error;
      await Promise.all([query.refetch(),cache.invalidateQueries({queryKey:['social-profile']}),cache.invalidateQueries({queryKey:['order-technician-options']}),cache.invalidateQueries({queryKey:['technician-card-previews']})]);
    } catch(err){setMessage(feedback(err));} finally{setBusy(false);}
  }
  return <section className="rep-compose">
    <h3>{info.mine?'Sua avaliação':'Como foi sua experiência com '+subject+'?'}</h3>
    {info.sandbox && <p>Pedido de teste. Esta avaliação fica no pedido de teste e não entra na reputação do perfil.</p>}
    {info.mine?<><p><strong>{info.mine.score} de 5 estrelas</strong>{info.mine.hidden?' · Removida da exibição após análise.':''}</p><p>{info.mine.body}</p></>:
      <form onSubmit={save}><fieldset><legend>Escolha de uma a cinco estrelas</legend>
      <div className="rep-stars">{[1,2,3,4,5].map(n=><label key={n} data-on={n<=score}>
        <input type="radio" name="estrelas" required value={n} checked={score===n} onChange={()=>setScore(n)}/>
        <Star aria-hidden="true"/><span className="sr-only">{n} {n===1?'estrela':'estrelas'}</span></label>)}</div></fieldset>
      <label>Comentário <small>(opcional)</small><textarea name="comentario" maxLength={1200} rows={3} placeholder="Conte como foi a comunicação, o combinado e a entrega."/></label>
      <small>Relate sua experiência. Preserve telefones, documentos e dados financeiros das pessoas.</small>
      <button className="ux-primary" disabled={!score || busy}>{busy?'Salvando…':'Enviar avaliação'}</button></form>}
    {message && <p role="alert">{message}</p>}
  </section>;
}
function ReviewEntry({review,owner,onChange}:{review:Review;owner:boolean;onChange:()=>Promise<unknown>}) {
  const {user}=useAuth();
  const [action,setAction]=useState<'reply'|'report'|null>(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy) return;
    const value=String(new FormData(e.currentTarget).get('texto')||'').trim();
    setBusy(true);
    try{
      const {error}=await supabase.rpc('review_response',{p_review:review.id,p_text:value,p_report:action==='report'});
      if(error)throw error;
      setMsg(action==='report'?'Denúncia registrada para análise.':'Resposta publicada.');setAction(null);await onChange();
    }catch(err){setMsg(feedback(err));}finally{setBusy(false);}
  }
  return <article className="rep-entry"><div><strong>{review.author_role}{review.mine?' · você':''}</strong><time dateTime={review.created_at}>{stamp(review.created_at)}</time></div>
    <span className="rep-score" role="img" aria-label={review.score+' de 5 estrelas'}><RatingStars score={review.score}/></span>
    <small>{review.context==='servico'?'Atendimento registrado':'Compra registrada'}</small>
    {review.body && <p>{review.body}</p>}{review.reply && <blockquote><strong>Resposta do perfil</strong><p>{review.reply}</p></blockquote>}
    {user && <div className="rep-tools">{owner && <button type="button" onClick={()=>setAction('reply')}>{review.reply?'Editar resposta':'Responder'}</button>}
      <button type="button" onClick={()=>setAction('report')}>Denunciar</button></div>}
    {action && <form onSubmit={submit}><label>{action==='reply'?'Sua resposta':'Motivo da denúncia'}<textarea key={action} name="texto" defaultValue={action==='reply'?review.reply || '':''} required maxLength={1200}/></label>
      <div className="rep-tools"><button disabled={busy}>Enviar</button><button type="button" onClick={()=>setAction(null)}>Cancelar</button></div></form>}
    {msg && <p role="status">{msg}</p>}
  </article>;
}
function ProfileEditor({profile,role,refresh,expanded=false}:{profile:SocialProfile;role:ReputationRole;expanded?:boolean;refresh:()=>Promise<unknown>}) {
  const [msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;
    const data=new FormData(e.currentTarget);
    const file=data.get('foto');setBusy(true);setMsg('');
    try {
      const photo=file instanceof File && file.size ? await prepareProductPhoto(file,240) : data.has('limpar')?'':null;
      const {error}=await supabase.rpc('social_save',{p_role:role,p_bio:String(data.get('bio')||''),p_photo:photo});
      if(error)throw error;await refresh();setMsg('Apresentação atualizada.');
    } catch(err){setMsg(feedback(err));}finally{setBusy(false);}
  }
  const form=<form onSubmit={save}>
    <label>Apresentação<textarea name="bio" aria-label="Apresentação" maxLength={320} defaultValue={profile.bio || ''} rows={3}/></label>
    <label>Foto de apresentação<input type="file" name="foto" accept="image/jpeg,image/png,image/webp"/></label>
    <label><input type="checkbox" name="limpar"/> Restaurar imagem padrão</label>
    <button className="ux-secondary" disabled={busy}>{busy?'Salvando…':'Salvar apresentação'}</button>
    {msg && <p role="status">{msg}</p>}</form>;
  if(expanded) return <div className="rep-editor">{form}</div>;
  return <details className="rep-editor"><summary>{role==='tecnico'?'Editar foto e apresentação':'Editar minha apresentação'}</summary>{form}</details>;
}
export function SocialCard({role,id,compact=false}:{role:ReputationRole;id:string;compact?:boolean}) {
  const {user}=useAuth();
  const cache=useQueryClient();
  const [offset,setOffset]=useState(0);
  const query=useProfile(role,id,compact?0:offset,role==='loja');
  const p=query.data;
  const refresh=()=>Promise.all([cache.invalidateQueries({queryKey:['social-profile']}),cache.invalidateQueries({queryKey:['technician-card-previews']})]);
  if(query.isPending) return <p className="rep-state" role="status">Carregando perfil…</p>;
  if(query.isError) return <button className="ux-link" onClick={()=>void query.refetch()}>Tentar carregar o perfil novamente</button>;
  if(!p) return <p className="rep-state">Perfil indisponível para esta conta.</p>;
  const owner=user?.id===id;
  const heading=compact?'h2':'h1'; const Title=heading;
  const bio=role==='loja'?storefrontBio(p):p.bio || p.about;
  const reviewFeed=<>
      {!p.count && <p>A primeira avaliação aparece aqui depois de uma experiência registrada.</p>}
      {p.rows.map(r=><ReviewEntry key={r.id} review={r} owner={owner} onChange={refresh}/>)}
      {(offset>0 || offset+15<p.count) && <div className="rep-tools"><button disabled={!offset || query.isPlaceholderData} onClick={()=>setOffset(offset-15)}>Anteriores</button>
      <button disabled={offset+15>=p.count || query.isPlaceholderData} onClick={()=>setOffset(offset+15)}>Próximas</button></div>}
    </>;
  if(role!=='loja' && !compact) return <NetworkProfile role={role} id={id} profile={p} owner={owner} refresh={refresh}
    editor={owner && <ProfileEditor role={role} profile={p} refresh={refresh} expanded/>} reviews={reviewFeed}/>;
  return <section className="rep-profile" data-role={role}>{role==='loja'?<StoreHeader profile={p} compact={compact}/>:<header>
    {publicPhoto(p.image)?<img alt="" src={p.image!}/>:<span className="rep-avatar" aria-hidden="true">{p.name?.trim().slice(0,1) || <UserRound/>}</span>}
    <div><small>{names[role]} no Instalei</small><Title>{p.name || names[role]}</Title>
    <p>{[p.city,p.state].filter(Boolean).join(' / ')}{(p.city || p.state) && ' · '}Desde {new Date(p.since).getFullYear()}</p></div></header>}
    <div className="rep-content"><p className="rep-total"><Star size={18} aria-hidden="true"/>{ratingText(p.mean,p.count)}</p>
    {bio && <p>{bio}</p>}
    {!!p.skills?.length && <p>{p.skills.join(' · ')}</p>}
    {role==='cliente' && <small>Visível para você e para os profissionais e lojas com quem tem um chamado ou pedido.</small>}
    {owner && role==='loja' && <StorefrontEditor profile={p} refresh={refresh}/>}
    {compact && owner && role!=='loja' && <ProfileEditor role={role} profile={p} refresh={refresh}/>}
    {compact ? <><Link className="rep-link" to={profileUrl(role,id)}>Ver perfil e comentários <ChevronRight size={15}/></Link>
      {p.rows[0]?.body && <blockquote>{p.rows[0].body}</blockquote>}</>:<>
      {role==='loja' && <Link className="ux-primary" to={'/marketplace?loja='+id}>Ver produtos da loja</Link>}
      {owner && role!=='loja' && <ProfileEditor role={role} profile={p} refresh={refresh}/>}
      {role==='loja' && p.oferece_assistencia && <Link className="ux-secondary" to={profileUrl('tecnico',id)}>Conhecer a assistência técnica da loja</Link>}
      <h2 id="avaliacoes" style={{scrollMarginTop:96}}><MessageSquare size={19}/> Avaliações</h2>
      {reviewFeed}
    </>}</div></section>;
}
