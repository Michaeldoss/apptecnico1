import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { prepareProductPhoto } from '@/lib/productPhoto';
import { TechnicianAvatar } from '@/components/reputation/TechnicianIdentity';
import { serviceError, type Member, type MemberCard } from './team';

export function MemberInfo({member:m}:{member:MemberCard}) {
  return <div className="sa-person"><TechnicianAvatar name={m.nome} photo={m.foto}/><div><strong>{m.nome}</strong>
    {m.especialidade && <p>{m.especialidade}</p>}{m.apresentacao && <p>{m.apresentacao}</p>}
    {m.experiencia!=null && <small>{m.experiencia} {m.experiencia===1?'ano':'anos'} de experiência</small>}
    {m.formacao && <p>Formação informada pela empresa · {m.formacao}</p>}</div></div>;
}
function MemberForm({initial,onClose}:{initial:Member;onClose:()=>void}) {
  const cache=useQueryClient();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);
    setBusy(true);setMessage('');
    try {
      const file=f.get('foto');
      const dados={nome:String(f.get('nome')).trim(),especialidade:String(f.get('especialidade')||''),formacao:String(f.get('formacao')||''),
        experiencia:f.get('experiencia')?Number(f.get('experiencia')):null,apresentacao:String(f.get('apresentacao')||''),
        visivel:f.has('visivel'),ativo:f.has('ativo'),...(file instanceof File && file.size?{foto:await prepareProductPhoto(file,240)}:f.has('retirar')?{foto:null}:{})};
      const {error}=await supabase.rpc('salvar_integrante',{p_id:initial.id,p_versao:initial.versao,p_dados:dados});
      if(error)throw error;
      await Promise.all([['store-service-team'],['social-profile'],['service-assignment']].map(queryKey=>cache.invalidateQueries({queryKey})));
      onClose();
    }catch(error){setMessage(serviceError(error));await cache.invalidateQueries({queryKey:['store-service-team']});}
    finally{setBusy(false);}
  }
  return <form className="ux-form sa-form" onSubmit={save}>
    <label>Nome do técnico<input required minLength={2} maxLength={100} name="nome" defaultValue={initial.nome}/></label>
    <details open={initial.versao>0 || undefined}><summary>Perfil profissional (opcional)</summary><div className="sa-fields">
      <label>Especialidades<input name="especialidade" maxLength={180} defaultValue={initial.especialidade}/></label>
      <label>Anos de experiência<input name="experiencia" type="number" min="0" max="80" step="1" defaultValue={initial.experiencia ?? ''}/></label>
      <label>Formações e certificados<textarea name="formacao" maxLength={300} defaultValue={initial.formacao}/></label>
      <label>Apresentação<textarea name="apresentacao" maxLength={500} defaultValue={initial.apresentacao}/></label>
      <label>Foto profissional<input type="file" name="foto" accept="image/jpeg,image/png,image/webp"/></label>
      {initial.foto && <label className="sa-check"><input type="checkbox" name="retirar"/>Remover foto</label>}
    </div></details>
    <label className="sa-check"><input type="checkbox" name="visivel" defaultChecked={initial.visivel}/> Mostrar este integrante no perfil público da assistência</label>
    <label className="sa-check"><input type="checkbox" name="ativo" defaultChecked={initial.ativo}/> Disponível para novos chamados</label>
    <div className="ux-inline"><button className="ux-primary" disabled={busy}>Salvar integrante</button>
    <button type="button" className="ux-secondary" disabled={busy} onClick={onClose}>Cancelar</button></div>
    {message && <p role="alert">{message}</p>}
  </form>;
}
export default function TeamMembers({members}:{members:Member[]}) {
  const [editing,setEditing]=useState<Member|null>(null);
  return <section className="ux-order-sheet sa-block"><h2>Equipe técnica</h2>
    <p>Para escalar alguém, basta o nome. Você escolhe quais fichas aparecem no perfil da empresa.</p>
    <ul className="sa-roster">{members.map(m=><li key={m.id}><div><strong>{m.nome}</strong><small>{m.ativo?(m.visivel?'Perfil público':'Uso interno'):'Inativo'}{m.especialidade && ' · '+m.especialidade}</small></div>
      <button type="button" className="ux-link" disabled={!!editing} onClick={()=>setEditing(m)}>Editar <span className="sr-only">{m.nome}</span></button></li>)}</ul>
    {editing ? <MemberForm key={editing.id} initial={editing} onClose={()=>setEditing(null)}/> :
    <button className="ux-secondary" onClick={()=>setEditing({id:crypto.randomUUID(),nome:'',especialidade:'',formacao:'',apresentacao:'',foto:null,experiencia:null,ativo:true,visivel:false,versao:0})}>Adicionar técnico</button>}
  </section>;
}
