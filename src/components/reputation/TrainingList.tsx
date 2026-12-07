import { useState, type FormEvent } from 'react';
import { Award, GraduationCap } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Training } from '@/types/reputation';

export default function TrainingList({items,owner,refresh}:{items:Training[];owner:boolean;refresh:()=>Promise<unknown>}) {
  const [draft,setDraft]=useState<Training[]|null>(null);
  const [original,setOriginal]=useState<Training[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  function edit() {setOriginal(items);setDraft(items);setNotice('');}
  function change(index:number,key:keyof Training,value:string) {
    setDraft(rows=>rows?.map((item,i)=>i===index?{...item,[key]:value}:item) ?? null);
  }
  async function save(e:FormEvent) {
    e.preventDefault();if(!draft || busy)return;
    setBusy(true);setNotice('');
    try {
      const {error}=await supabase.rpc('save_profile_training',{p_items:draft,p_previous:original});
      if(error)throw error;
      await refresh();setDraft(null);setNotice('Formações publicadas.');
    }catch(error){setNotice((error as {message?:string}).message ?? 'Não foi possível salvar.');await refresh();}
    finally{setBusy(false);}
  }
  return <div className="np-training"><h2>Treinamentos e certificados</h2>
    {items.length>0 ? <><p>Formações informadas pelo técnico.</p><ul>{items.map((t,index)=><li key={index}>
      {t.kind==='certificado'?<Award aria-hidden="true"/>:<GraduationCap aria-hidden="true"/>}
      <div><small>{t.kind==='certificado'?'Certificado':'Treinamento'}</small><strong>{t.title}</strong>
        <span>{[t.issuer,t.year].filter(Boolean).join(' · ')}</span></div></li>)}</ul></>
      : <p>O técnico ainda não publicou formações nesta seção.</p>}
    {owner && (draft===null ? <button type="button" className="ux-secondary" onClick={edit}>Editar formações</button> :
      <form onSubmit={save}><fieldset disabled={busy}><legend>Formações do perfil</legend>
        {draft.map((t,i)=><div className="np-training-fields" key={i}>
          <label>Tipo<select value={t.kind} onChange={e=>change(i,'kind',e.target.value)}><option value="curso">Treinamento</option><option value="certificado">Certificado</option></select></label>
          <label>Título<input value={t.title} required minLength={2} maxLength={160} onChange={e=>change(i,'title',e.target.value)}/></label>
          <label>Instituição ou fabricante<input value={t.issuer} required minLength={2} maxLength={160} onChange={e=>change(i,'issuer',e.target.value)}/></label>
          <label>Ano de conclusão (opcional)<input type="number" value={t.year} min={1900} max={new Date().getFullYear()} onChange={e=>change(i,'year',e.target.value)}/></label>
          <button type="button" className="ux-link" onClick={()=>setDraft(draft.filter((_,idx)=>idx!==i))}>Remover da lista</button></div>)}
        {draft.length<40 && <button className="ux-secondary" type="button" onClick={()=>setDraft([...draft,{kind:'curso',title:'',issuer:'',year:''}])}>Adicionar formação</button>}
        <div className="ux-inline"><button className="ux-primary">Publicar formações</button><button type="button" className="ux-link" onClick={()=>setDraft(null)}>Cancelar</button></div>
      </fieldset></form>)}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
