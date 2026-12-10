import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Layers, Play } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Post } from '@/types/community';

const PostCard=lazy(()=>import('@/pages/Comunidade').then(m=>({default:m.Card})));

function Preview({post,open}:{post:Post;open:()=>void}){
  const file=post.arquivos[0];
  const video=/\.(mp4|webm)$/.test(file);
  const image=useQuery({queryKey:['cm-thumb',post.id,file],staleTime:300000,queryFn:async()=>{
    const r=await supabase.storage.from('comunidade').createSignedUrl([post.autor,post.id,file].join('/'),3600);
    if(r.error)throw r.error;
    return r.data.signedUrl;
  }});
  return <button type="button" onClick={open} aria-label={post.legenda||'Abrir publicação'}>
    {image.data ? video ? <video muted playsInline preload="metadata" src={image.data+'#t=0.1'}/> :
      <img src={image.data} loading="lazy" alt=""/> : <Camera/>}
    {video?<Play size={20}/>:post.arquivos.length>1&&<Layers size={20}/>}
    {post.legenda&&<span>{post.legenda}</span>}
  </button>;
}

export default function ProfilePosts({id,owner}:{id:string;owner:boolean}){
  const cache=useQueryClient();
  const posts=useQuery({queryKey:['cm-profile-preview',id],queryFn:async()=>{
    const r=await supabase.from('comunidade_posts').select('*').eq('autor',id).eq('story',false)
      .order('criado',{ascending:false}).order('id').limit(3);
    if(r.error)throw r.error;
    return r.data.filter(p=>p.arquivos.length>0);
  }});
  const [active,setActive]=useState<Post|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(active)dialog.current?.showModal()},[active]);
  if(posts.isError)return <button className="ux-link" onClick={()=>void posts.refetch()}>Recarregar publicações</button>;
  if(!posts.data?.length)return owner && posts.isSuccess?<Link className="ux-link" to="/comunidade?criar=1">Mostrar um trabalho na Comunidade</Link>:null;
  return <section className="np-posts">
    <header><h3>Na Comunidade</h3><Link className="ux-link" to={'/comunidade?autor='+id}>Ver todas</Link></header>
    <div>{posts.data.map(post=><Preview key={post.id} post={post} open={()=>setActive(post)}/>)}</div>
    {active&&<dialog className="cm-dialog" ref={dialog} aria-label="Publicação da Comunidade" onCancel={()=>setActive(null)}>
      <button onClick={()=>setActive(null)}>Fechar publicação</button>
      <Suspense fallback={<p>Carregando publicação…</p>}><PostCard post={active} refresh={()=>{
        setActive(null);void posts.refetch();void cache.invalidateQueries({queryKey:['cm-feed']});
      }}/></Suspense>
    </dialog>}
  </section>;
}
