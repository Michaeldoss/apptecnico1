import { coverageText } from '@/lib/service-coverage';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { groupMapBubbles, type DirectoryWindow } from '@/lib/map-bubbles';
import type { MapOrigin, ServicePoint, ServicePin } from '@/lib/service-location';
import { resultsFor, type DirectoryVisit } from '@/lib/directory-visit';
import { useDirectoryReturn } from './useDirectoryReturn';
import { Maximize2, Minimize2, MapPin, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useContext } from 'react';
import { DirectoryProfileContext,directoryProfileTarget } from './DirectoryProfileContext';
import { TechnicianAvatar,TechnicianRating,useTechnicianPreviews } from '@/components/reputation/TechnicianIdentity';
import { ratingText } from '@/components/reputation/Reputation';
import type { useNearbyDirectory } from './useNearbyDirectory';

const ServiceAreaMap = lazy(() => import('./ServiceAreaMap'));
const km = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
type LocationData = ReturnType<typeof useNearbyDirectory>;
type Props = {
  ranked:boolean;
  visible:(LocationData['rows'][number] & {point:ServicePoint})[];
  mapWindow:DirectoryWindow | null; setMapWindow:(view:DirectoryWindow)=>void;
  locations: LocationData; loading: boolean; failed: boolean; connected: boolean; updated: number;
  canPublish: boolean; visit:DirectoryVisit; inline:boolean; enlarged:boolean;
  chooseState: (state:string) => void; requestUrl:(id:string,type:string)=>string;
};
export default function DirectoryMap({ranked, locations, visible, mapWindow, setMapWindow, loading, failed, connected, updated, canPublish, visit, inline, enlarged, chooseState, requestUrl}:Props) {
  const {rows, city, lookup, candidates, origin, chooseOrigin} = locations;
  const navigate = useNavigate();
  const [active,setActive] = useState(visit.pin);
  const [startingView] = useState(visit.viewport);
  function selectPin(pin?:string) {
    visit.pin = pin;
    setActive(pin);
  }
  const saved = resultsFor(visit);
  const [expanded,setExpanded] = useState(saved.expanded);
  const [limit,setLimit] = useState(saved.limit);
  const pins = useMemo(() => rows.flatMap(row => row.point ? [{id:row.tech.id,point:row.point,label:row.tech.nome || 'Técnico'}] : []),[rows]);
  const groups = groupMapBubbles(visible,mapWindow?.zoom ?? 4);
  const bubbleFor = new Map<string,string>();
  const bubbles:ServicePin[] = groups.map(({point,members})=>{
    const first = members[0];
    const id = first.tech.id;
    for (const row of members) bubbleFor.set(row.tech.id,id);
    const count = members.length;
    const caption = count===1 ? first.tech.nome || 'Técnico' : count+' técnicos';
    const labels = members.slice(0,5).map(({tech}) => (tech.nome || 'Técnico')+(tech.empresarial?' · Assistência empresarial':'')+' · '+ratingText(tech.stars,tech.reviews_count));
    if(count===1) labels.push(coverageText(first.tech));
    if (count>5) labels.push('Mais '+(count-5)+' na lista.');
    const regional = members.every(row=>row.regional);
    if (regional && members.every(row=>row.tech.cidade===first.tech.cidade)) labels.push('Referência municipal: '+first.tech.cidade);
    return {id,point,label:labels.join('\n'),regional,bubble:{caption,count,points:members.map(row=>row.point)}};
  });
  const selected = active && bubbleFor.get(active);
  const wasVisible = useRef(false);
  useEffect(()=>{
    if (active && !selected && wasVisible.current) {
      visit.pin=undefined;
      setActive(undefined);
    }
    wasVisible.current=!!selected;
  },[active,selected,visit]);
  const atPin = selected ? groups.find(group => group.members[0].tech.id===selected)?.members : undefined;
  const localIds=new Set(visible.map(row=>row.tech.id));
  const available=ranked ? rows : locations.destination ? [...visible,...rows.filter(row=>!localIds.has(row.tech.id))] : visible;
  const nearby = atPin ?? available.slice(0,limit);
  const directory=useContext(DirectoryProfileContext);
  const {user,userType}=useAuth();
  const previews=useTechnicianPreviews(nearby.slice(0,9).map(row=>row.tech.id));
  const ResultsContainer = inline && !atPin ? 'details' : 'div';
  const pending = loading || lookup.isPending || (locations.byPoint && locations.borders.isPending) || !mapWindow;
  const restore = useDirectoryReturn<HTMLElement>(saved, 'map', !pending && nearby.length > 0);
  const expandControl = inline ? <button type="submit" form="busca-assistencia-form" value="ampliar" className="map-expand-control">
    <Maximize2 size={16} aria-hidden="true"/> Ampliar mapa
  </button> : enlarged ? <button type="button" className="ux-secondary" onClick={()=>
    navigate({pathname:'/',search:visit.filters,hash:'#busca-tecnica'},{state:{directoryView:{...visit}}})}>
    <ArrowLeft size={16} aria-hidden="true"/> Voltar à busca
  </button> : <button type="button" className="ux-secondary" aria-pressed={expanded} onClick={()=>{
    saved.expanded = !expanded;
    setExpanded(saved.expanded);
  }}>
    {expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>} {expanded?'Reduzir mapa':'Ampliar mapa'}</button>;
  return <section {...restore} className={'directory-map'+(inline?' map-preview':'')+(expanded||enlarged?' map-expanded':'')} aria-labelledby="mapa-titulo">
    <div className="directory-map-head"><div><h2 id="mapa-titulo">{inline?'Técnicos por perto':'Técnicos no mapa'}</h2>
      {origin && <p className="map-reference"><MapPin size={16} aria-hidden="true"/>{origin.kind==='city'?'Referência: centro de ':''}{origin.label}</p>}
    </div>{!inline && expandControl}</div>
    {!origin && city && lookup.isSuccess && (candidates.length>1
      ? <div className="map-location-message">Qual estado de {city}? {candidates.map(c=><button key={c.state} className="ux-secondary" onClick={()=>chooseState(c.state)}>{c.state}</button>)}</div>
      : <p className="map-location-message" role="status">Cidade não localizada. Confira o nome e a UF, informe o CEP ou use sua localização.</p>)}
    {locations.byPoint && !locations.borders.isPending && <p className="map-location-message" role="status">{locations.borders.isError
      ? <>Não foi possível identificar o estado. <button type="button" className="ux-link" onClick={()=>void locations.borders.refetch()}>Tentar novamente</button></>
      : locations.destination?.city ? locations.destination.city+' / '+locations.destination.state : locations.destination?.state ? locations.municipalities.isPending ? 'Identificando o município do ponto escolhido…' : 'Para incluir coberturas municipais, informe a cidade e a UF na busca.' : 'Ponto fora da área identificada no Brasil. Confira a cidade e a UF.'}</p>}
    {!city && !origin && locations.destination?.state && <p className="map-location-message">Informe a cidade para incluir técnicos com atendimento municipal ou por raio.</p>}
    {lookup.isError && <p role="alert">Não foi possível localizar os municípios. <button className="ux-link" onClick={()=>void lookup.refetch()}>Tentar novamente</button></p>}
    <div className="directory-map-body">
      <Suspense fallback={<p role="status">Abrindo mapa…</p>}>
        <ServiceAreaMap pins={pins} reference={origin} framePending={pending} viewKey={visit.filters} selected={selected} displayPins={bubbles}
          onArea={(area,zoom)=>setMapWindow({area,zoom})}
          startingView={startingView} onViewportChange={viewport=>{visit.viewport=viewport;}}
          wheelZoom compact={inline} mapControl={inline ? expandControl : undefined}
          onSelect={selectPin} onProfile={id=>{
            const target=directoryProfileTarget(id,directory);
            navigate(target.to,{state:target.state});
          }}
          onOrigin={(point,device)=>{
            const next:MapOrigin = {point,kind:device?'device':'map',label:device?'Sua localização':'Centro escolhido no mapa'};
            visit.origin=next;
            chooseOrigin(next);
            selectPin();
          }}/>
      </Suspense>
      <aside className="directory-map-key" aria-label="Profissionais e legenda do mapa">
        {(!inline || atPin) && <h3>{atPin?'Técnicos neste balão':ranked?'Resultado da sua busca':locations.destination?'Quem atende este local':'Técnicos nesta área'}</h3>}
        {pending?<p role="status">Localizando técnicos…</p>:failed?<p role="alert">Falha ao atualizar os técnicos.</p>:!available.length?
          <p role="status">{ranked?'Nenhum técnico atende às preferências desta busca.':locations.destination?'Nenhum técnico com cobertura confirmada para esta busca.':pins.length?'Nenhum técnico nesta área. Afaste ou mova o mapa.':'Nenhum técnico com localização publicada para esta busca.'}</p>:null}
        {!inline && !pending && !failed && visible.length>0 && <p role="status">{visible.length} {visible.length===1?'profissional na área visível':'profissionais na área visível'}</p>}
        {nearby.length>0 && <ResultsContainer key={atPin ? selected : 'resultados'} className="map-result-details"
          {...(ResultsContainer==='details' ? {open:saved.open, onToggle:(event:React.SyntheticEvent<HTMLDetailsElement>)=>{
            saved.open=event.currentTarget.open;
          }} : {})}>
          {inline && !atPin && <summary>{available.length} {available.length===1?'técnico':'técnicos'} {locations.destination?'para este local':ranked?'na busca':'nesta área'}</summary>}
          {origin && <p>Distâncias aproximadas em linha reta.</p>}
          <ol className="map-shortlist">{nearby.map(({tech,regional,distance,point})=><li key={tech.id}>
          <Link className="dm-person" {...directoryProfileTarget(tech.id,directory)}>
            <TechnicianAvatar name={tech.nome||'Técnico'} photo={previews.data?.get(tech.id)?.photo??tech.foto_perfil_url}/>
            <strong>{tech.nome || 'Técnico'}</strong>
            <TechnicianRating mean={tech.stars} count={tech.reviews_count}/>
          </Link>
          <span>{[tech.cidade,tech.estado].filter(Boolean).join(' / ')}{distance!==null && ' · '+km.format(distance)+' km'}
            {regional && ' · referência municipal'}</span>
          <span>{coverageText(tech)}</span>
          {!localIds.has(tech.id) && <small>{point ? locations.destination ? 'Atende este local a partir de outra área do mapa' : 'Base fora da área visível' : 'Base sem localização publicada'}</small>}
          {!atPin && localIds.has(tech.id) && <button type="button" className="ux-link" onClick={()=>selectPin(tech.id)}>Ver no mapa</button>}
          {previews.data?.get(tech.id)?.excerpt && <Link className="dm-review" {...directoryProfileTarget(tech.id,directory,true)}>“{previews.data.get(tech.id)?.excerpt}”</Link>}
          <div className="dm-actions"><Link {...directoryProfileTarget(tech.id,directory)}>Ver perfil</Link>
          {(!user||userType==='customer') && <Link to={requestUrl(tech.id,'orcamento')} state={locations.byPoint?{serviceOrigin:origin}:undefined}>Pedir orçamento</Link>}</div>
        </li>)}</ol>
        {atPin ? <button className="ux-link" onClick={()=>selectPin()}>Voltar aos resultados</button> :
          available.length>limit && <button className="ux-link" onClick={()=>{
            saved.limit=limit+5;
            setLimit(saved.limit);
          }}>Ver mais técnicos</button>}
        </ResultsContainer>}
        {canPublish && <Link className="ux-link" to="/tecnico/perfil#base-de-atendimento">Configurar minha base</Link>}
        {!inline && <><p className="map-legend"><i aria-hidden="true"/>Base publicada <i className="regional" aria-hidden="true"/>Região da cidade</p>
        <small className="directory-map-updates">{connected?'Atualizações ao vivo':'Atualização automática'}
          {updated>0 && <> · <time dateTime={new Date(updated).toISOString()}>{new Date(updated).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</time></>}</small></>}
      </aside>
    </div>
  </section>;
}
