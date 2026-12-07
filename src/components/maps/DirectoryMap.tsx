import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { Maximize2, Minimize2, MapPin } from 'lucide-react';
import { ProfileLink, ratingText } from '@/components/reputation/Reputation';
import type { useNearbyDirectory } from './useNearbyDirectory';

const ServiceAreaMap = lazy(() => import('./ServiceAreaMap'));
const km = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
type LocationData = ReturnType<typeof useNearbyDirectory>;
type Props = {
  locations: LocationData; loading: boolean; failed: boolean; connected: boolean; updated: number;
  canPublish: boolean; filterKey: string; inline: boolean;
  chooseState: (state:string) => void; requestUrl:(id:string,type:string)=>string;
};
export default function DirectoryMap({locations, loading, failed, connected, updated, canPublish, filterKey, inline, chooseState, requestUrl}:Props) {
  const {rows, city, lookup, candidates, origin, chooseOrigin} = locations;
  const [selection,setSelection] = useState<{key:string; pin:string}>();
  const [expanded,setExpanded] = useState(false);
  const [limit,setLimit] = useState(3);
  const entries = rows.flatMap(row => row.point ? [{...row, point:row.point, pin:row.point.join(',')}] : []);
  const groups = new Map<string, typeof entries>();
  for (const row of entries) {
    const group = groups.get(row.pin);
    if (group) group.push(row);
    else groups.set(row.pin,[row]);
  }
  const pins = [...groups.entries()].map(([id, group]) => ({
    id, point:group[0].point, regional:group.every(row=>row.regional),
    label:group.slice(0,4).map(({tech})=>(tech.nome || 'Técnico')+' · '+ratingText(tech.stars,tech.reviews_count)).join('\n')
      +(group.length>4?'\n+'+(group.length-4)+' técnicos neste ponto':'')+(group[0].regional?'\nRegião de '+group[0].tech.cidade:''),
  }));
  const active = selection?.key===filterKey ? selection.pin : undefined;
  const atPin = active ? groups.get(active) : undefined;
  const nearby = atPin ?? entries.slice(0,limit);
  const pending = loading || lookup.isPending;
  return <section className={'directory-map'+(expanded?' map-expanded':'')} aria-labelledby="mapa-titulo">
    <div className="directory-map-head"><div><h2 id="mapa-titulo">Técnicos no mapa</h2>
      {origin && <p className="map-reference"><MapPin size={16} aria-hidden="true"/>{origin.kind==='city'?'Referência: centro de ':''}{origin.label}</p>}
    </div><button type="button" className="ux-secondary" aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>} {expanded?'Reduzir mapa':'Ampliar mapa'}</button></div>
    {!origin && city && lookup.isSuccess && (candidates.length>1
      ? <div className="map-location-message">Qual estado de {city}? {candidates.map(c=><button key={c.state} className="ux-secondary" onClick={()=>chooseState(c.state)}>{c.state}</button>)}</div>
      : <p className="map-location-message" role="status">Cidade não localizada. Confira o nome e a UF, informe o CEP ou use sua localização.</p>)}
    {lookup.isError && <p role="alert">Não foi possível localizar os municípios. <button className="ux-link" onClick={()=>void lookup.refetch()}>Tentar novamente</button></p>}
    <div className="directory-map-body">
      <Suspense fallback={<p role="status">Abrindo mapa…</p>}>
        <ServiceAreaMap pins={pins} reference={origin} framePending={pending} viewKey={filterKey} selected={active}
          onSelect={pin=>setSelection({key:filterKey,pin})}
          onOrigin={(point,device)=>{chooseOrigin({point,kind:device?'device':'map',label:device?'Sua localização':'Centro escolhido no mapa'});setSelection(undefined);}}/>
      </Suspense>
      <aside className="directory-map-key" aria-label="Profissionais e legenda do mapa">
        <h3>{atPin?'Técnicos neste ponto':origin?'Mais próximos':'Técnicos com localização'}</h3>
        {pending?<p role="status">Localizando técnicos…</p>:failed?<p role="alert">Falha ao atualizar os técnicos.</p>:!entries.length?
          <p role="status">Nenhum técnico com localização publicada para os filtros escolhidos.</p>:null}
        {origin && entries.length>0 && <p>Distâncias aproximadas em linha reta.</p>}
        {nearby.length>0 && <ol className="map-shortlist">{nearby.map(({tech,regional,distance,pin})=><li key={tech.id}>
          <strong>{tech.nome || 'Técnico'}</strong>
          <span>{[tech.cidade,tech.estado].filter(Boolean).join(' / ')}{distance!==null && ' · '+km.format(distance)+' km'}
            {regional && ' · referência municipal'}</span>
          {!atPin && <button type="button" className="ux-link" onClick={()=>setSelection({key:filterKey,pin})}>Ver no mapa</button>}
          <ProfileLink role="tecnico" id={tech.id} mean={tech.stars} count={tech.reviews_count}/>
          <Link className="ux-link" to={requestUrl(tech.id,'orcamento')}>Pedir orçamento</Link>
        </li>)}</ol>}
        {atPin ? <button className="ux-link" onClick={()=>setSelection(undefined)}>Voltar aos resultados</button> :
          entries.length>limit && <button className="ux-link" onClick={()=>setLimit(limit+5)}>Ver mais técnicos</button>}
        {canPublish && <Link className="ux-link" to="/tecnico/perfil#base-de-atendimento">Configurar minha base</Link>}
        {inline ? <a className="ux-link" href="#busca-tecnica">Ajustar equipamento ou cidade</a> : <a className="ux-link" href="#filtros-tecnicos">Filtrar técnicos</a>}
        <p className="map-legend"><i aria-hidden="true"/>Base publicada <i className="regional" aria-hidden="true"/>Região da cidade</p>
        <small className="directory-map-updates">{connected?'Atualizações ao vivo':'Atualização automática'}
          {updated>0 && <> · <time dateTime={new Date(updated).toISOString()}>{new Date(updated).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</time></>}</small>
      </aside>
    </div>
  </section>;
}
