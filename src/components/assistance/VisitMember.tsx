import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { serviceError, useStoreTeam } from './team';

export default function VisitMember({order,manage,closed}:{order:string;manage:boolean;closed:boolean}) {
  const {user}=useAuth();const team=useStoreTeam();
  const selection=useQuery({queryKey:['service-assignment',user?.id,order],enabled:!!user,refetchInterval:30000,queryFn:async()=>{
    const {data,error}=await supabase.rpc('responsavel_da_visita',{p_ordem:order});if(error)throw error;return data;
  }});
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const current=selection.data;
  if(selection.isError)return <button className="ux-link" onClick={()=>void selection.refetch()}>Consultar responsável pela visita</button>;
  if(!current)return null;
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);setBusy(true);setNotice('');
    try{
      const {error}=await supabase.rpc('escalar_integrante',{p_ordem:order,p_integrante:String(f.get('membro'))||null,p_anterior:String(f.get('anterior'))||null});
      if(error)throw error;await selection.refetch();setNotice('Responsável atualizado. O cliente já pode consultar o nome no chamado.');
    }catch(error){setNotice(serviceError(error));await selection.refetch();}finally{setBusy(false);}
  }
  return <section className="sa-assignment"><strong>Técnico da visita</strong>
    <p>{current.nome || 'A empresa ainda vai indicar o responsável.'}{current.especialidade && ' · '+current.especialidade}</p>
    {manage && !closed && (team.isError?<button className="ux-link" onClick={()=>void team.refetch()}>Recarregar equipe</button>:
      team.data?.membros.some(m=>m.ativo) || current.id ? <form key={current.id ?? 'sem-escala'} onSubmit={save}>
      <input type="hidden" name="anterior" value={current.id ?? ''}/>
      <label>Escalar integrante<select name="membro" defaultValue={current.id ?? ''}><option value="">A definir</option>
        {team.data?.membros.filter(m=>m.ativo || m.id===current.id).map(m=><option key={m.id} value={m.id}>{m.nome}{!m.ativo?' (inativo)':''}</option>)}</select></label>
      <button className="ux-secondary" disabled={busy}>Salvar escala</button></form>
      : team.data && <Link className="ux-link" to="/loja/assistencia">Cadastrar integrante da equipe</Link>)}
    {notice && <p role="status">{notice}</p>}</section>;
}
