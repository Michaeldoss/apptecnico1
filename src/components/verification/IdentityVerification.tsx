import FormAutofill from '@/components/address/FormAutofill';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FileCheck2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { documentLabel, extras, myVerification, requiredFiles, stages, verificationError, type Area, type Category } from './model';
import { basicScore, profileScore, type ScoreContact } from './profileScore';
import ReviewQueue from './ReviewQueue';
import './verification.css';

function defaultPerson(area: Area, document?: string | null) {
  return area === 'loja' || document?.replace(/[./\s-]/g, '').length === 14 ? 'PJ' : 'PF';
}
function identityFields(form: HTMLFormElement) {
  return Object.fromEntries(Array.from(new FormData(form), ([key, val]) => [key, String(val)]));
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

export default function IdentityVerification({ id, area, contact, contactDraft }: {
  id: string; area: Area; contact: ScoreContact; contactDraft: ScoreContact | null;
}) {
  const cache=useQueryClient();
  const info = useQuery({queryKey: ['identity-verification', id], queryFn: myVerification, staleTime: 0, retry: false});
  const data = info.data;
  const sheet = data?.ficha;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [person, setPerson] = useState<'PF' | 'PJ'>();
  const [identityDraft, setIdentityDraft] = useState<Record<string, string> | null>(null);
  const dirty = identityDraft !== null;
  const name = contact.nome ?? '';
  const documentNumber = contact.documento ?? '';
  const [confirmEdit, setConfirmEdit] = useState(false);
  const savedPerson = sheet?.pessoa ?? defaultPerson(area, documentNumber);
  const personType = area === 'loja' ? 'PJ' : person ?? savedPerson;
  const locked = sheet?.estado === 'analise' || sheet?.estado === 'aprovado';
  const needed = requiredFiles(sheet?.pessoa ?? personType, sheet?.vinculo);
  const attached = data?.arquivos ?? [];
  const supplemental = sheet?.estado==='aprovado';
  const inReview = sheet?.estado==='analise' || sheet?.complemento_em_analise;
  const visible = supplemental ? extras : [...needed,...extras];
  const ready = !!sheet && !inReview && (supplemental ? attached.length>0 : needed.every(c => attached.includes(c)));
  const score = profileScore(contact, sheet ?? {pessoa: savedPerson}, requiredFiles(savedPerson, sheet?.vinculo), attached, sheet);
  const editing = dirty || !!contactDraft;
  const liveContact = {...contact, ...contactDraft};
  const draftPerson = identityDraft ? personType : sheet?.pessoa ?? defaultPerson(area, liveContact.documento);
  const liveIdentity = identityDraft ?? sheet ?? {};
  const preview = editing ? basicScore(liveContact, {...liveIdentity, pessoa: draftPerson}) : null;
  function readIdentity(form: HTMLFormElement) {
    setIdentityDraft(identityFields(form));
  }
  async function act(fn: () => PromiseLike<{ error: unknown }>, success: string) {
    if (busy) return;
    setBusy(true); setNotice('');
    try {
      const result = await fn();
      if (result.error) throw result.error;
      await Promise.all([info.refetch(),cache.invalidateQueries({queryKey:['social-profile']})]);
      setIdentityDraft(null); setPerson(undefined); setConfirmEdit(false);
      setNotice(success);
    } catch (e) { setNotice(verificationError(e)); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = identityFields(event.currentTarget);
    void act(() => supabase.rpc('salvar_identificacao', {p_versao:sheet?.versao ?? 0,p_dados:fields}), 'Identificação salva. Confira os comprovantes abaixo.');
  }
  function upload(category: Category, file?: File) {
    if (!file || !sheet) return;
    if (file.size > 2097152 || !file.size) {setNotice('Escolha um arquivo de até 2 MB.'); return;}
    void act(async () => supabase.rpc('anexar_prova_cadastro', {p_categoria:category,p_arquivo:await readFile(file),p_versao:sheet.versao}), 'Comprovante salvo.');
  }
  return <section className="id-panel" id="identidade" aria-labelledby="identity-title">
    <header className="id-heading"><div><ShieldCheck aria-hidden="true"/><h2 id="identity-title">Identidade e documentos</h2></div>
      {data && <span className="id-state" data-stage={sheet?.estado}>{sheet ? stages[sheet.estado] : 'A preencher'}</span>}
    </header>
    {info.isError ? <p role="alert">Não foi possível consultar sua ficha. <button className="ux-link" onClick={()=>void info.refetch()}>Tentar novamente</button></p>
      : !data ? <p role="status">Consultando sua verificação…</p> : <>
      <p className="id-private"><LockKeyhole size={16}/> Os comprovantes são privados. Um revisor confere a titularidade e os documentos do seu perfil. <Link to="/privacy">Privacidade</Link></p>
       {data.exigida && sheet?.estado!=='aprovado' && <p className="id-note">{area==='tecnico'?'Conclua a verificação para enviar orçamentos e fechar novos serviços.':area==='loja'?'Conclua a verificação para publicar produtos e receber novos pedidos.':'Conclua a verificação para confirmar compras e contratar serviços.'}</p>}
      <section className="id-score" aria-labelledby="profile-score-heading">
        <div><strong id="profile-score-heading">Pontuação do perfil</strong><b aria-live="polite">{score.total} / 100</b></div>
        <progress aria-label="Pontuação do perfil salvo" value={score.total} max={100}/>
        {preview && <p role="status">Dados em edição · {preview[0].earned + preview[1].earned} de 40 pontos em identificação e contato. Salve o formulário para atualizar o total.</p>}
        <dl>{score.groups.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.earned} / {item.max}</dd></div>)}</dl>
        <details><summary>Como ganhar pontos</summary>
          <p>Nome e CPF ou CNPJ já contam no cadastro. Para pessoa jurídica, os dados do representante, a constituição e o vínculo também pontuam. Cada campo de contato e endereço soma separadamente.</p>
          {score.groups.slice(0, 2).map(item => item.missing.length > 0 && <p key={item.label}><strong>{item.label}</strong> · Itens pendentes · {item.missing.join(', ')}.</p>)}
          <p>Cada comprovante obrigatório enviado rende parte dos 10 pontos. A aprovação da identidade acrescenta 20. A selfie conferida vale 15, e um certificado, registro ou comprovante de atividade conferido vale outros 15.</p>
        </details>
      </section>
      {sheet?.parecer_complemento && <p className="id-note">Revisão dos complementos · {sheet.parecer_complemento}</p>}
      {sheet?.motivo && <p className="id-note"><strong>Parecer da revisão</strong> {sheet.motivo}</p>}
      {locked && sheet ? <div className="id-summary">
        <h3>{sheet.nome}</h3><p>{sheet.pessoa === 'PF' ? 'CPF' : 'CNPJ'} com final {sheet.documento.slice(-4)}</p>
        <p>{sheet.estado==='analise' ? 'Sua ficha está na fila de conferência. Consulte aqui o resultado.' : 'A identificação principal foi aprovada. Você pode complementar o perfil abaixo.'}</p>
        {!confirmEdit ? <button className="ux-link" onClick={()=>setConfirmEdit(true)}>Corrigir identificação</button> :
          <div><p>Ao reabrir, você precisará enviar a ficha para uma nova análise. Uma aprovação anterior perde a validade.</p>
            <button className="ux-primary" disabled={busy} onClick={()=>void act(()=>supabase.rpc('encaminhar_cadastro',{p_versao:sheet.versao,p_reabrir:true}),'Ficha reaberta.')}>Reabrir ficha</button>{' '}
            <button className="ux-link" onClick={()=>setConfirmEdit(false)}>Voltar</button></div>}
      </div> : <>
        <form key={sheet?.versao ?? 0} onSubmit={save} onChange={e=>readIdentity(e.currentTarget)} className="id-form">
          <fieldset disabled={busy}><legend>Identificação do titular</legend><div className="id-grid">
            <label>Tipo de pessoa<select name="pessoa" value={personType} onChange={e=>setPerson(e.target.value as 'PF'|'PJ')}>{area!=='loja' && <option value="PF">Pessoa física</option>}<option value="PJ">Pessoa jurídica</option></select></label>
            <label>{personType==='PJ'?'CNPJ':'CPF'}<input name="documento" defaultValue={sheet?.documento ?? documentNumber} maxLength={18} required autoCapitalize="characters"/></label>
            <label>{personType==='PJ'?'Razão social':'Nome completo no documento'}<input name="nome" defaultValue={sheet?.nome ?? name} minLength={3} maxLength={160} required/></label>
            {personType==='PJ' && <label>Nome do representante legal<input name="responsavel" defaultValue={sheet?.responsavel} minLength={3} maxLength={160} required/></label>}
            {personType==='PJ' && <>
              <FormAutofill onFilled={readIdentity} cnpj="documento" address={false} fields={{razao:'nome',atividade:'atividade'}}/>
              <label>CPF do representante<input name="cpf_responsavel" maxLength={14} required defaultValue={sheet?.cpf_responsavel}/></label>
              <label>Constituição da empresa<select name="constituicao" required defaultValue={sheet?.constituicao || ''}>
                <option value="">Selecione</option><option value="sociedade">Sociedade</option><option value="mei">MEI</option><option value="individual">Empresário individual</option><option value="outra">Outra pessoa jurídica</option>
              </select></label>
              <label>Vínculo do representante<select name="vinculo" required defaultValue={sheet?.vinculo || ''}>
                <option value="">Selecione</option><option value="titular">Titular, sócio ou administrador</option><option value="procurador">Procurador</option></select></label>
              <label>Inscrição estadual (se aplicável)<input name="inscricao_estadual" maxLength={30} defaultValue={sheet?.inscricao_estadual}/></label>
            </>}
            {area==='tecnico' && <>
              <label>Formação ou experiência (opcional)<input name="atividade" defaultValue={sheet?.atividade} maxLength={240} placeholder="Ex.: manutenção de impressoras industriais"/></label>
              <label>Instituição ou fabricante certificador<input name="emissor" defaultValue={sheet?.emissor} maxLength={160}/></label>
              <label>Registro profissional, se aplicável<input name="registro" defaultValue={sheet?.registro} maxLength={100} placeholder="Conselho, UF e número"/></label>
            </>}
            {area==='loja' && <label>Ramo de atividade<input name="atividade" defaultValue={sheet?.atividade} maxLength={240} placeholder="Ex.: peças e suprimentos de impressão"/></label>}
          </div></fieldset>
          {sheet && dirty && <p>Alterar o titular, o documento ou o representante exige anexar os comprovantes novamente.</p>}
          <button className="ux-primary" disabled={busy || (!!sheet && !dirty)}>Salvar identificação</button>
        </form>
      </>}
      {sheet?.estado!=='analise' && <div className="id-files"><h3>{supplemental?'Complementar o perfil':'Comprovantes'}</h3>
          <p>A selfie é opcional. Se quiser os pontos, envie uma foto com seu rosto e seu documento lado a lado para conferência pelo revisor. Você também pode reunir certificados e referências em um PDF, ocultando dados de terceiros.</p>
          {sheet?.complemento_em_analise && <p role="status">Complementos enviados para análise.</p>}
          <p>Antes de enviar, confira o telefone e o endereço nos <a className="ux-link" href="#contato-cadastral">dados de contato do perfil</a>.</p>
          <p>{sheet ? 'Envie PDF, JPG ou PNG de até 2 MB por item. Oculte informações de terceiros sem relação com a conferência.' : 'Salve a identificação para habilitar o envio.'}</p>
          {visible.map(category=><div className="id-file" key={category}><span><FileCheck2 size={18}/>{documentLabel(category,sheet)}</span>
            <div><small>{sheet?.complementos_aprovados.includes(category)?'Conferido':attached.includes(category)?'Recebido':extras.includes(category)?'Opcional':'Obrigatório'}</small>
              <label className={'id-upload'+(!sheet || busy || dirty || inReview || sheet.complementos_aprovados.includes(category) ? ' is-disabled':'')}>{attached.includes(category)?'Substituir':'Anexar'}
                <input aria-label={'Anexar '+documentLabel(category,sheet)} type="file" accept={category==='selfie'?'image/jpeg,image/png':'.pdf,.jpg,.jpeg,.png'} capture={category==='selfie'?'user':undefined} disabled={!sheet || busy || dirty || inReview || sheet.complementos_aprovados.includes(category)} onChange={e=>{upload(category,e.target.files?.[0]); e.target.value='';}}/></label>
              {sheet && attached.includes(category) && <button className="ux-link" disabled={busy || dirty || inReview} onClick={()=>void act(()=>supabase.rpc('anexar_prova_cadastro',{p_categoria:category,p_arquivo:null,p_versao:sheet.versao}),'Comprovante removido.')}>Remover</button>}
            </div></div>)}
          <button className="ux-primary" disabled={busy || dirty || !ready} onClick={()=>sheet && void act(()=>supabase.rpc('encaminhar_cadastro',{p_versao:sheet.versao,p_reabrir:false}),'Ficha enviada para análise.')}>Enviar para análise</button>
        </div>}
      <Link className="ux-link" to={({loja:'/loja/financeiro',tecnico:'/tecnico/pagamentos',cliente:'/cliente/pagamentos'}[area])+'#conta-recebimento'}>Gerenciar conta para recebimento</Link>
      {data.revisor && <ReviewQueue id={id}/>}
    </>}
    <p role="status" aria-live="polite">{busy ? 'Salvando…' : notice}</p>
  </section>;
}
