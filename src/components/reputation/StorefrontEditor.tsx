import { useId, useRef, useState, type FormEvent } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { prepareProductPhoto } from '@/lib/productPhoto';
import type { SocialProfile, StorefrontStyle } from '@/types/reputation';
import { analyzeLogo, type BrandFeatures } from './brandAnalysis';
import { suggestStorefront } from './storefrontSuggestions';
import { defaultStorefront, StoreHeader, storefrontBio } from './StoreHeader';

function Slider({label,value,min,max,unit,onChange}:{label:string;value:number;min:number;max:number;unit:string;onChange:(n:number)=>void}) {
  return <label className="store-slider"><span>{label}<b>{value}{unit}</b></span>
    <input type="range" aria-label={label} min={min} max={max} value={value} onChange={e=>onChange(Number(e.target.value))}/></label>;
}
type ImageKind = 'logo'|'cover';
type Part = ImageKind|'header'|'text';
const labels: Record<Part, {label:string;save:string;saved:string}> = {
  logo:{label:'Logo',save:'Salvar logo',saved:'Logo atualizada.'},
  cover:{label:'Capa',save:'Salvar capa',saved:'Capa atualizada.'},
  header:{label:'Cabeçalho',save:'Salvar cabeçalho',saved:'Cabeçalho atualizado.'},
  text:{label:'Textos da loja',save:'Salvar textos',saved:'Textos atualizados.'},
};
async function prepareImage(file:File,kind:ImageKind) {
  const limit=kind==='logo'?140000:420000;
  for(let width=kind==='logo'?600:1600; width>=160; width=Math.floor(width*0.78)) {
    const image=await prepareProductPhoto(file,width);
    if(image.startsWith('data:image/webp;base64,') && image.length<=limit) return image;
  }
  throw Error('Não foi possível preparar a imagem. Tente outro JPG, PNG ou WebP.');
}

function EditorForm({part,profile,refresh,close}:{part:Part;profile:SocialProfile;refresh:()=>Promise<unknown>;close:(saved:boolean)=>void}) {
  // Keep the published revision this edit started from, including across background refetches.
  const [initial]=useState(profile);
  const [look,setLook]=useState<StorefrontStyle>(()=>({...defaultStorefront,...initial.storefront?.style}));
  const [bio,setBio]=useState(()=>storefrontBio(initial));
  const [logo,setLogo]=useState<string|null>(null),[cover,setCover]=useState<string|null>(null);
  const [busy,setBusy]=useState<'photo'|'save'|'assist'|null>(null),[error,setError]=useState('');
  const [adjusting,setAdjusting]=useState(false);
  const update=(values:Partial<StorefrontStyle>)=>setLook(old=>({...old,...values}));
  const previewLogo=logo===null?initial.image:logo||initial.storefront?.baseLogo||null;
  const previewCover=cover===null?initial.storefront?.cover:cover;
  const [request,setRequest]=useState('');
  const [lastLook,setLastLook]=useState<StorefrontStyle|null>(null);
  const [note,setNote]=useState('');
  const logoCache=useRef<{src:string;features:BrandFeatures}|null>(null);
  async function inspect(src:string) {
    if(logoCache.current?.src===src) return logoCache.current.features;
    const features=await analyzeLogo(src);
    logoCache.current={src,features};
    return features;
  }
  async function suggest() {
    if(busy || (part!=='header' && part!=='logo'))return;
    setBusy('assist');setError('');setNote('');
    try {
      let features:BrandFeatures|null=null;
      if(previewLogo) {
        try { features=await inspect(previewLogo); }
        catch { if(part==='logo')throw Error('Para analisar esta imagem, envie o arquivo da logo. Os ajustes manuais também estão disponíveis.'); }
      }
      const proposal=suggestStorefront(part,request,features,look);
      setLastLook(look); update(proposal);setAdjusting(true);
      setNote('Sugestão aplicada à prévia.');
    } catch(e){setError(e instanceof Error?e.message:'Não foi possível preparar a sugestão.');}
    finally {setBusy(null);}
  }
  async function upload(file:File|undefined,kind:ImageKind) {
    if(!file || busy) return;
    setBusy('photo');setError('');setLastLook(null);setNote('');setRequest('');
    try {
      const image=await prepareImage(file,kind);
      setAdjusting(true);
      if(kind==='logo'){
        setLogo(image);update({x:0,y:0,zoom:100});
        const proposal=suggestStorefront('logo','',await inspect(image),look);
        update(proposal);setNote('Enquadramento sugerido para esta logo.');
      }
      else {setCover(image);update({coverX:50,coverY:50,coverZoom:100});}
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível ler a imagem.');}
    finally {setBusy(null);}
  }
  async function save(e:FormEvent) {
    e.preventDefault();if(!canSave)return;
    setBusy('save');setError('');
    try {
      const {error}=await supabase.rpc('storefront_save',{p_revision:initial.storefront?.revision??0,
        p_style:{...look,title:look.title.trim(),tagline:look.tagline.trim()},p_bio:bio.trim(),p_logo:logo,p_cover:cover});
      if(error)throw error;
      await refresh();close(true);
    } catch(e) {setError(typeof e==='object' && e && 'message' in e?String(e.message):'Não foi possível publicar. Tente novamente.');setBusy(null);}
  }
  const imagePart=part==='logo' || part==='cover';
  const image=part==='logo'?previewLogo:previewCover;
  const name=part==='logo'?'logo':'capa';
  const showImageControls=imagePart && adjusting && !!image;
  const canSave=!busy && (!imagePart || adjusting || cover!==null || logo!==null);
  const assistant = (part==='header' || part==='logo') && <div className="store-assistant">
    <label>Ajustar {part==='logo'?'logo':'cabeçalho'} com IA
      <input autoFocus={part==='header'} value={request} maxLength={180} onChange={e=>setRequest(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void suggest();}}}
        placeholder={part==='logo'?'Ex.: logo maior, com moldura horizontal':'Ex.: compacto, centralizado e azul-marinho'}/>
    </label>
    <div className="store-actions"><button className="ux-secondary" type="button" onClick={()=>void suggest()}>
      {busy==='assist'?'Preparando sugestão…':request.trim()?'Aplicar pedido à prévia':part==='logo'?'Sugerir enquadramento':'Sugerir cabeçalho'}
    </button>
    {lastLook && <button type="button" onClick={()=>{setLook(lastLook);setLastLook(null);setNote('Sugestão desfeita.');setError('');}}>Desfazer sugestão</button>}</div>
    {note && <small role="status">{note}</small>}
  </div>;
  return <form aria-label={'Editar '+labels[part].label} className="store-editor-form" onSubmit={save}>
    {(!imagePart || showImageControls) && <div className="store-preview"><strong>Prévia</strong>
      <StoreHeader profile={initial} style={look} logo={previewLogo} cover={previewCover} compact
        dragTarget={showImageControls ? part : undefined} onMove={showImageControls && !busy ? update : undefined}/>
      {part==='text' && bio && <p>{bio}</p>}
      {showImageControls && <small>Arraste a {name} na prévia para reposicioná-la.</small>}
    </div>}
    {part==='text' && <fieldset disabled={!!busy}><legend>Textos da loja</legend>
      <label>Nome de exibição<input autoFocus maxLength={90} placeholder={initial.name} value={look.title} onChange={e=>update({title:e.target.value})}/></label>
      <label>Frase do cabeçalho<input maxLength={140} value={look.tagline} onChange={e=>update({tagline:e.target.value})}/></label>
      <label>Apresentação da loja<textarea maxLength={320} rows={3} value={bio} onChange={e=>setBio(e.target.value)}/></label>
    </fieldset>}
    {part==='header' && <fieldset disabled={!!busy}><legend>Cabeçalho</legend>
      {assistant}
      <details className="store-manual"><summary>Ajustes manuais do cabeçalho</summary><div>
      <div className="store-controls"><label>Alinhamento do cabeçalho<select value={look.align} onChange={e=>update({align:e.target.value as StorefrontStyle['align']})}>
        <option value="left">À esquerda</option><option value="center">Centralizado</option><option value="right">À direita</option></select></label>
        <label>Cor de fundo<input type="color" value={look.color} onChange={e=>update({color:e.target.value})}/></label></div>
      <Slider label="Altura do cabeçalho" value={look.height} min={160} max={360} unit=" px" onChange={height=>update({height})}/>
      </div></details>
    </fieldset>}
    {imagePart && <fieldset disabled={!!busy}><legend>{labels[part].label} da loja</legend>
      <label>{part==='logo'?'Arquivo da logo':'Imagem de capa'}<input type="file" autoFocus accept="image/jpeg,image/png,image/webp"
        onChange={e=>{void upload(e.target.files?.[0],part);e.target.value='';}}/></label>
      <small>JPG, PNG ou WebP de até 10 MB.</small>
      {image && !adjusting && <button className="ux-secondary store-adjust-current" type="button" onClick={()=>{setAdjusting(true);if(part==='logo')void suggest();}}>Ajustar {name} atual</button>}
      {showImageControls && part==='cover' && <>
        <Slider label="Zoom da capa" value={look.coverZoom} min={100} max={200} unit="%" onChange={coverZoom=>update({coverZoom})}/>
        <div className="store-controls"><Slider label="Posição horizontal da capa" value={look.coverX} min={0} max={100} unit="%" onChange={coverX=>update({coverX})}/>
        <Slider label="Posição vertical da capa" value={look.coverY} min={0} max={100} unit="%" onChange={coverY=>update({coverY})}/></div>
        <div className="store-actions"><button type="button" onClick={()=>update({coverX:50,coverY:50,coverZoom:100})}>Centralizar capa</button>
        <button type="button" onClick={()=>{setCover('');setAdjusting(false);}}>Remover capa</button></div>
      </>}
      {showImageControls && part==='logo' && <>{assistant}
        <details className="store-manual"><summary>Ajustes manuais da logo</summary><div>
        <div className="store-controls"><label>Formato da moldura<select value={look.shape} onChange={e=>update({shape:e.target.value as StorefrontStyle['shape']})}>
          <option value="round">Redonda</option><option value="soft">Quadrada</option><option value="wide">Horizontal</option></select></label>
          <Slider label="Tamanho da logo" value={look.size} min={56} max={144} unit=" px" onChange={size=>update({size})}/></div>
        <Slider label="Zoom da logo" value={look.zoom} min={40} max={240} unit="%" onChange={zoom=>update({zoom})}/>
        <div className="store-controls"><Slider label="Posição horizontal da logo" value={look.x} min={-60} max={60} unit="%" onChange={x=>update({x})}/>
        <Slider label="Posição vertical da logo" value={look.y} min={-60} max={60} unit="%" onChange={y=>update({y})}/></div>
        <div className="store-actions"><button type="button" onClick={()=>update({x:0,y:0,zoom:100})}>Centralizar logo</button>
        {previewLogo!==initial.storefront?.baseLogo && <button type="button" onClick={()=>{setLogo('');setAdjusting(false);update({x:0,y:0,zoom:100});}}>Restaurar logo padrão</button>}</div>
        </div></details>
      </>}
    </fieldset>}
    {error && <p role="alert">{error}</p>}
    {busy==='photo' && <p role="status">{part==='logo'?'Analisando a logo…':'Preparando imagem…'}</p>}
    <div className="store-actions"><button className="ux-primary" disabled={!canSave}>{busy==='save'?'Salvando…':labels[part].save}</button>
      <button type="button" className="ux-secondary" disabled={!!busy} onClick={()=>close(false)}>Cancelar</button></div>
  </form>;
}
export function StorefrontEditor({profile,refresh}:{profile:SocialProfile;refresh:()=>Promise<unknown>}) {
  const [view,setView]=useState<Part|'menu'|null>(null),[notice,setNotice]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const panelId=useId();
  function close(saved:boolean) {
    setNotice(saved && view && view!=='menu' ? labels[view].saved : '');
    setView(null);
    requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));
  }
  return <div className="store-editor"><button ref={trigger} type="button" className="ux-secondary" aria-expanded={!!view}
    aria-controls={panelId} disabled={view!==null && view!=='menu'} onClick={()=>{setView(view?null:'menu');setNotice('');}}>Personalizar vitrine</button>
    <div id={panelId}>
      {view==='menu' && <div className="store-part-menu" role="group" aria-label="Escolha o que editar">
        <button className="ux-secondary" type="button" onClick={()=>setView('logo')}>{profile.image?'Editar logo':'Adicionar logo'}</button>
        <button className="ux-secondary" type="button" onClick={()=>setView('cover')}>{profile.storefront?.cover?'Editar capa':'Adicionar capa'}</button>
        <button className="ux-secondary" type="button" onClick={()=>setView('header')}>Editar cabeçalho</button>
        <button className="ux-secondary" type="button" onClick={()=>setView('text')}>Editar textos</button>
      </div>}
      {view && view!=='menu' && <EditorForm key={view} part={view} profile={profile} refresh={refresh} close={close}/>}
    </div>
    <span role="status">{notice}</span>
  </div>;
}
