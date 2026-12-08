import {Bookmark} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/context/AuthContext';
import {supabase} from '@/integrations/supabase/client';

export function BookmarkButton({item}:{item:string}){
  const {user}=useAuth();
  const cache=useQueryClient();
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const key=['cm-bookmark',user?.id,item];
  const saved=useQuery({queryKey:key,enabled:!!user,queryFn:async()=>{
    const r=await supabase.from('comunidade_salvos').select('chave').eq('usuario',user!.id).eq('chave',item).maybeSingle();
    if(r.error)throw r.error;
    return !!r.data;
  }});
  async function toggle(){
    if(!user||busy)return;
    if(saved.isError){await saved.refetch();return;}
    setBusy(true);setFailed(false);
    try{
      const table=supabase.from('comunidade_salvos');
      const r=saved.data?await table.delete().eq('usuario',user.id).eq('chave',item):await table.insert({chave:item,post:item.startsWith('demo-')?null:item});
      if(r.error&&r.error.code!=='23505')throw r.error;
      cache.setQueryData(key,!saved.data);
      await cache.invalidateQueries({queryKey:['cm-saved',user.id]});
    }catch{setFailed(true);}finally{setBusy(false);}
  }
  const label=saved.isError?'Tentar carregar publicação salva':saved.data?'Remover dos salvos':'Salvar no meu perfil';
  return user?<><button aria-label={label} title={label} aria-pressed={!!saved.data} disabled={busy||saved.isPending} onClick={toggle}><Bookmark size={20}/></button>{failed&&<small role="alert">Falha ao salvar a alteração.</small>}</>:<Link to="/login" state={{from:{pathname:'/comunidade'}}} aria-label="Entre para salvar" title="Entre para salvar"><Bookmark size={20}/></Link>;
}
