import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Landmark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { verificationError } from '@/components/verification/model';
import '@/components/verification/verification.css';

type Summary = {titular:string;documento_final:string;identidade_aprovada:boolean;
  conta:null|{banco:string;tipo:string;final:string;versao:string}};
const types = {corrente:'Corrente',poupanca:'Poupança',pagamento:'Pagamento'};
export default function ReceivingBank({profile}: {profile:string}) {
  const {user}=useAuth();
  const [editing,setEditing]=useState(false),[removing,setRemoving]=useState(false);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const info=useQuery({queryKey:['receiving-bank',user?.id],enabled:!!user,retry:false,queryFn:async()=>{
    const {data,error}=await supabase.rpc('conta_recebimento');if(error)throw error;
    return data as unknown as Summary|null;
  }});
  const holder=info.data, bank=holder?.conta;
  async function submit(e?:FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if(!holder || busy) return;
    const form=e?.currentTarget;
    const values=form ? Object.fromEntries(new FormData(form)) : null;
    const details=values?{
      banco:String(values.banco).trim(),tipo:String(values.tipo),agencia:String(values.agencia).trim(),
      conta:String(values.conta).trim(),titular_documento:String(values.documento).replace(/[./\s-]/g,'').toUpperCase(),
    }:null;
    setBusy(true);setNotice('');
    try {
      const {error}=await supabase.rpc('alterar_conta_recebimento',{p_banco:details,p_versao:bank?.versao ?? null});
      if(error)throw error;
      form?.reset();setEditing(false);setRemoving(false);await info.refetch();
      setNotice(details?'Conta cadastrada. A habilitação do repasse depende do provedor.':'Conta removida.');
    } catch(err) {setNotice(verificationError(err));}
    finally {setBusy(false);}
  }
  return <section className="id-panel" id="conta-recebimento"><header className="id-heading"><div><Landmark aria-hidden="true"/><h2>Conta para recebimento</h2></div></header>
    {info.isPending?<p>Consultando titular…</p>:info.isError?<button className="ux-link" onClick={()=>void info.refetch()}>Tentar consultar novamente</button>:!holder?
      <p>Primeiro salve a identificação do titular. <Link className="ux-link" to={profile+'#identidade'}>Abrir meu perfil</Link></p>:<>
      <p><strong>{holder.titular}</strong> · Documento com final {holder.documento_final} · {holder.identidade_aprovada?'Identidade aprovada':'Identidade pendente de conferência'}</p>
      {bank && <p>Banco {bank.banco} · {types[bank.tipo as keyof typeof types]} · Conta com final {bank.final}</p>}
      <p className="id-private">O repasse automático ainda aguarda integração bancária de produção. Este cadastro não movimenta saldo.</p>
      {!editing && !removing && <div className="ux-inline"><button className="ux-secondary" onClick={()=>setEditing(true)}>{bank?'Alterar conta':'Cadastrar conta'}</button>
        {bank && <button className="ux-link" onClick={()=>setRemoving(true)}>Remover conta</button>}</div>}
      {removing && <div><p>Remover o destino bancário cadastrado?</p><button className="ux-secondary" disabled={busy} onClick={()=>void submit()}>Confirmar remoção</button>{' '}<button className="ux-link" disabled={busy} onClick={()=>setRemoving(false)}>Voltar</button></div>}
      {editing && <form className="id-form" onSubmit={submit} autoComplete="off"><fieldset disabled={busy}><legend>Dados da conta do titular</legend><div className="id-grid">
        <label>Código do banco<input name="banco" list="bancos-compe" placeholder="Ex.: 001" required pattern="[0-9]{3}" maxLength={3} inputMode="numeric"/>
        <datalist id="bancos-compe">{[['001','Banco do Brasil'],['033','Santander'],['077','Inter'],['104','Caixa'],['237','Bradesco'],['260','Nubank'],['341','Itaú'],['748','Sicredi'],['756','Sicoob']].map(([v,n])=><option key={v} value={v}>{n}</option>)}</datalist></label>
        <label>Tipo de conta<select name="tipo">{Object.entries(types).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
        <label>Agência<input name="agencia" required maxLength={8} placeholder="0001"/></label><label>Conta com dígito, se houver<input name="conta" required maxLength={20} placeholder="12345-6"/></label>
        <label>Confirme o CPF ou CNPJ do titular da conta<input name="documento" required maxLength={18}/></label>
      </div></fieldset>
      <div><button className="ux-primary" disabled={busy}>Salvar conta bancária</button>{' '}<button type="button" className="ux-link" disabled={busy} onClick={()=>setEditing(false)}>Cancelar</button></div></form>}
      </>}
    <p role="status">{busy?'Salvando…':notice}</p>
  </section>;
}
