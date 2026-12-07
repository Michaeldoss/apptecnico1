import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
export default function ReviewModeration(){
  const {user}=useAuth(),cache=useQueryClient();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const query=useQuery({queryKey:['review-moderation',user?.id],enabled:!!user,queryFn:async()=>{
    const r=await supabase.rpc('review_moderation',{p_review:null,p_hide:null});if(r.error)throw r.error;return r.data;
  }});
  async function decide(id:string,hide:boolean){
    setBusy(true); setMessage('');
    try{const r=await supabase.rpc('review_moderation',{p_review:id,p_hide:hide});if(r.error)throw r.error;
    await Promise.all([query.refetch(),cache.invalidateQueries({queryKey:['social-profile']}),cache.invalidateQueries({queryKey:['order-technician-options']}),cache.invalidateQueries({queryKey:['technician-card-previews']})]);setMessage('Denúncia analisada.');
    }catch{setMessage('Falha ao registrar a decisão. Atualize a fila.');}finally{setBusy(false);}
  }
  return <section className="ux-order-sheet"><h2>Denúncias de avaliações</h2>
    {query.isPending?<p>Carregando denúncias…</p>:query.isError?<button className="ux-link" onClick={()=>void query.refetch()}>Tentar carregar as denúncias</button>:query.data.length===0?<p>Nenhuma denúncia pendente para você.</p>:
    query.data.map((r,i)=><article key={r.id+r.filed_at+i}><strong>{r.score} de 5 estrelas</strong><p>{r.body}</p>{r.reply && <p>Resposta do perfil · {r.reply}</p>}<p>Motivo da denúncia · {r.reason}</p>
    <div className="ux-inline"><button disabled={busy} className="ux-secondary" onClick={()=>void decide(r.id,false)}>Manter avaliação</button>
    <button disabled={busy} className="ux-link" onClick={()=>void decide(r.id,true)}>Ocultar avaliação</button></div></article>)}{message && <p role="status">{message}</p>}</section>;
}
