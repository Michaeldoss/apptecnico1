import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/context/AuthContext';
export function useCommunityPreference(){
  const {user}=useAuth();
  return useQuery({queryKey:['community-preference',user?.id],enabled:!!user,staleTime:60000,queryFn:async()=>{
    const {data,error}=await supabase.from('preferencias_comunidade').select('exibir').eq('usuario',user!.id).maybeSingle();
    if(error)throw error;
    return data?.exibir??true;
  }});
}
export function CommunityPreference(){
  const pref=useCommunityPreference(),cache=useQueryClient(),{user}=useAuth();
  const change=useMutation({mutationFn:async(value:boolean)=>{
    const {error}=await supabase.from('preferencias_comunidade').upsert({usuario:user!.id,exibir:value});
    if(error)throw error;
    return value;
  },onSuccess:value=>cache.setQueryData(['community-preference',user?.id],value)});
  return <section className="ux-order-sheet"><h2>Comunidade no painel</h2>
    <label><input type="checkbox" role="switch" checked={pref.data===true} disabled={!pref.isSuccess||change.isPending}
      onChange={e=>change.mutate(e.target.checked)}/> Mostrar a aba Comunidade</label>
    <p>Ao desabilitar, a aba sai do seu painel. Seu perfil e suas publicações continuam visíveis na Comunidade.</p>
    {pref.isError&&<button onClick={()=>pref.refetch()}>Tentar carregar preferência</button>}
    {change.isError&&<p role="alert">Não foi possível salvar a preferência.</p>}</section>;
}
