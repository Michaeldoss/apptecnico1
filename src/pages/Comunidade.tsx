import {Autor,Like} from './CommunityActions';
import {BookmarkButton} from './CommunityBookmarks';
import CommunitySamples from './CommunitySamples';
import {CommunityClips} from './CommunityClips';
import Workspace from '@/components/layout/Workspace';
import {areas} from '@/components/layout/navigation';
import {useCommunityPreference,CommunityPreference} from '@/components/layout/CommunityPreference';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Clapperboard, Bookmark, House, UserRound, UsersRound, ChevronLeft, ChevronRight, MessageCircle, Plus } from 'lucide-react';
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

function StoryPreview({post,onOpen}:{post:Post;onOpen:()=>void}){
  const file=post.arquivos[0],video=/\.(mp4|webm)$/.test(file);
  const url=useQuery({queryKey:['cm-story-preview',post.id],staleTime:60000,queryFn:async()=>{
    const result=await bucket.createSignedUrl(caminho(post)+file,Math.max(1,Math.min(300,Math.floor((Date.parse(post.criado)+86400000-Date.now())/1000))));
    if(result.error)throw result.error;return result.data.signedUrl;
  }});
  return <button className="cm-story-preview" onClick={onOpen} aria-label={'Ver story de '+post.nome} title={post.nome}><span className="cm-ring">
    {url.data ? video ? <video muted playsInline preload="metadata" src={url.data+'#t=0.1'}/> : <img alt="" src={url.data}/> : post.nome.slice(0,2)}
    </span><span className="cm-story-name">{post.nome}</span></button>;
}

function StoryStrip({posts,onOpen,onCreate,retry}:{
  posts?:Post[];
  onOpen:(post:Post)=>void;
  onCreate?:()=>void;
  retry?:()=>void;
}){
  const strip=useRef<HTMLDivElement>(null);
  const [before,setBefore]=useState(false);
  const [after,setAfter]=useState(false);
  useEffect(()=>{
    const row=strip.current;
    if(!row)return;
    function update(){
      if(!row)return;
      setBefore(row.scrollLeft>1);
      setAfter(row.scrollLeft+row.clientWidth<row.scrollWidth-1);
    }
    const observer=new ResizeObserver(update);
    observer.observe(row);
    row.addEventListener('scroll',update);
    update();
    return ()=>{observer.disconnect();row.removeEventListener('scroll',update);};
  },[posts?.length,!!onCreate,!!retry]);
  function scroll(direction:number){
    const row=strip.current;
    if(row)row.scrollBy({left:direction*row.clientWidth*.8});
  }
  return <section className="cm-stories" aria-label="Stories">
    <header><h2>Stories</h2>
      {(before||after)&&<div>
        <button disabled={!before} onClick={()=>scroll(-1)} aria-label="Stories anteriores"><ChevronLeft size={18}/></button>
        <button disabled={!after} onClick={()=>scroll(1)} aria-label="Próximos stories"><ChevronRight size={18}/></button>
      </div>}
    </header>
    <div className="cm-strip" ref={strip}>
      {onCreate&&<button className="cm-new-story" onClick={onCreate}>
        <span className="cm-ring"><Plus/></span><span className="cm-story-name">Seu story</span>
      </button>}
      {posts?.map(post=><StoryPreview key={post.id} post={post} onOpen={()=>onOpen(post)}/>)}
      {retry?<button onClick={retry}>Tentar carregar stories</button>:posts?.length===0&&<p>Os stories publicados nas últimas 24 horas aparecem aqui.</p>}
    </div>
  </section>;
}

function Media({post}:{post:Post}) {
  const [index,setIndex]=useState(0);
  const touch=useRef<{x:number;y:number}|null>(null);
  const file=post.arquivos[index];
  const url=useQuery({queryKey:['cm-media',post.id,file],staleTime:Infinity,refetchOnWindowFocus:false,queryFn:async()=>{
    const {data,error}=await bucket.createSignedUrl(caminho(post)+file,post.story ? Math.max(1,Math.min(3600,Math.floor((Date.parse(post.criado)+86400000-Date.now())/1000))) : 21600);
    if(error) throw error;
    return data.signedUrl;
  }});
  return <div className="cm-media" onTouchStart={e=>{
    const t=e.touches[0];touch.current=e.touches.length===1?{x:t.clientX,y:t.clientY}:null;
  }} onTouchEnd={e=>{
    const start=touch.current;touch.current=null;if(!start)return;
    const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
    if(Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.5)setIndex(i=>Math.min(post.arquivos.length-1,Math.max(0,i+(dx<0?1:-1))));
  }}>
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

function Card({post,refresh,showComments=false}:{post:Post;refresh:()=>void;showComments?:boolean}) {
  const {user}=useAuth();
  const [comments,setComments]=useState(showComments),[notice,setNotice]=useState('');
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
  return <article className="cm-card"><Autor post={post}/>{user&&user.id!==post.autor&&follow.isSuccess&&<button className="cm-follow" disabled={changing} onClick={toggleFollow}>{follow.data?'Deixar de seguir':'Seguir perfil'}</button>}<div className="cm-stage"><div className="cm-rail"><Like post={post}/><button aria-label="Comentários" title="Comentários" onClick={()=>setComments(!comments)} aria-expanded={comments}><MessageCircle size={20}/></button>{!post.story&&<BookmarkButton item={post.id}/>}</div><Media post={post}/></div><div className="cm-body">
    {post.legenda&&<p>{post.legenda}</p>}
    <div className="cm-tools">
    {post.produto&&<Link to={'/marketplace/produto/'+post.produto}>Ver produto →</Link>}
    {post.papel!=='cliente' && <Link to={'/perfil/'+post.papel+'/'+post.autor}>{post.papel==='loja'?'Conhecer loja':'Conhecer técnico'} →</Link>}
    {user?.id===post.autor&&<button onClick={remove}>Excluir</button>}</div>
    {notice&&<p role="alert">{notice}</p>}{comments&&<Comments post={post}/>}</div></article>;
}

function Editor({done,initialStory=false}:{done:()=>void;initialStory?:boolean}) {
  const {user,userType}=useAuth();
  const products=useQuery({queryKey:['cm-products',user?.id],enabled:!!user&&userType==='company',queryFn:async()=>{
    const r=await supabase.from('produtos').select('id,nome').eq('loja_id',user!.id).eq('ativo',true).order('nome');if(r.error)throw r.error;return r.data;
  }});
  const [story,setStory]=useState(initialStory),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [selectedFiles,setSelectedFiles]=useState<File[]>([]);
  const [previews,setPreviews]=useState<string[]>([]);
  useEffect(()=>{
    const urls=selectedFiles.map(file=>URL.createObjectURL(file));setPreviews(urls);
    return ()=>urls.forEach(url=>URL.revokeObjectURL(url));
  },[selectedFiles]);
  function moveFile(from:number,to:number){
    const next=selectedFiles.slice();
    next.splice(to,0,next.splice(from,1)[0]);setSelectedFiles(next);
  }
  async function publish(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!user||busy)return;
    const form=new FormData(e.currentTarget),files=selectedFiles;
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
  return <form className="cm-editor" onSubmit={publish}><h2>Criar publicação</h2><label>Formato<select value={story?'story':'feed'} onChange={e=>{setStory(e.target.value==='story');setSelectedFiles([]);}}><option value="feed">Feed · foto, vídeo ou carrossel</option><option value="story">Story · visível por 24 horas</option></select></label>
    <label>Fotos e vídeos<input key={String(story)} type="file" name="files" required multiple={!story} accept={Object.keys(formatos).join(',')} onChange={e=>setSelectedFiles(Array.from(e.target.files??[]))}/></label>
    {!!previews.length&&<ol className="cm-previews">{selectedFiles.map((file,i)=><li key={previews[i]}>
      {file.type.startsWith('video/')?<video src={previews[i]} controls playsInline/>:<img src={previews[i]} alt={file.name}/>}
      {selectedFiles.length>1&&<div><button type="button" disabled={busy||i===0} onClick={()=>moveFile(i,i-1)} aria-label={'Mover item '+(i+1)+' para antes'}>←</button> {i+1} <button type="button" disabled={busy||i===selectedFiles.length-1} onClick={()=>moveFile(i,i+1)} aria-label={'Mover item '+(i+1)+' para depois'}>→</button></div>}
    </li>)}</ol>}<small>JPG, PNG, WebP, MP4 ou WebM · até 30 MB por arquivo.</small>
    {!!products.data?.length&&<label>Produto da loja<select name="produto"><option value="">Sem produto vinculado</option>{products.data.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
    <label>Legenda<textarea name="legenda" maxLength={2000} placeholder="Conte o que você quer compartilhar com o setor."/></label>
    <button className="cm-action" disabled={busy}>Publicar</button><p role="status">{notice}</p></form>;
}

type Area='cliente'|'tecnico'|'loja';
function MyHeader({area,id}:{area:Area;id:string}){
  const profile=useQuery({queryKey:['cm-my-profile',area,id],queryFn:async()=>{
    const r=await supabase.rpc('social_profile',{p_role:area,p_id:id,p_offset:0});
    if(r.error)throw r.error;return r.data;
  }});
  const stats=useQuery({queryKey:['cm-my-counts',id],queryFn:async()=>{
    const r=await supabase.rpc('meus_numeros_comunidade');if(r.error)throw r.error;return r.data;
  }});
  const [share,setShare]=useState(false),link=window.location.origin+'/comunidade?autor='+id;
  const p=profile.data;
  return <section className="cm-profile"><div className="cm-profile-top">
    <span className="cm-photo">{p?.image?<img src={p.image} alt=""/>:p?.name?.slice(0,1)||<Camera/>}</span>
    <div><small>{papeis[area]}</small><h2>{p?.name||'Meu perfil'}</h2><div className="cm-counts">
    {(['posts','seguidores','seguindo'] as const).map(k=><span key={k}><strong>{stats.data?.[k]??'—'}</strong>{k==='posts'?'publicações':k}</span>)}</div></div></div>
    {(p?.bio||p?.about)&&<p>{p.bio||p.about}</p>}
    <div className="cm-profile-actions">
    <Link to={areas[area].profile}>Editar perfil</Link><button onClick={()=>setShare(!share)}>Compartilhar perfil</button></div>
    {share&&<label>Link das suas publicações<input aria-label="Link das suas publicações" readOnly value={link} onFocus={e=>e.target.select()}/></label>}</section>;
}
function Tile({post,onOpen}:{post:Post;onOpen:()=>void}){
  const file=post.arquivos[0];
  const q=useQuery({queryKey:['cm-thumb',post.id,file],staleTime:300000,queryFn:async()=>{
    const r=await bucket.createSignedUrl(caminho(post)+file,3600);if(r.error)throw r.error;return r.data.signedUrl;
  }});
  return <button className="cm-tile" onClick={onOpen} aria-label={post.legenda||'Abrir publicação'}>{q.data&&(/\.(mp4|webm)$/.test(file)?<video src={q.data+'#t=0.1'} muted preload="metadata"/>:<img src={q.data} alt=""/>)}{post.arquivos.length>1&&<small>{post.arquivos.length} itens</small>}</button>;
}
export default function Comunidade({area}:{area?:Area}){
  const pref=useCommunityPreference();
  const location=useLocation();
  if(area&&pref.data)return <Navigate replace to={'/comunidade'+location.search+location.hash}/>;
  return area?<Workspace area={area} title="Comunidade">{pref.isPending?<p>Carregando preferência…</p>:<CommunityPreference/>}</Workspace>:<PublicLayout><CommunityContent/></PublicLayout>;
}
function CommunityContent(){
  const {user,userType}=useAuth(),cache=useQueryClient();
  const [params,setParams]=useSearchParams();
  const publicAuthor=params.get('autor');
  const [mode,setMode]=useState<'feed'|'videos'|'perfil'>('feed');
  const mine=mode==='perfil';
  const [savedTab,setSavedTab]=useState(false),[savedLimit,setSavedLimit]=useState(12);
  const saved=useQuery({queryKey:['cm-saved',user?.id,savedLimit],enabled:mine&&savedTab&&!!user,queryFn:async()=>{
    const r=await supabase.from('comunidade_salvos').select('chave,comunidade_posts(*)').eq('usuario',user!.id).order('criado',{ascending:false}).order('chave').limit(savedLimit+1);
    if(r.error)throw r.error;
    return r.data;
  }});
  const [clipComments,setClipComments]=useState(false);
  function openPost(post:Post,comments=false){setClipComments(comments);setSelected(post);}
  const [initialStory,setInitialStory]=useState(false);

  const [selected,setSelected]=useState<Post|null>(null);
  const selectedRef=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(selected)selectedRef.current?.showModal();},[selected]);
  const author=mine?user?.id:publicAuthor;
  const [editor,setEditor]=useState(false),[filter,setFilter]=useState(''),[limit,setLimit]=useState(12),[story,setStory]=useState<Post|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const feed=useQuery({queryKey:['cm-feed',filter,limit,user?.id,author],queryFn:async()=>{
    if(!author&&filter==='seguindo'){
      const r=await supabase.from('comunidade_seguindo').select('*').eq('story',false).order('criado',{ascending:false}).order('id').limit(limit+1);
      if(r.error)throw r.error;return r.data;
    }
    let req=supabase.from('comunidade_posts').select('*').eq('story',false);
    if(author)req=req.eq('autor',author);
    else if(filter&&filter!=='seguindo')req=req.eq('papel',filter);
    const r=await req.order('criado',{ascending:false}).order('id').limit(limit+1);if(r.error)throw r.error;return r.data;
  }});
  const stories=useQuery({queryKey:['cm-stories'],refetchInterval:30000,queryFn:async()=>{
    const r=await supabase.from('comunidade_posts').select('*').eq('story',true).order('criado',{ascending:false}).limit(60);
    if(r.error)throw r.error;return r.data;
  }});
  function refresh(){setSelected(null);void cache.invalidateQueries({queryKey:['cm-my-counts']});void cache.invalidateQueries({queryKey:['cm-feed']});void cache.invalidateQueries({queryKey:['cm-stories']});setStory(null);}
  useEffect(()=>{if(!story)return;dialog.current?.showModal();const timer=setTimeout(()=>setStory(null),Math.max(0,Date.parse(story.criado)+86400000-Date.now()));return ()=>clearTimeout(timer);},[story]);
  const compose=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(editor)compose.current?.showModal();},[editor]);
  function closeEditor(){if(window.confirm('Fechar o editor e descartar o rascunho?'))setEditor(false);}
  function create(storyMode:boolean){
    setInitialStory(storyMode);setEditor(true);

  }
  const panelArea=(userType==='company'?'loja':userType==='technician'?'tecnico':'cliente');
  return <div className="cm-wrap cm-social">
    <header className="cm-mast"><div><span className="cm-wordmark">instalei<span>///</span></span><h1>Comunidade</h1></div>
      {user&&userType!=='admin'&&!author?<button className="cm-action" onClick={()=>create(false)}><Plus size={18}/> Publicar</button>:!user&&login}</header>
    <nav className="cm-channel" aria-label="Navegação da comunidade">
      <button aria-pressed={mode==='feed'&&filter!=='seguindo'} onClick={()=>{setMode('feed');setFilter('');if(publicAuthor)setParams({});}}><House/> Feed</button>
      <button aria-pressed={mode==='videos'} onClick={()=>setMode('videos')}><Clapperboard/> Vídeos</button>
      {user&&!publicAuthor&&<button aria-pressed={mode==='feed'&&filter==='seguindo'} onClick={()=>{setMode('feed');setFilter('seguindo');}}><UsersRound/> Seguindo</button>}
      {user&&!publicAuthor&&userType!=='admin'&&<button aria-pressed={mine} onClick={()=>setMode('perfil')}><UserRound/> Meu perfil</button>}
    </nav>
    {mine&&user&&<MyHeader area={panelArea} id={user.id}/>}


    {editor&&<dialog className="cm-dialog cm-composer" aria-label="Criar na Comunidade" ref={compose} onCancel={e=>{e.preventDefault();closeEditor();}}><button className="cm-close-editor" onClick={closeEditor}>Fechar editor</button><Editor key={String(initialStory)} initialStory={initialStory} done={()=>{setEditor(false);setMode('feed');setFilter('');if(publicAuthor)setParams({});refresh();void cache.invalidateQueries({queryKey:['cm-clips']});}}/></dialog>}
    {mine&&<div className="cm-profile-tabs"><button aria-pressed={!savedTab} onClick={()=>setSavedTab(false)}>Minhas publicações</button><button aria-pressed={savedTab} onClick={()=>setSavedTab(true)}><Bookmark size={16}/> Salvos</button></div>}
    {mine&&savedTab?<section><h2>Salvos</h2>{saved.isError?<button onClick={()=>saved.refetch()}>Tentar carregar salvos</button>:saved.isPending?<p>Carregando…</p>:!saved.data.length?<p>As publicações que você salvar aparecem aqui. Só você pode vê-las.</p>:saved.data.slice(0,savedLimit).map(r=>r.comunidade_posts?<Card key={r.chave} post={r.comunidade_posts} refresh={()=>{refresh();void saved.refetch();}}/>:<CommunitySamples key={r.chave} filter={r.chave.replace('demo-','')}/>)}{(saved.data?.length??0)>savedLimit&&<button onClick={()=>setSavedLimit(savedLimit+12)}>Mais salvos</button>}</section>:mode==='videos'?<CommunityClips open={p=>openPost(p,true)}/>:<>
    <StoryStrip posts={stories.data} onOpen={setStory}
      onCreate={user&&userType!=='admin'&&!author?()=>create(true):undefined}
      retry={stories.isError?()=>stories.refetch():undefined}/>
    <section><div className="cm-feed-head"><h2>Publicações</h2>{!author&&<select aria-label="Filtrar publicações" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(12);}}><option value="">Todos os perfis</option>{user&&<option value="seguindo">Seguindo</option>}{Object.entries(papeis).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}</div>
    {feed.isPending?<p>Carregando publicações…</p>:feed.isError?<button onClick={()=>feed.refetch()}>Tentar carregar publicações</button>:(params.get('previa')==='1'||feed.data.length===0)&&!author&&filter!=='seguindo'?<CommunitySamples filter={filter}/>:feed.data.length===0?<div className="cm-visual-empty"><Camera size={28}/><h3>Ainda não há publicações{filter==='seguindo'?' de quem você segue':filter?' deste perfil':''}.</h3><p>Compartilhe um serviço, uma peça em uso ou uma dúvida sobre sua máquina.</p></div>:author?<div className="cm-grid">{feed.data.slice(0,limit).map(p=><Tile key={p.id} post={p} onOpen={()=>openPost(p)}/>)}</div>:feed.data.slice(0,limit).map(p=><Card key={p.id} post={p} refresh={refresh}/>)}
    {feed.data && feed.data.length>limit&&<button onClick={()=>setLimit(limit+12)}>Carregar mais</button>}</section>
    </>}
    {story&&<dialog className="cm-dialog" ref={dialog} onCancel={()=>setStory(null)}><button autoFocus onClick={()=>setStory(null)}>Fechar story</button>{(stories.data?.length??0)>1&&<nav aria-label="Navegar stories" className="cm-story-nav">{[-1,1].map(step=><button key={step} aria-label={step<0?'Story anterior':'Próximo story'} onClick={()=>{
      const list=stories.data??[],i=list.findIndex(s=>s.id===story.id);setStory(list[(i+step+list.length)%list.length]);
    }}>{step<0?<ChevronLeft/>:<ChevronRight/>}</button>)}</nav>}<Card key={story.id} post={story} refresh={refresh}/></dialog>}
    {selected&&<dialog className="cm-dialog" ref={selectedRef} onCancel={()=>setSelected(null)}><button onClick={()=>setSelected(null)}>Fechar publicação</button><Card post={selected} refresh={refresh} showComments={clipComments}/></dialog>}
  </div>;
}
