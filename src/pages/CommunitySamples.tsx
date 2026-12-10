import {BookmarkButton} from './CommunityBookmarks';
import { useState } from 'react';
import {Like,CommentIcon,Comments} from './CommunityActions';
import {useAuth} from '@/context/AuthContext';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const samples = [
  { id:'cliente', author:'Estúdio de estamparia', role:'Cliente', caption:'Da tela para o tecido. Qual detalhe vocês conferem primeiro quando sai a primeira estampa?', media:[{src:'/fotografia/impressao-textil.webp',alt:'Conferência de uma impressão têxtil'}] },
  { id:'loja', author:'Balcão de peças', role:'Loja', caption:'Damper, capping e cabeça de impressão. Deslize para ver as três peças de perto. Antes de pedir, confira o modelo e o código da sua máquina.', media:[
    {src:'/market/dampers.webp',alt:'Damper de impressão'},{src:'/market/capping.webp',alt:'Capping de impressão'},{src:'/market/cabeca.webp',alt:'Cabeça de impressão'}] },
  { id:'tecnico', author:'Diário de oficina', role:'Técnico', caption:'Um giro pela oficina em três imagens: o espaço, a manutenção e os detalhes da máquina.', media:[{src:'/comunidade/oficina-demo.mp4',alt:'Montagem de três fotografias de oficina e manutenção'}] },
];

function Sample({post}:{post:typeof samples[number]}){
  const [index,setIndex]=useState(0),[open,setOpen]=useState(false);
  const id='demo-'+post.id;
  const {user}=useAuth();
  const file=post.media[index];
  return <article className="cm-card cm-sample"><header className="cm-author"><span><img src={post.id==='tecnico'?'/fotografia/oficina.webp':post.media[0].src} alt=""/></span><div><strong>{post.author}</strong><small>{post.role} · Publicação de teste</small></div></header>
    <div className="cm-stage"><div className="cm-rail"><Like id={id}/><button aria-label="Comentários" title="Comentários" onClick={()=>setOpen(!open)} aria-expanded={open}><CommentIcon id={id}/></button><BookmarkButton item={id}/></div><div className="cm-media">{file.src.endsWith('.mp4')?<video controls playsInline preload="metadata" poster="/fotografia/oficina.webp" src={file.src} aria-label={file.alt}/>:<img src={file.src} alt={file.alt}/>}
      {post.media.length>1&&<nav aria-label="Peças do carrossel"><button disabled={index===0} aria-label="Anterior" onClick={()=>setIndex(index-1)}><ChevronLeft/></button><span>{index+1} / {post.media.length}</span><button disabled={index===post.media.length-1} aria-label="Próxima" onClick={()=>setIndex(index+1)}><ChevronRight/></button></nav>}</div></div>
    <div className="cm-body"><p>{post.caption}</p>
    <Comments key={user?.id} id={id} open={open} expand={()=>setOpen(true)}/></div></article>;
}
export default function CommunitySamples({filter='',video=false}:{filter?:string;video?:boolean}){
  return <>{samples.filter(s=>video?s.id==='tecnico':!filter||s.id===filter).map(post=><Sample key={post.id} post={post}/>)}</>;
}
