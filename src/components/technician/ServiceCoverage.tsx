import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { brazilianStates } from '@/types/technician';
import { type Coverage } from '@/lib/service-coverage';
import './service-coverage.css';

const initial: Coverage = {
  cobertura_modo:'cidade', cobertura_estados:[], cobertura_raio_km:null,
  deslocamento_modo:'orcamento', deslocamento_gratis_km:null,
};

export default function ServiceCoverage({id,hasBase,city,uf}:{id:string;hasBase:boolean;city:string;uf:string}) {
  const query=useQuery({
    queryKey:['service-coverage',id],
    queryFn:async()=>{
      const {data,error}=await supabase.from('cobertura_tecnicos').select('*').eq('tecnico_id',id).maybeSingle();
      if(error) throw error;
      return data;
    },
  });
  return <section id="area-de-atendimento" className="ux-order-sheet coverage-settings">
    <h2>Área de atendimento e deslocamento</h2>
    <p>Escolha onde aceita chamados e em quais atendimentos o deslocamento é gratuito.</p>
    {query.isPending ? <p role="status">Carregando suas regras…</p> : query.isError ?
      <button type="button" className="ux-secondary" onClick={()=>void query.refetch()}>Tentar carregar a cobertura</button> :
      <CoverageForm id={id} saved={query.data ?? initial} hasBase={hasBase} city={city} uf={uf}/>}
  </section>;
}
function CoverageForm({id,saved,hasBase,city,uf}:{id:string;saved:Coverage;hasBase:boolean;city:string;uf:string}) {
  const [mode,setMode]=useState(saved.cobertura_modo);
  const [states,setStates]=useState(saved.cobertura_estados);
  const [radius,setRadius]=useState(String(saved.cobertura_raio_km ?? ''));
  const [travel,setTravel]=useState(saved.deslocamento_modo);
  const [free,setFree]=useState(String(saved.deslocamento_gratis_km ?? ''));
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const cache=useQueryClient();
  const needsBase=mode==='raio' || travel==='raio';
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(busy) return;
    if(mode==='cidade' && (!city || !uf)) {setMessage('Salve a cidade e o estado no perfil antes de publicar esta regra.');return;}
    if(mode==='estados' && !states.length) {setMessage('Selecione ao menos um estado.');return;}
    if(needsBase && !hasBase) {setMessage('Marque e publique sua base no mapa para usar um raio.');return;}
    setBusy(true);setMessage('');
    try {
      const {error}=await supabase.from('cobertura_tecnicos').upsert({
        tecnico_id:id,cobertura_modo:mode,cobertura_estados:mode==='estados'?[...states].sort():[],
        cobertura_raio_km:mode==='raio'? Number(radius):null,deslocamento_modo:travel,
        deslocamento_gratis_km:travel==='raio'?Number(free):null,
      }).select('tecnico_id').single();
      if(error) throw error;
      await Promise.all([['service-coverage',id],['order-technician-options']].map(queryKey=>cache.invalidateQueries({queryKey})));
      setMessage('Cobertura publicada. Os clientes já podem encontrar você na região escolhida.');
    } catch {
      setMessage('Não foi possível publicar sua cobertura. Confira a base e os dados e tente novamente.');
    } finally {setBusy(false);}
  }
  return <form className="ux-form" onSubmit={save} onChange={()=>setMessage('')}>
    <label>Onde você atende?
      <select value={mode} onChange={e=>setMode(e.target.value as Coverage['cobertura_modo'])}>
        <option value="cidade">Somente na cidade da base{city?' · '+city:''}</option>
        <option value="raio">Em um raio a partir da minha base</option>
        <option value="estados">Em estados selecionados</option>
        <option value="brasil">Em todo o Brasil</option>
      </select>
    </label>
    {mode==='raio' && <label>Raio de atendimento (km)<input type="number" required min="1" max="6000" step="1" placeholder="Ex.: 80" value={radius} onChange={e=>setRadius(e.target.value)}/></label>}
    {mode==='estados' && <fieldset className="coverage-states ux-wide"><legend>Estados atendidos</legend>
      {brazilianStates.map(({value,label})=><label key={value} title={label}><input type="checkbox" checked={states.includes(value)}
        onChange={e=>setStates(e.target.checked?[...states,value]:states.filter(s=>s!==value))}/>{value}</label>)}
    </fieldset>}
    <label>Deslocamento dentro da área atendida
      <select value={travel} onChange={e=>setTravel(e.target.value as Coverage['deslocamento_modo'])}>
        <option value="orcamento">Informar o valor no orçamento</option>
        <option value="gratis">Gratuito em toda a minha área</option>
        <option value="raio">Gratuito até uma distância da base</option>
      </select>
    </label>
    {travel==='raio' && <label>Deslocamento gratuito até (km)<input type="number" required step="1" min="1"
      max={mode==='raio' && Number(radius)>0?Number(radius):6000} placeholder="Ex.: 20" value={free} onChange={e=>setFree(e.target.value)}/>
      <small>Além desse limite, informe o deslocamento no orçamento.</small></label>}
    {needsBase && <p className="ux-wide">Os raios são medidos em linha reta a partir da base comercial publicada. {!hasBase && <a className="ux-link" href="#base-de-atendimento">Marcar minha base no mapa</a>}</p>}
    <div className="ux-inline ux-wide"><button className="ux-primary" disabled={busy}>{busy?'Publicando…':'Publicar cobertura'}</button>
    {message && <p role="status">{message}</p>}</div>
  </form>;
}
