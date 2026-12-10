import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { publicPhoto } from '@/lib/marketplace';
import { equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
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

export function TechnicianAvatar({photo,name}:{photo?:string|null;name:string}) {
  const [failed,setFailed]=useState<string|null>(null);
  const initials=name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR');
  return <span className="ts-avatar">{publicPhoto(photo) && photo!==failed
    ? <img alt={'Foto de '+name} src={photo} loading="lazy" onError={()=>setFailed(photo)}/>
    : <b aria-hidden="true">{initials}</b>}</span>;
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
    {score!=null && <RatingStars score={score}/>}<span>{count>0?count+(count===1?' avaliação':' avaliações'):'Sem avaliações'}</span>
  </span>;
}
