import { useState, type FormEvent } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { quoteClosed, stepError } from '@/lib/service-workflow';
import type { TrackedOrder } from './OrderJourney';

export default function VisitFee({order,technician=false}:{order:TrackedOrder;technician?:boolean}) {
  const {user}=useAuth();
  const cache=useQueryClient();
  const [edit,setEdit]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const key=['taxa-visita',order.id,user?.id];
  const q=useQuery({queryKey:key,enabled:!!user,refetchInterval:15000,queryFn:async()=>{
    const r=await supabase.from('taxas_visita_os').select('*').eq('ordem_id',order.id).order('proposta_em',{ascending:false}).limit(1).maybeSingle();
    if(r.error) throw r.error;
    return r.data;
  }});
  const fee=q.data;
  if (!technician && q.isSuccess && !fee) return null;
  const locked=!!order.mediacao_ativa || (quoteClosed(order.status) && order.status!=='contestada');
  const canPropose=technician && !locked && (!fee || fee.decisao==='recusada');
  const canRecord=technician && order.houve_chegada && !locked && fee?.tipo==='diagnostico' && fee.decisao==='aprovada' && !fee.realizada_em;
  async function act(action:string,form?:FormData) {
    if(busy) return;
    if(order.mediacao_ativa) return;
    setBusy(true);setMessage('');
    try {
      const {error}=action==='confirmar' && fee ? await supabase.rpc('confirmar_execucao_taxa_os',{p_taxa:fee.id}) : await supabase.rpc('taxa_avulsa_os',{
        p_ordem:order.id,p_acao:action,...(fee?{p_taxa:fee.id}:{}),
        ...(action==='propor' && form?{p_tipo:String(form.get('tipo')),p_valor:Number(form.get('valor'))}:{}),
        ...(form?{p_descricao:String(form.get('descricao')||'').trim()}:{}),
      });
      if(error) throw error;
      setEdit(false);
      setMessage(({propor:'Taxa enviada para o aceite do cliente.',aprovar:'Seu aceite da taxa foi registrado.',recusar:'Recusa registrada.',registrar:'Execução registrada.',confirmar:'Você confirmou que o serviço da taxa foi realizado.'})[action]||'Salvo.');
    } catch(error) {setMessage(stepError(error));}
    finally {await Promise.all([q.refetch(),cache.invalidateQueries({queryKey:['customer-orders']}),
      cache.invalidateQueries({queryKey:['technician-assigned-orders']}),cache.invalidateQueries({queryKey:['rastreio-historico']})]);setBusy(false);}
  }
  const submit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();void act(canPropose?'propor':'registrar',new FormData(e.currentTarget));};
  return <section className="oj-fee"><h3>Taxa de visita ou diagnóstico</h3>
    {q.isPending?<p>Consultando taxa…</p>:q.isError?<p role="alert">Falha ao consultar a taxa. <button className="ux-link" onClick={()=>void q.refetch()}>Tentar novamente</button></p>:<>
      {fee && <><p><strong>{fee.tipo==='visita'?'Visita':'Diagnóstico'} · {formatCurrency(fee.valor)}</strong> · {fee.decisao==='pendente'?(locked?'Sem aceite registrado':'Aguardando aceite separado'):fee.decisao==='aprovada'?'Aprovada pelo cliente':'Recusada'}</p>
        <p>{fee.descricao}</p>{fee.realizada_em && <p>Execução registrada em {new Date(fee.realizada_em).toLocaleString('pt-BR')}. {fee.comprovacao}</p>}</>}
      {fee?.realizada_em && fee.decisao==='aprovada' && <p>{fee.confirmada_cliente_em ? 'Execução confirmada pelo cliente.' : order.mediacao_ativa ? 'Confirmação pausada durante a mediação.' : technician ? 'Aguardando o cliente confirmar a execução da taxa.' : <button className="ux-secondary" disabled={busy} onClick={()=>void act('confirmar')}>Confirmar que recebi {fee.tipo==='visita'?'a visita':'o diagnóstico'} de {formatCurrency(fee.valor)}</button>}</p>}
      {technician && !locked && fee?.decisao==='aprovada' && !fee.realizada_em && !order.houve_chegada && <p>Registre a chegada ao local para comprovar a visita ou iniciar o diagnóstico.</p>}
      {(canPropose || fee?.decisao==='pendente') && <p>A taxa faz parte do valor total. Se o chamado encerrar por falta de peças, o cliente recebe o valor retido de volta, descontada apenas a taxa aprovada separadamente e com execução confirmada pelo cliente.</p>}
      {!technician && fee?.decisao==='pendente' && !locked && <div className="ux-inline">
        <button className="ux-primary" disabled={busy} onClick={()=>void act('aprovar')}>Aprovar taxa de {formatCurrency(fee.valor)}</button>
        <button className="ux-secondary" disabled={busy} onClick={()=>void act('recusar')}>Recusar taxa</button></div>}
      {(canPropose || canRecord) && (!edit ? <button className="ux-link" onClick={()=>setEdit(true)}>{canPropose?'Propor taxa separada':'Registrar execução da taxa'}</button>:
        <form className="ux-form" onSubmit={submit}>
          {canPropose && <><label>Tipo<select name="tipo"><option value="visita">Visita</option><option value="diagnostico">Diagnóstico</option></select></label>
            <label>Valor incluído no total (R$)<input type="number" name="valor" step=".01" min=".01" max="99999999.99" required/></label></>}
          <label>{canPropose?'O que essa taxa cobre?':'Descreva o diagnóstico ou a visita realizada'}<textarea name="descricao" minLength={10} maxLength={500} required/></label>
          <div className="ux-inline"><button className="ux-primary" disabled={busy}>{canPropose?'Enviar para aceite':'Salvar registro'}</button>
            <button type="button" className="ux-link" onClick={()=>setEdit(false)} disabled={busy}>Voltar</button></div>
        </form>)}
      {message && <p role="status">{message}</p>}</>}
  </section>;
}
