import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Heart} from 'lucide-react';
import {useQuery} from '@tanstack/react-query';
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

export function Like({post}:{post:Post}){
  const {user}=useAuth(),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  const q=useQuery({queryKey:['cm-like',post.id,user?.id],queryFn:async()=>{
    const table=supabase.from('comunidade_curtidas');
    const [total,mine]=await Promise.all([table.select('post',{count:'exact',head:true}).eq('post',post.id),
      user?table.select('post').eq('post',post.id).eq('autor',user.id).maybeSingle():Promise.resolve({data:null,error:null})]);
    if(total.error||mine.error)throw total.error||mine.error;
    return {count:total.count??0,liked:!!mine.data};
  }});
  async function toggle(){
    if(!user||busy||!q.data)return;
    setBusy(true);setError(false);
    const table=supabase.from('comunidade_curtidas');
    const r=q.data.liked?await table.delete().eq('post',post.id).eq('autor',user.id):await table.insert({post:post.id});
    if(r.error&&r.error.code!=='23505')setError(true);
    await q.refetch();setBusy(false);
  }
  return <>{user?<button className="cm-like" aria-label={q.data?.liked?'Remover curtida':'Curtir'} aria-pressed={!!q.data?.liked} disabled={busy||!q.data} onClick={toggle}><Heart size={20}/>{q.data?.count??''}</button>:<Link aria-label="Entre para curtir" to="/login" state={{from:{pathname:'/comunidade'}}}><Heart size={20}/>{q.data?.count||''}</Link>}{error&&<small role="alert">Tente curtir novamente.</small>}</>;
}

