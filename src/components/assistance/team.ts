import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';

export interface MemberCard {
  nome:string; especialidade:string; apresentacao:string; formacao:string; experiencia:number|null; foto:string|null;
}
export interface Member extends MemberCard {id:string; versao:number; ativo:boolean; visivel:boolean}
export interface Team {publicada:boolean; membros:Member[]}
export interface Assignment {id:string|null; nome:string|null; especialidade:string|null}

export function useStoreTeam() {
  const {user,userType}=useAuth();
  return useQuery({
    queryKey:['store-service-team',user?.id],enabled:userType==='company' && !!user,
    queryFn:async()=>{
      const {data,error}=await supabase.rpc('equipe_da_loja',{p_loja:user!.id});
      if(error) throw error;
      return data;
    },
  });
}

export function serviceError(error:unknown) {
  return error && typeof error==='object' && 'message' in error ? String(error.message) : 'Não foi possível salvar. Tente novamente.';
}

export function useServiceAccess(){
  const {user,userType}=useAuth();
  return useQuery({queryKey:['store-service-access',user?.id],enabled:userType==='company' && !!user,staleTime:30000,queryFn:async()=>{
    const {data,error}=await supabase.rpc('minha_assistencia');
    if(error)throw error;
    return data;
  }});
}
