import { useState, type FormEvent } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { prepareProductPhoto } from '@/lib/productPhoto';
import type { SocialProfile, StorefrontStyle } from '@/types/reputation';
import { defaultStorefront, StoreHeader, storefrontBio } from './StoreHeader';

function Slider({label,value,min,max,unit,onChange}:{label:string;value:number;min:number;max:number;unit:string;onChange:(n:number)=>void}) {
  return <label className="store-slider"><span>{label}<b>{value}{unit}</b></span>
    <input type="range" aria-label={label} min={min} max={max} value={value} onChange={e=>onChange(Number(e.target.value))}/></label>;
}
type ImageKind = 'logo'|'cover';
async function prepareImage(file:File,kind:ImageKind) {
  const limit=kind==='logo'?140000:420000;
  for(let width=kind==='logo'?600:1600; width>=160; width=Math.floor(width*0.78)) {
    const image=await prepareProductPhoto(file,width);
    if(image.startsWith('data:image/webp;base64,') && image.length<=limit) return image;
  }
  throw Error('Não foi possível preparar a imagem. Tente outro JPG, PNG ou WebP.');
}

function EditorForm({profile,refresh,close}:{profile:SocialProfile;refresh:()=>Promise<unknown>;close:(saved:boolean)=>void}) {
  // Keep the published revision this edit started from, including across background refetches.
  const [initial]=useState(profile);
  const [look,setLook]=useState<StorefrontStyle>(()=>({...defaultStorefront,...initial.storefront?.style}));
  const [bio,setBio]=useState(()=>storefrontBio(initial));
  const [logo,setLogo]=useState<string|null>(null),[cover,setCover]=useState<string|null>(null);
  const [busy,setBusy]=useState<'photo'|'save'|null>(null),[error,setError]=useState('');
  const update=(values:Partial<StorefrontStyle>)=>setLook(old=>({...old,...values}));
  const previewLogo=logo===null?initial.image:logo||initial.storefront?.baseLogo||null;
  const previewCover=cover===null?initial.storefront?.cover:cover;
  async function upload(file:File|undefined,kind:ImageKind) {
    if(!file || busy) return;
    setBusy('photo');setError('');
    try {
      const image=await prepareImage(file,kind);
      if(kind==='logo'){setLogo(image);update({x:0,y:0,zoom:100});}
      else {setCover(image);update({coverX:50,coverY:50,coverZoom:100});}
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível ler a imagem.');}
    finally {setBusy(null);}
  }
  async function save(e:FormEvent) {
    e.preventDefault();if(busy)return;
    setBusy('save');setError('');
    try {
      const {error}=await supabase.rpc('storefront_save',{p_revision:initial.storefront?.revision??0,
        p_style:{...look,title:look.title.trim(),tagline:look.tagline.trim()},p_bio:bio.trim(),p_logo:logo,p_cover:cover});
      if(error)throw error;
      await refresh();close(true);
    } catch(e) {setError(typeof e==='object' && e && 'message' in e?String(e.message):'Não foi possível publicar. Tente novamente.');setBusy(null);}
  }
  return <form className="store-editor-form" onSubmit={save}>
    <div className="store-preview"><strong>Prévia do cabeçalho</strong>
      <StoreHeader profile={initial} style={look} logo={previewLogo} cover={previewCover} compact onMove={busy?undefined:update}/>
      {(previewCover || previewLogo) && <small>Arraste a imagem na prévia para reposicioná-la ou use os controles abaixo.</small>}</div>
    <fieldset disabled={!!busy}><legend>Textos da loja</legend>
      <label>Nome de exibição<input maxLength={90} placeholder={initial.name} value={look.title} onChange={e=>update({title:e.target.value})}/></label>
      <label>Frase do cabeçalho<input maxLength={140} value={look.tagline} onChange={e=>update({tagline:e.target.value})}/></label>
      <label>Apresentação da loja<textarea maxLength={320} rows={3} value={bio} onChange={e=>setBio(e.target.value)}/></label>
    </fieldset>
    <fieldset disabled={!!busy}><legend>Cabeçalho e capa</legend>
      <div className="store-controls"><label>Alinhamento do cabeçalho<select value={look.align} onChange={e=>update({align:e.target.value as StorefrontStyle['align']})}>
        <option value="left">À esquerda</option><option value="center">Centralizado</option><option value="right">À direita</option></select></label>
        <label>Cor de fundo<input type="color" value={look.color} onChange={e=>update({color:e.target.value})}/></label></div>
      <Slider label="Altura do cabeçalho" value={look.height} min={160} max={360} unit=" px" onChange={height=>update({height})}/>
      <label>Imagem de capa<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload(e.target.files?.[0],'cover');e.target.value='';}}/></label>
      {previewCover && <><Slider label="Zoom da capa" value={look.coverZoom} min={100} max={200} unit="%" onChange={coverZoom=>update({coverZoom})}/>
        <div className="store-controls"><Slider label="Posição horizontal da capa" value={look.coverX} min={0} max={100} unit="%" onChange={coverX=>update({coverX})}/>
        <Slider label="Posição vertical da capa" value={look.coverY} min={0} max={100} unit="%" onChange={coverY=>update({coverY})}/></div>
        <div className="store-actions"><button type="button" onClick={()=>update({coverX:50,coverY:50,coverZoom:100})}>Centralizar capa</button>
        <button type="button" onClick={()=>setCover('')}>Remover capa</button></div></>}
    </fieldset>
    <fieldset disabled={!!busy}><legend>Logo da loja</legend>
      <label>Arquivo da logo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload(e.target.files?.[0],'logo');e.target.value='';}}/></label>
      <small>JPG, PNG ou WebP de até 10 MB. A moldura horizontal acomoda logos compridas.</small>
      <div className="store-controls"><label>Formato da moldura<select value={look.shape} onChange={e=>update({shape:e.target.value as StorefrontStyle['shape']})}>
        <option value="round">Redonda</option><option value="soft">Quadrada</option><option value="wide">Horizontal</option></select></label>
        <Slider label="Tamanho da logo" value={look.size} min={56} max={144} unit=" px" onChange={size=>update({size})}/></div>
      {previewLogo && <><Slider label="Zoom da logo" value={look.zoom} min={40} max={240} unit="%" onChange={zoom=>update({zoom})}/>
        <div className="store-controls"><Slider label="Posição horizontal da logo" value={look.x} min={-60} max={60} unit="%" onChange={x=>update({x})}/>
        <Slider label="Posição vertical da logo" value={look.y} min={-60} max={60} unit="%" onChange={y=>update({y})}/></div>
        <div className="store-actions"><button type="button" onClick={()=>update({x:0,y:0,zoom:100})}>Centralizar logo</button>
        {previewLogo!==initial.storefront?.baseLogo && <button type="button" onClick={()=>{setLogo('');update({x:0,y:0,zoom:100});}}>Restaurar logo padrão</button>}</div></>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {busy==='photo' && <p role="status">Preparando imagem…</p>}
    <div className="store-actions"><button className="ux-primary" disabled={!!busy}>{busy==='save'?'Publicando…':'Publicar alterações'}</button>
      <button type="button" className="ux-secondary" disabled={!!busy} onClick={()=>close(false)}>Cancelar</button></div>
  </form>;
}
export function StorefrontEditor({profile,refresh}:{profile:SocialProfile;refresh:()=>Promise<unknown>}) {
  const [open,setOpen]=useState(false),[notice,setNotice]=useState('');
  return <div className="store-editor"><button type="button" className="ux-secondary" aria-expanded={open}
    disabled={open} onClick={()=>{setOpen(true);setNotice('');}}>Personalizar vitrine</button>
    {open && <EditorForm profile={profile} refresh={refresh} close={saved=>{setOpen(false);setNotice(saved?'Vitrine publicada.':'');}}/>}
    {notice && <p role="status">{notice}</p>}</div>;
}
