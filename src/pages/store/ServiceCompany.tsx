import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ClipboardList, CreditCard, MapPin, MessageSquare, Bell, Wrench } from 'lucide-react';
import StoreLayout from '@/components/layout/StoreLayout';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { equipmentTypeLabels } from '@/types/equipment';
import { servicePoint } from '@/lib/service-location';
import ServiceBase from '@/components/technician/ServiceBase';
import ServiceCoverage from '@/components/technician/ServiceCoverage';
import TeamMembers from '@/components/assistance/TeamMembers';
import { serviceError, useStoreTeam } from '@/components/assistance/team';
import '@/components/assistance/service-team.css';

const links=[
  {to:'servicos',label:'Chamados',icon:Wrench},{to:'agenda',label:'Agenda',icon:CalendarDays},
  {to:'mensagens',label:'Mensagens',icon:MessageSquare},{to:'avisos',label:'Avisos',icon:Bell},
  {to:'ordens-servico',label:'Ordens de serviço',icon:ClipboardList},{to:'rastreamento',label:'Rastreamento',icon:MapPin},
  {to:'pagamentos',label:'Recebimentos',icon:CreditCard},
];
function ServiceSettings({id}:{id:string}) {
  const cache=useQueryClient();
  const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const profile=useQuery({queryKey:['editable-profile','tecnico',id,'assistencia'],queryFn:async()=>{
    const {data,error}=await supabase.from('tecnicos').select('nome,cidade,estado,latitude,longitude,especialidades').eq('id',id).single();
    if(error)throw error;return data;
  }});
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;setBusy(true);setNotice('');
    const skills=new FormData(e.currentTarget).getAll('equipamento').map(String);
    try{
      const {error}=await supabase.from('tecnicos').update({especialidades:skills}).eq('id',id).select('id').single();
      if(error)throw error;
      await Promise.all([profile.refetch(),...['social-profile','directory','order-technician-options'].map(k=>cache.invalidateQueries({queryKey:[k]}))]);setNotice('Especialidades salvas.');
    }catch(err){setNotice(serviceError(err));}finally{setBusy(false);}
  }
  if(profile.isPending)return <p role="status">Consultando base da assistência…</p>;
  if(profile.isError)return <button className="ux-link" onClick={()=>void profile.refetch()}>Recarregar base e especialidades</button>;
  const p=profile.data;
  return <><details className="ux-order-sheet sa-block"><summary>Especialidades e equipamentos</summary>
    <form className="ux-form" onSubmit={save}><fieldset className="ux-wide"><legend>Quais máquinas a empresa atende?</legend>
      <div className="ux-checks">{Array.from(new Set([...(p.especialidades ?? []),...Object.keys(equipmentTypeLabels)])).map(key=>
        <label key={key}><input name="equipamento" type="checkbox" value={key} defaultChecked={p.especialidades?.includes(key)}/>{equipmentTypeLabels[key as keyof typeof equipmentTypeLabels] ?? key}</label>)}</div></fieldset>
      <button className="ux-primary" disabled={busy}>Salvar especialidades</button>{notice && <p role="status">{notice}</p>}</form></details>
    <ServiceBase id={id} latitude={p.latitude} longitude={p.longitude}/>
    <ServiceCoverage id={id} city={p.cidade ?? ''} uf={p.estado ?? ''} hasBase={!!servicePoint(p.latitude,p.longitude)}/></>;
}
export default function ServiceCompany(){
  const {user}=useAuth();const team=useStoreTeam(),cache=useQueryClient();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function publish(enabled:boolean) {
    if(busy)return;setBusy(true);setMessage('');
    try {
      const {error}=await supabase.rpc('publicar_assistencia',{p_ativa:enabled});if(error)throw error;
      await Promise.all([team.refetch(),...['store-service-access','directory','social-profile','order-technician-options','technician-card-previews'].map(k=>cache.invalidateQueries({queryKey:[k]}))]);
      setMessage(enabled?'Sua assistência está publicada.':'Novos chamados pausados. A equipe pode seguir com os atendimentos já recebidos.');
    }catch(error){setMessage(serviceError(error));}finally{setBusy(false);}
  }
  return <StoreLayout title="Assistência técnica" subtitle="Ofereça serviços em nome da sua empresa e organize quem atende cada chamado.">
    {team.isPending ? <p role="status">Consultando assistência…</p> : team.isError ?
      <button className="ux-link" onClick={()=>void team.refetch()}>Tentar carregar assistência</button> : <>
      <section className="ux-order-sheet sa-block"><h2>{team.data?.publicada?'Assistência publicada':team.data?'Assistência pausada':'Oferecer assistência técnica'}</h2>
        <p>{team.data?.publicada?'Clientes encontram sua empresa na busca de técnicos. Marque a base no mapa e escolha as regiões atendidas.':team.data?'Você pode continuar os chamados recebidos e reabrir a agenda para novos clientes.':'Sua empresa aparece na busca de técnicos, recebe pedidos de orçamento e acumula avaliações pelos serviços prestados.'}</p>
        <div className="ux-inline">{team.data?.publicada && <Link className="ux-primary" to={'/perfil/tecnico/'+user.id}>Ver perfil da assistência</Link>}
          <button className={team.data?.publicada?'ux-secondary':'ux-primary'} disabled={busy} onClick={()=>void publish(!team.data?.publicada)}>
            {team.data?.publicada?'Pausar novos chamados':team.data?'Reativar assistência':'Ativar assistência técnica'}</button></div>
        {message && <p role="status">{message}</p>}
      </section>
      {team.data && <><nav className="sa-tools" aria-label="Operação da assistência">{links.map(({to,label,icon:Icon})=><Link key={to} to={'/tecnico/'+to}><Icon size={18}/>{label}</Link>)}</nav>
        <TeamMembers members={team.data.membros}/><ServiceSettings id={user.id}/></>}
    </>}
  </StoreLayout>;
}
