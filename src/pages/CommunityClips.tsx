import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { MessageCircle, Video } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Post } from '@/types/community';

function Clip({post,open}:{post:Post & {arquivo:string};open:(p:Post)=>void}) {
  const node=useRef<HTMLVideoElement>(null);
  const q=useQuery({queryKey:['cm-clip',post.id,post.arquivo],staleTime:300000,queryFn:async()=>{
    const result=await supabase.storage.from('comunidade').createSignedUrl([post.autor,post.id,post.arquivo].join('/'),3600);
    if(result.error) throw result.error;
    return result.data.signedUrl;
  }});
  useEffect(()=>{
    const video=node.current;
    if(!video)return;
    const watch=new IntersectionObserver(([entry])=>{
      if(entry.intersectionRatio<0.65 || document.hidden) video.pause();
      else if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches) void video.play().catch(()=>{});
    },{threshold:[0,0.65]});
    const hide=()=>{if(document.hidden)video.pause();};
    document.addEventListener('visibilitychange',hide);
    watch.observe(video);
    return ()=>{watch.disconnect();document.removeEventListener('visibilitychange',hide);video.pause();};
  },[q.data]);
  return <article className="cm-clip">
    {q.data?<video ref={node} src={q.data} muted controls loop playsInline preload="metadata" aria-label={post.legenda||'Vídeo de '+post.nome}/>:<p>{q.isError?'Vídeo indisponível.':'Carregando vídeo…'}</p>}
    <footer><div><Link to={'/comunidade?autor='+post.autor}>{post.nome}</Link><p>{post.legenda}</p></div>
    <button aria-label="Abrir publicação e comentários" onClick={()=>{node.current?.pause();open(post);}}><MessageCircle/></button></footer>
  </article>;
}
export function CommunityClips({open}:{open:(p:Post)=>void}){
  const [limit,setLimit]=useState(8);
  const q=useQuery({queryKey:['cm-clips',limit],queryFn:async()=>{
    const r=await supabase.from('comunidade_videos').select('*').order('criado',{ascending:false}).order('id').order('arquivo').limit(limit+1);
    if(r.error)throw r.error;
    return r.data;
  }});
  if(q.isError)return <button onClick={()=>q.refetch()}>Tentar carregar vídeos</button>;
  if(!q.data)return <p>Carregando vídeos…</p>;
  if(!q.data.length)return <section className="cm-visual-empty"><Video/><h2>Os vídeos começam aqui.</h2><p>Publique um vídeo no feed para ele aparecer nesta aba.</p></section>;
  return <div className="cm-clips" aria-label="Vídeos da comunidade" tabIndex={0}>{q.data.slice(0,limit).map(p=><Clip key={p.id+p.arquivo} post={p} open={open}/>)}{q.data.length>limit&&<button onClick={()=>setLimit(limit+8)}>Mais vídeos</button>}</div>;
}
