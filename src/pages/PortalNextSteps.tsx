import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Camera, ChevronRight, MapPin, PackagePlus, Wrench, ImagePlus, Monitor } from 'lucide-react';
import { useCommunityPreference } from '@/components/layout/CommunityPreference';
import { areas, type Area } from '@/components/layout/navigation';
import { supabase } from '@/integrations/supabase/client';
import { publicPhoto } from '@/lib/marketplace';
import './portal-next-steps.css';

type Props = {area: Exclude<Area,'admin'>; id: string; equipmentCount?:number|null; activeProducts?:number|null; productCount?:number|null};

export default function PortalNextSteps({area,id,equipmentCount,activeProducts,productCount}:Props) {
  const pref=useCommunityPreference();
  const profile=useQuery({queryKey:['portal-presentation',area,id],queryFn:async()=>{
    const r=area==='loja'
      ? await supabase.rpc('storefront_profile',{p_id:id,p_offset:0})
      : await supabase.rpc('social_profile',{p_role:area,p_id:id,p_offset:0});
    if(r.error)throw r.error;
    return r.data;
  }});
  const coverage=useQuery({queryKey:['service-coverage',id],enabled:area==='tecnico',queryFn:async()=>{
    const r=await supabase.from('cobertura_tecnicos').select('cobertura_modo,cobertura_estados,cobertura_raio_km').eq('tecnico_id',id).maybeSingle();
    if(r.error)throw r.error;
    return r.data;
  }});
  const posts=useQuery({queryKey:['cm-my-counts',id],enabled:pref.data===true,queryFn:async()=>{
    const r=await supabase.rpc('meus_numeros_comunidade');
    if(r.error)throw r.error;
    return r.data;
  }});
  const steps=[];
  const profilePath=areas[area].profile;
  const p=profile.data;
  if(area==='tecnico'){
    if(p && (!p.city || !p.state))steps.push({icon:MapPin,label:'Informar cidade e estado da base',to:profilePath});
    if(p && !p.skills?.length)steps.push({icon:Wrench,label:'Selecionar suas especialidades',to:profilePath});
    if(coverage.isSuccess && !coverage.data)steps.push({icon:MapPin,label:'Definir sua região de atendimento',to:profilePath+'#area-de-atendimento'});
  }
  if(area==='cliente' && equipmentCount===0)steps.push({icon:Monitor,label:'Cadastrar sua primeira máquina',to:'/cliente/equipamentos'});
  if(area==='loja' && activeProducts===0 && productCount!=null){
    steps.push(productCount===0 ? {icon:PackagePlus,label:'Criar o primeiro anúncio',to:'/loja/products/create'} :
      {icon:PackagePlus,label:'Revisar produtos para colocar à venda',to:'/loja/products'});
  }
  if(p && !publicPhoto(p.image) && area!=='cliente'){
    steps.push({icon:Camera,label:area==='loja'?'Adicionar a logo da loja':'Adicionar sua foto profissional',
      to:'/perfil/'+area+'/'+id+(area==='tecnico'?'?aba=editar':'')});
  }
  if(pref.data && posts.data?.posts===0)steps.push({icon:ImagePlus,label:'Criar a primeira publicação na Comunidade',to:'/comunidade?criar=1'});
  if(!steps.length)return null;
  return <section className="portal-next">
    <h2>{area==='tecnico'?'Como ser encontrado':area==='loja'?'Prepare sua vitrine':'Primeiros passos'}</h2>
    <ul>{steps.map(({icon:Icon,label,to})=><li key={to+label}>
      <Link to={to}><Icon size={19} aria-hidden="true"/><span>{label}</span><ChevronRight size={17} aria-hidden="true"/></Link>
    </li>)}</ul>
  </section>;
}
