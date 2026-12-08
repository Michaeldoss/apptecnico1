import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, ChevronLeft, ChevronRight, MessageCircle, Plus } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { Post } from '@/types/community';
import './comunidade.css';

const bucket = supabase.storage.from('comunidade');
const formatos: Record<string,string> = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};
const papeis: Record<string,string> = {tecnico:'Técnico',loja:'Loja',cliente:'Cliente'};
const caminho = (p:Post) => p.autor+'/'+p.id+'/';
const login = <Link className="cm-action" to="/login" state={{from:{pathname:'/comunidade'}}}>Entrar na Comunidade</Link>;

function Autor({post}:{post:Post}) {
  return <header className="cm-author"><span aria-hidden="true">{post.nome.slice(0,1)}</span><div>
    {post.papel==='cliente'? <strong>{post.nome}</strong> : <Link to={'/perfil/'+post.papel+'/'+post.autor}>{post.nome}</Link>}
    <small>{papeis[post.papel]} · {new Date(post.criado).toLocaleDateString('pt-BR')}</small></div></header>;
}

function StoryPreview({post,onOpen}:{post:Post;onOpen:()=>void}){
  const file=post.arquivos[0],video=/\.(mp4|webm)$/.test(file);
  const url=useQuery({queryKey:['cm-story-preview',post.id],staleTime:60000,queryFn:async()=>{
    const result=await bucket.createSignedUrl(caminho(post)+file,Math.max(1,Math.min(300,Math.floor((Date.parse(post.criado)+86400000-Date.now())/1000))));
    if(result.error)throw result.error;return result.data.signedUrl;
  }});
  return <button className="cm-story-preview" onClick={onOpen} aria-label={'Ver story de '+post.nome}><span>
    {url.data ? video ? <video muted playsInline preload="metadata" src={url.data+'#t=0.1'}/> : <img alt="" src={url.data}/> : post.nome.slice(0,2)}
    </span>{post.nome}</button>;
}

function Media({post}:{post:Post}) {
  const [index,setIndex]=useState(0);
  const file=post.arquivos[index];
  const url=useQuery({queryKey:['cm-media',post.id,file],staleTime:Infinity,refetchOnWindowFocus:false,queryFn:async()=>{
    const {data,error}=await bucket.createSignedUrl(caminho(post)+file,post.story ? Math.max(1,Math.min(3600,Math.floor((Date.parse(post.criado)+86400000-Date.now())/1000))) : 21600);
    if(error) throw error;
    return data.signedUrl;
  }});
  return <div className="cm-media">
    {url.data ? /\.(mp4|webm)$/.test(file) ? <video controls playsInline preload="metadata" src={url.data}/> :
      <img src={url.data} alt={post.legenda || 'Foto publicada por '+post.nome}/> : <p>{url.isError?'Mídia indisponível.':'Carregando mídia…'}</p>}
    {post.arquivos.length>1 && <nav aria-label="Fotos e vídeos do carrossel"><button disabled={!index} aria-label="Anterior" onClick={()=>setIndex(index-1)}><ChevronLeft/></button><span>{index+1} / {post.arquivos.length}</span><button disabled={index===post.arquivos.length-1} aria-label="Próxima" onClick={()=>setIndex(index+1)}><ChevronRight/></button></nav>}
  </div>;
}

function Comments({post}:{post:Post}) {
  const {user}=useAuth();
  const [draft,setDraft]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[limit,setLimit]=useState(20);
  const q=useQuery({queryKey:['cm-comments',post.id,limit],queryFn:async()=>{
    const r=await supabase.from('comunidade_comentarios').select('*').eq('post',post.id).order('criado',{ascending:false}).order('id').limit(limit+1);
    if(r.error) throw r.error;
    return r.data;
  }});
  async function send(e:FormEvent) {
    e.preventDefault(); if(busy || !draft.trim())return;
    setBusy(true);
    const r=await supabase.from('comunidade_comentarios').insert({post:post.id,texto:draft.trim()});
    if(r.error)setNotice('Falha ao comentar. Seu texto foi mantido.');
    else {setDraft('');setNotice('');await q.refetch();}
    setBusy(false);
  }
  return <section className="cm-comments"><h3>Comentários</h3>{q.isError&&<button onClick={()=>q.refetch()}>Tentar carregar comentários</button>}
    {q.data?.slice(0,limit).map(c=><p key={c.id}><strong>{c.nome}</strong> {c.texto}</p>)}
    {q.data && q.data.length>limit && <button onClick={()=>setLimit(limit+20)}>Ver anteriores</button>}
    {q.data?.length===0 && <p>Seja o primeiro a comentar.</p>}
    {user ? <form onSubmit={send}><input aria-label="Comentário" placeholder="Escreva um comentário" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={1200}/><button disabled={busy||!draft.trim()}>Enviar</button></form>:login}
    <small role="status">{notice}</small></section>;
}

function Card({post,refresh}:{post:Post;refresh:()=>void}) {
  const {user}=useAuth();
  const [comments,setComments]=useState(false),[notice,setNotice]=useState('');
  const cache=useQueryClient();
  const followKey=['cm-follow',user?.id,post.autor];
  const follow=useQuery({queryKey:followKey,enabled:!!user&&user.id!==post.autor,queryFn:async()=>{
    const r=await supabase.from('comunidade_seguidos').select('perfil').eq('perfil',post.autor).maybeSingle();
    if(r.error)throw r.error;return !!r.data;
  }});
  const [changing,setChanging]=useState(false);
  async function toggleFollow(){
    if(changing || !follow.isSuccess)return;
    setChanging(true);
    const links=supabase.from('comunidade_seguidos');
    const r=follow.data ? await links.delete().eq('perfil',post.autor) : await links.insert({perfil:post.autor});
    if(r.error&&r.error.code!=='23505')setNotice('Não foi possível atualizar. Tente novamente.');
    await cache.invalidateQueries({queryKey:followKey});
    await cache.invalidateQueries({queryKey:['cm-feed','seguindo']});setChanging(false);
  }
  async function remove() {
    if(!window.confirm('Excluir esta publicação e seus comentários?'))return;
    const r=await supabase.from('comunidade_posts').delete().eq('id',post.id).select('id');
    if(r.error || !r.data?.length){setNotice('Não foi possível excluir.');return;}
    await bucket.remove(post.arquivos.map(f=>caminho(post)+f));refresh();
  }
  return <article className="cm-card"><Autor post={post}/>{user&&user.id!==post.autor&&follow.isSuccess&&<button className="cm-follow" disabled={changing} onClick={toggleFollow}>{follow.data?'Deixar de seguir':'Seguir perfil'}</button>}<Media post={post}/><div className="cm-body">
    {post.legenda&&<p>{post.legenda}</p>}
    <div className="cm-tools"><button onClick={()=>setComments(!comments)} aria-expanded={comments}><MessageCircle size={18}/> Comentários</button>
    {post.produto&&<Link to={'/marketplace/produto/'+post.produto}>Ver produto →</Link>}
    {post.papel!=='cliente' && <Link to={'/perfil/'+post.papel+'/'+post.autor}>{post.papel==='loja'?'Conhecer loja':'Conhecer técnico'} →</Link>}
    {user?.id===post.autor&&<button onClick={remove}>Excluir</button>}</div>
    {notice&&<p role="alert">{notice}</p>}{comments&&<Comments post={post}/>}</div></article>;
}

function Editor({done}:{done:()=>void}) {
  const {user,userType}=useAuth();
  const products=useQuery({queryKey:['cm-products',user?.id],enabled:!!user&&userType==='company',queryFn:async()=>{
    const r=await supabase.from('produtos').select('id,nome').eq('loja_id',user!.id).eq('ativo',true).order('nome');if(r.error)throw r.error;return r.data;
  }});
  const [story,setStory]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  async function publish(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!user||busy)return;
    const form=new FormData(e.currentTarget),files=form.getAll('files') as File[];
    if(!files.length||files.length>(story?1:10)||files.some(f=>!f.size||!formatos[f.type]||f.size>30*1024*1024)){setNotice('Escolha até 10 fotos ou vídeos de até 30 MB cada. Para story, escolha um arquivo.');return;}
    setBusy(true);setNotice('Enviando…');
    const id=crypto.randomUUID(),folder=user.id+'/'+id+'/',uploaded:string[]=[];
    for(const [i,file] of files.entries()){
      const name=i+'.'+formatos[file.type];
      const {error}=await bucket.upload(folder+name,file);
      if(error){await bucket.remove(uploaded.map(f=>folder+f));setBusy(false);setNotice('Falha no envio da mídia. Tente novamente.');return;}
      uploaded.push(name);
    }
    const {error}=await supabase.from('comunidade_posts').insert({id,story,produto:String(form.get('produto')||'')||null,arquivos:uploaded,legenda:String(form.get('legenda')||'').trim()});
    setBusy(false);
    if(error){setNotice('Não foi possível confirmar a publicação. Confira o feed antes de tentar novamente.');return;}
    done();
  }
  return <form className="cm-editor" onSubmit={publish}><h2>Criar publicação</h2><label>Formato<select value={story?'story':'feed'} onChange={e=>setStory(e.target.value==='story')}><option value="feed">Feed · foto, vídeo ou carrossel</option><option value="story">Story · visível por 24 horas</option></select></label>
    <label>Fotos e vídeos<input key={String(story)} type="file" name="files" required multiple={!story} accept={Object.keys(formatos).join(',')}/></label><small>JPG, PNG, WebP, MP4 ou WebM · até 30 MB por arquivo.</small>
    {!!products.data?.length&&<label>Produto da loja<select name="produto"><option value="">Sem produto vinculado</option>{products.data.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
    <label>Legenda<textarea name="legenda" maxLength={2000} placeholder="Conte o que você quer compartilhar com o setor."/></label>
    <button className="cm-action" disabled={busy}>Publicar</button><p role="status">{notice}</p></form>;
}

export default function Comunidade(){
  const {user,userType}=useAuth(),cache=useQueryClient();
  const [editor,setEditor]=useState(false),[filter,setFilter]=useState(''),[limit,setLimit]=useState(12),[story,setStory]=useState<Post|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const feed=useQuery({queryKey:['cm-feed',filter,limit,user?.id],queryFn:async()=>{
    if(filter==='seguindo'){
      const r=await supabase.from('comunidade_seguindo').select('*').eq('story',false).order('criado',{ascending:false}).order('id').limit(limit+1);
      if(r.error)throw r.error;return r.data;
    }
    let req=supabase.from('comunidade_posts').select('*').eq('story',false);
    if(filter&&filter!=='seguindo')req=req.eq('papel',filter);
    const r=await req.order('criado',{ascending:false}).order('id').limit(limit+1);if(r.error)throw r.error;return r.data;
  }});
  const stories=useQuery({queryKey:['cm-stories'],refetchInterval:30000,queryFn:async()=>{
    const r=await supabase.from('comunidade_posts').select('*').eq('story',true).order('criado',{ascending:false}).limit(60);
    if(r.error)throw r.error;return r.data;
  }});
  function refresh(){void cache.invalidateQueries({queryKey:['cm-feed']});void cache.invalidateQueries({queryKey:['cm-stories']});setStory(null);}
  useEffect(()=>{if(!story)return;dialog.current?.showModal();const timer=setTimeout(()=>setStory(null),Math.max(0,Date.parse(story.criado)+86400000-Date.now()));return ()=>clearTimeout(timer);},[story]);
  return <PublicLayout><div className="cm-wrap"><header className="cm-title"><div><p>Instalei / Comunidade</p><h1>Comunidade</h1></div>{user&&userType!=='admin'?<button className="cm-action" onClick={()=>setEditor(!editor)}><Plus size={18}/>{editor?'Fechar editor':'Publicar'}</button>:!user&&login}</header>
    {editor&&<Editor done={()=>{setEditor(false);refresh();}}/>}
    <section className="cm-stories"><h2>Stories</h2><div>{stories.data?.map(s=><StoryPreview key={s.id} post={s} onOpen={()=>setStory(s)}/>)}
      {stories.isError?<button onClick={()=>stories.refetch()}>Tentar carregar stories</button>:stories.data?.length===0&&<p>Os stories publicados nas últimas 24 horas aparecem aqui.</p>}</div></section>
    <section><div className="cm-feed-head"><h2>Publicações</h2><select aria-label="Filtrar publicações" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(12);}}><option value="">Todos os perfis</option>{user&&<option value="seguindo">Seguindo</option>}{Object.entries(papeis).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    {feed.isPending?<p>Carregando publicações…</p>:feed.isError?<button onClick={()=>feed.refetch()}>Tentar carregar publicações</button>:feed.data.length===0?<div className="cm-empty"><Camera size={32}/><h3>Ainda não há publicações{filter==='seguindo'?' de quem você segue':filter?' deste perfil':''}.</h3><p>Compartilhe um serviço, uma peça em uso ou uma dúvida sobre sua máquina.</p></div>:feed.data.slice(0,limit).map(p=><Card key={p.id} post={p} refresh={refresh}/>)}
    {feed.data && feed.data.length>limit&&<button onClick={()=>setLimit(limit+12)}>Carregar mais</button>}</section>
    {story&&<dialog className="cm-dialog" ref={dialog} onCancel={()=>setStory(null)}><button autoFocus onClick={()=>setStory(null)}>Fechar story</button><Card key={story.id} post={story} refresh={refresh}/></dialog>}
  </div></PublicLayout>;
}
