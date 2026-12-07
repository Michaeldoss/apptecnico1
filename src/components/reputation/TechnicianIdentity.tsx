import { UserRound } from 'lucide-react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { publicPhoto } from '@/lib/marketplace';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { serviceTypeLabels } from '@/types/technician';
import './technician-social.css';

export function useTechnicianPreviews(ids: string[]) {
  const keys=Array.from(new Set(ids)).sort();
  return useQuery({
    queryKey:['technician-card-previews',keys],enabled:!!keys.length,staleTime:30000,
    queryFn:async()=>{
      const {data,error}=await supabase.rpc('technician_card_previews',{p_ids:keys});
      if(error) throw error;
      return new Map(data.map(row=>[row.id,row]));
    },
  });
}

export const skillLabel=(skill:string)=>equipmentTypeLabels[skill as EquipmentType] ?? serviceTypeLabels[skill] ?? skill;

export function coverPhoto(id:string,skills:string[]=[]) {
  const category=equipmentCategories.find(group=>group.types.some(type=>skills.includes(type)));
  const covers:Record<string,string>={printers:'impressora',finishing:'recorte-720',cnc:'laser-720',others:'costura'};
  const defaults=['componentes','impressora','recorte-720','impressao-textil-720','oficina'];
  const seed=Array.from(id).reduce((sum,char)=>sum+char.charCodeAt(0),0);
  return '/fotografia/'+(category ? covers[category.id] : defaults[seed%defaults.length])+'.webp';
}

export function TechnicianAvatar({photo,name}:{photo?:string|null;name:string}) {
  const [failed,setFailed]=useState<string|null>(null);
  return <span className="ts-avatar">{publicPhoto(photo) && photo!==failed
    ? <img alt={'Foto de '+name} src={photo} loading="lazy" onError={()=>setFailed(photo)}/>
    : <UserRound aria-hidden="true" strokeWidth={1.45}/>}</span>;
}

export function scoreLabel(score:number) {
  return score>=4.95 && score<5 ? '4,9+' : score.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
}
export function RatingStars({score}:{score:number|null}) {
  const percent=20*Math.min(5,Math.max(0,score ?? 0));
  return <span className="ts-stars" aria-hidden="true"><span>★★★★★</span>
    <span className="ts-stars-fill" style={{width:percent+'%'}}>★★★★★</span></span>;
}
export function TechnicianRating({mean,count}:{mean:number|null;count:number}) {
  const score=count>0?mean:null;
  return <span className="ts-rating">
    {score!==null && <strong aria-label={scoreLabel(score)+' de 5 estrelas'}>{scoreLabel(score)}</strong>}
    <RatingStars score={score}/><span>{count>0?count+(count===1?' avaliação':' avaliações'):'Sem avaliações'}</span>
  </span>;
}
