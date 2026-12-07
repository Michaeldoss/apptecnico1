import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { documentLabel, extras, verificationError, type Category, type Review } from './model';

export default function ReviewQueue({id}: {id: string}) {
  const cache=useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const queue = useQuery({
    queryKey:['verification-queue',id], enabled:open, gcTime:0, retry:false,
    queryFn:async () => {
      const {data,error}=await supabase.rpc('fila_verificacao');
      if(error) throw error;
      return data as unknown as Review[];
    },
  });
  async function download(row: Review, category: Category) {
    setBusy(true); setNote('');
    try {
      const {data,error}=await supabase.rpc('ler_prova_cadastro',{p_conta:row.conta,p_categoria:category,p_versao:row.versao});
      if(error) throw error;
      const file = data as {formato:string;arquivo:string};
      const bytes=Uint8Array.from(atob(file.arquivo), c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
      const a=document.createElement('a'); a.href=url; a.download=category+'.'+file.formato;
      a.click(); window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e) {setNote(verificationError(e));} finally {setBusy(false);}
  }
  async function decide(e: FormEvent<HTMLFormElement>, row: Review) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const approve=form.get('decisao')==='aprovar';
    setBusy(true); setNote('');
    try {
      const {error}=await supabase.rpc('decidir_documentos',{p_conta:row.conta,p_versao:row.versao,p_aprovar:approve,p_itens:approve?form.getAll('bonus').map(String):[],p_motivo:String(form.get('motivo')??'')});
      if(error) throw error;
      await Promise.all([queue.refetch(),cache.invalidateQueries({queryKey:['social-profile']})]); setNote(approve?'Identidade aprovada.':'Correção solicitada.');
    } catch(err) {setNote(verificationError(err));} finally {setBusy(false);}
  }
  return <section className="id-review">
    <button type="button" className="ux-link" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Fechar':'Abrir'} fila de revisão cadastral</button>
    {open && <><h3>Cadastros para conferência</h3>
      <p>Confira titularidade, autenticidade no emissor, endereço e vínculo do representante. Para técnicos, confira também a qualificação informada.</p>
      <button type="button" className="ux-link" onClick={()=>void queue.refetch()}>Atualizar fila</button>
      {queue.isError ? <p role="alert">Não foi possível consultar a fila.</p> : queue.isPending ? <p>Consultando…</p> : !queue.data.length ? <p>Nenhum cadastro de outra pessoa aguarda sua análise.</p> : queue.data.map(row=>
        <details key={row.conta+row.versao}><summary>{row.nome} · {row.perfil} · {row.pessoa}{row.complemento_em_analise?' · Complementos':''}</summary>
          <dl>{[[row.pessoa==='PF'?'CPF':'CNPJ',row.documento],['Dados do perfil para comparação',row.cadastro],['Representante',row.responsavel],['CPF do representante',row.cpf_responsavel],['Constituição',row.constituicao],['Vínculo',row.vinculo],['Inscrição estadual',row.inscricao_estadual],['Atividade',row.atividade],['Emissor',row.emissor],['Registro',row.registro]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <ul>{row.arquivos.map(category=><li key={category}><button className="ux-link" disabled={busy} onClick={()=>void download(row,category)}>Baixar {documentLabel(category,row).toLowerCase()}</button></li>)}</ul>
          <form className="id-form" onSubmit={e=>void decide(e,row)}>{row.arquivos.filter(k=>extras.includes(k)).map(k=><label className="id-bonus" key={k}><input type="checkbox" name="bonus" value={k}/>Comprovante conferido para pontuar · {documentLabel(k,row)}</label>)}
            <label>Decisão<select name="decisao" required defaultValue=""><option disabled value="">Selecione</option><option value="corrigir">Solicitar correção</option><option value="aprovar">{row.complemento_em_analise?'Concluir conferência dos complementos':'Aprovar titularidade'}</option></select></label>
            <label>Parecer visível ao titular<textarea name="motivo" required minLength={5} maxLength={500} placeholder="Informe o que foi conferido ou o que precisa ser corrigido."/></label>
            <button className="ux-primary" disabled={busy}>Registrar decisão</button>
          </form>
        </details>)}
      <p role="status">{note}</p></>}
  </section>;
}
