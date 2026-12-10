import {useState,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {Heart,MessageCircle} from 'lucide-react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/integrations/supabase/client';
import type {Post} from '@/types/community';
const papeis:Record<string,string>={tecnico:'Técnico',loja:'Loja',cliente:'Cliente'};
export function Autor({post}:{post:Post}) {
  const {user}=useAuth();
  const photo=useQuery({queryKey:['cm-author-photo',post.papel,post.autor,user?.id],staleTime:300000,queryFn:async()=>{
    const r=await supabase.rpc('social_profile',{p_role:post.papel,p_id:post.autor,p_offset:0});
    if(r.error)throw r.error;
    return r.data?.image||null;
  }});
  return <header className="cm-author"><span aria-hidden="true">{photo.data?<img src={photo.data} alt=""/>:post.nome.slice(0,1)}</span><div>
    {post.papel==='cliente'? <strong>{post.nome}</strong> : <Link to={'/perfil/'+post.papel+'/'+post.autor}>{post.nome}</Link>}
    <small>{papeis[post.papel]} · {new Date(post.criado).toLocaleDateString('pt-BR')}</small></div></header>;
}

function commentTable(id:string){
  return supabase.from(id.startsWith('demo-')?'comunidade_previa_comentarios':'comunidade_comentarios');
}
function likeTable(id:string){
  return supabase.from(id.startsWith('demo-')?'comunidade_previa_curtidas':'comunidade_curtidas');
}

export function Like({id}:{id:string}){
  const {user}=useAuth(),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  const q=useQuery({queryKey:['cm-like',id,user?.id],refetchInterval:30000,queryFn:async()=>{
    // Cada consulta precisa do próprio construtor para não compartilhar o filtro de autor.
    const [total,mine]=await Promise.all([likeTable(id).select('post',{count:'exact',head:true}).eq('post',id),
      user?likeTable(id).select('post').eq('post',id).eq('autor',user.id).maybeSingle():Promise.resolve({data:null,error:null})]);
    if(total.error||mine.error)throw total.error||mine.error;
    return {count:total.count??0,liked:!!mine.data};
  }});
  async function toggle(){
    if(!user||busy||!q.data)return;
    setBusy(true);setError(false);
    const table=likeTable(id);
    const r=q.data.liked?await table.delete().eq('post',id).eq('autor',user.id):await table.insert({post:id});
    if(r.error&&r.error.code!=='23505')setError(true);
    await q.refetch();setBusy(false);
  }
  return <>{user?<button className="cm-like" aria-label={q.data?.liked?'Remover curtida':'Curtir'} aria-pressed={!!q.data?.liked} disabled={busy||!q.data} onClick={toggle}><Heart size={20}/>{q.data?.count??''}</button>:<Link aria-label="Entre para curtir" to="/login" state={{from:{pathname:'/comunidade'}}}><Heart size={20}/>{q.data?.count??''}</Link>}{error&&<small role="alert">Tente curtir novamente.</small>}</>;
}


export function CommentIcon({id}:{id:string}){
  const count=useQuery({queryKey:['cm-comment-count',id],refetchInterval:30000,queryFn:async()=>{
    const r=await commentTable(id).select('id',{head:true,count:'exact'}).eq('post',id);
    if(r.error)throw r.error;
    return r.count;
  }});
  return <><MessageCircle size={20}/>{count.data}</>;
}
export function Comments({id,open,expand}:{id:string;open:boolean;expand:()=>void}) {
  const cache=useQueryClient();
  const {user}=useAuth();
  const [draft,setDraft]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[limit,setLimit]=useState(20);
  const q=useQuery({queryKey:['cm-comments',id,open?limit:2],refetchInterval:30000,queryFn:async()=>{
    const r=await commentTable(id).select('*').eq('post',id).order('criado',{ascending:false}).order('id').limit(open?limit+1:3);
    if(r.error) throw r.error;
    return r.data;
  }});
  async function send(e:FormEvent) {
    e.preventDefault(); if(busy || !draft.trim())return;
    setBusy(true);
    const r=await commentTable(id).insert({post:id,texto:draft.trim()});
    if(r.error)setNotice('Falha ao comentar. Seu texto foi mantido.');
    else {setDraft('');setNotice('');
      await Promise.all([
        cache.invalidateQueries({queryKey:['cm-comments',id]}),
        cache.invalidateQueries({queryKey:['cm-comment-count',id]})
      ]);}
    setBusy(false);
  }
  if(!open)return q.data?.length?<div className="cm-recent">
    {q.data.slice(0,2).map(c=><p key={c.id}><strong>{c.nome}</strong> {c.texto}</p>)}
    <button onClick={expand}>{q.data.length>2?'Ver todos os comentários':'Abrir comentários'}</button>
  </div>:null;
  return <section className="cm-comments"><h3>Comentários</h3>{q.isError&&<button onClick={()=>q.refetch()}>Tentar carregar comentários</button>}
    {q.data?.slice(0,limit).map(c=><p key={c.id}><strong>{c.nome}</strong> {c.texto}</p>)}
    {q.data && q.data.length>limit && <button onClick={()=>setLimit(limit+20)}>Ver anteriores</button>}
    {q.data?.length===0 && <p>Seja o primeiro a comentar.</p>}
    {user ? <form onSubmit={send}><input aria-label="Comentário" placeholder="Comentário público" disabled={busy} value={draft} onChange={e=>setDraft(e.target.value)} maxLength={1200}/><button disabled={busy||!draft.trim()}>Enviar</button></form>:<Link to="/login" state={{from:{pathname:'/comunidade'}}}>Entrar para comentar</Link>}
    <small role="status">{notice}</small></section>;
}
