import CommunitySamples from './CommunitySamples';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {Autor,Like} from './CommunityActions';
import {BookmarkButton} from './CommunityBookmarks';
import { MessageCircle } from 'lucide-react';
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
    <Autor post={post}/><div className="cm-stage"><div className="cm-rail"><Like post={post}/><button aria-label="Comentários" onClick={()=>{node.current?.pause();open(post);}}><MessageCircle size={20}/></button><BookmarkButton item={post.id}/></div>{q.data?<video ref={node} src={q.data} muted controls loop playsInline preload="metadata" aria-label={post.legenda||'Vídeo de '+post.nome}/>:<p>{q.isError?'Vídeo indisponível.':'Carregando vídeo…'}</p>}
    </div><footer><p>{post.legenda}</p></footer>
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
  if(!q.data.length)return <CommunitySamples video/>;
  return <div className="cm-clips" aria-label="Vídeos da comunidade" tabIndex={0}>{q.data.slice(0,limit).map(p=><Clip key={p.id+p.arquivo} post={p} open={open}/>)}{q.data.length>limit&&<button onClick={()=>setLimit(limit+8)}>Mais vídeos</button>}</div>;
}
