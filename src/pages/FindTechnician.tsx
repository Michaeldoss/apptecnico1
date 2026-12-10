import RankingFilters from '@/components/maps/RankingFilters';
import { compareRanking, meetsRanking, rankingFilters } from '@/lib/technician-ranking';
import { coverageText, directoryStates } from '@/lib/service-coverage';
import { ProfileLink } from '@/components/reputation/Reputation';
import TechnicianDiscovery, { type DirectoryTab } from '@/components/maps/TechnicianDiscovery';
import { useDirectoryReturn } from '@/components/maps/useDirectoryReturn';
import { useMemo, useState } from 'react';
import { useNearbyDirectory } from '@/components/maps/useNearbyDirectory';
import type { DirectoryWindow } from '@/lib/map-bubbles';
import { withinArea } from '@/lib/service-location';
import DirectoryMap from '@/components/maps/DirectoryMap';
import { DirectoryProfileContext } from '@/components/maps/DirectoryProfileContext';
import { directoryFilters, homeDirectoryParams, openVisit, resultsFor, serviceRequestUrl } from '@/lib/directory-visit';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { chooseLater, useOrderTechnicians } from '@/components/service-orders/OrderTechnician';
import { Compass, Map as MapIcon, MapPin, Star, UserRound } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { matchesEquipment, searchText } from '@/lib/equipmentSearch';
import { serviceTypeLabels } from '@/types/technician';
import { useAuth } from '@/context/AuthContext';
const directoryTabs = [
  {id:'destaques',label:'Destaques',icon:Compass},
  {id:'regioes',label:'Por região',icon:MapPin},
  {id:'avaliacoes',label:'Avaliações',icon:Star},
  {id:'mapa',label:'Mapa e busca',icon:MapIcon},
] as const;

export default function FindTechnician() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const expanded = location.hash === '#mapa-ampliado';
  const selected = directoryTabs.find(t=>t.id===params.get('aba'));
  const tab:DirectoryTab = expanded ? 'mapa' : selected?.id ?? (params.size ? 'mapa' : 'destaques');
  const filters = directoryFilters(homeDirectoryParams(params));
  const visit = openVisit(location.key,filters,location.state?.directoryView);
  const fromHome = expanded || location.state?.expandedFromHome === true;
  const mapState = {directoryView:visit,expandedFromHome:fromHome};
  function tabUrl(id:DirectoryTab,source=params) {
    const next=new URLSearchParams(source);
    next.set('aba',id);
    return {pathname:location.pathname,search:directoryFilters(next),hash:fromHome && id==='mapa'?'#mapa-ampliado':''};
  }
  function setParams(next:URLSearchParams) {
    navigate(tabUrl(tab,next),{state:mapState});
  }
  return <PublicLayout section="assistencia">
    <section id={expanded ? "mapa-ampliado" : undefined} className="in-frame ux-section ux-directory">
      <h1 className={expanded ? "sr-only" : "td-title"}>Encontrar técnico</h1>
      <div className="td-toolbar"><nav className="td-nav" aria-label="Seções de técnicos">
        {directoryTabs.map(({id,label,icon:Icon})=><Link key={id} to={tabUrl(id)} state={mapState} aria-current={id===tab?'page':undefined}>
          <Icon size={17} aria-hidden="true"/>{label}</Link>)}
      </nav><RankingFilters params={params} onChange={next=>{
        // A search from the highlights must also find professionals who are new to the platform.
        const target = tab==='destaques' && Array.from(next.keys()).some(key=>key!=='aba') ? 'mapa' : tab;
        navigate(tabUrl(target,next),{state:mapState});
      }}/></div>
      <TechnicianResults key={location.key} params={params} setParams={setParams} enlarged={expanded} tab={tab}/>
    </section>
  </PublicLayout>;
}
export function TechnicianResults({params,setParams,inline=false,enlarged=false,tab='mapa'}:{
  params:URLSearchParams; setParams:(next:URLSearchParams)=>void; inline?:boolean; enlarged?:boolean; tab?:DirectoryTab;
}) {
  const { isAuthenticated, userType } = useAuth();
  const [connected, setConnected] = useState(false);
  const names = {
    cidade: 'Cidade',
    estado: 'Estado',
    nome: 'Nome ou especialidade',
    especialidade: 'Serviço',
    equipamento: 'Equipamento',
    categoria: 'Categoria',
  };
  const { data, isLoading, isError, refetch, dataUpdatedAt } = useOrderTechnicians(true, setConnected);
  const value = params.get('equipamento') ?? '';
  const equipment = Object.prototype.hasOwnProperty.call(equipmentTypeLabels, value)
    ? (value as EquipmentType)
    : undefined;
  const city = params.get('cidade') ?? '',
    state = params.get('estado') ?? '',
    query = params.get('nome') ?? '',
    specialty = params.get('especialidade') ?? '';
  const ranking=useMemo(()=>rankingFilters(params),[params]);
  const ranked=ranking.minReviews>0 || ranking.rating>0 || ranking.reply || ranking.start || ranking.sort!=='padrao';
  const group = equipmentCategories.find((g) => g.id === params.get('categoria'));
  const compatible = useMemo(() => (data ?? []).filter((t) => {
    const specs = t.especialidades ?? [];
    const text = searchText([t.nome, t.cidade, t.estado, ...specs].join(' '));
    return (
      meetsRanking(t,ranking) && (!query || text.includes(searchText(query))) &&
      (!equipment || matchesEquipment(specs, equipment)) &&
      (!group || group.types.some((type) => matchesEquipment(specs, type))) &&
      (!specialty ||
        specs.some(
          (s) =>
            searchText(s).includes(searchText(serviceTypeLabels[specialty] ?? specialty)) ||
            s === specialty,
        ))
    );
  }), [data,query,equipment,group,specialty,ranking]);
  const location = useLocation();
  const filters=directoryFilters(homeDirectoryParams(params));
  const visit=useMemo(()=>openVisit(location.key,filters,location.state?.directoryView),[location.key,filters,location.state]);
  const geo=useNearbyDirectory(compatible,city,state,visit.origin);
  const rows=useMemo(()=>ranking.sort==='padrao'?geo.rows:[...geo.rows].sort((a,b)=>compareRanking(a.tech,b.tech,ranking.sort)),[geo.rows,ranking.sort]);
  const locations={...geo,rows};
  const [mapWindow,setMapWindow] = useState<DirectoryWindow | null>(null);
  const saved=resultsFor(visit);
  const [allRegions,setAllRegions] = useState(saved.allRegions);
  const visible = locations.rows.flatMap(row => row.point && mapWindow && withinArea(row.point,mapWindow.area)
    ? [{...row,point:row.point}] : []);
  const directoryWide=allRegions || (!inline && !locations.destination && (ranked || !!query || !!equipment || !!group || !!specialty));
  const matches = locations.destination || directoryWide ? locations.rows : visible;
  const restore=useDirectoryReturn<HTMLDivElement>(saved,'people', !!mapWindow && matches.length>0);
  const pointPending = geo.byPoint && (geo.borders.isPending || (!!geo.destination?.state && geo.municipalities.isPending));
  function chooseState(uf:string) {
    const next=new URLSearchParams(params);
    next.set('cidade',locations.city);
    next.set('estado',uf);
    setParams(next);
  }
  const requestSearch = new URLSearchParams();
  if (locations.destination?.city) requestSearch.set('cidade', locations.destination.city);
  if (locations.destination?.state) requestSearch.set('estado', locations.destination.state);
  if (equipment) requestSearch.set('equipamento', equipment);
  const directoryProfile = {search: requestSearch, serviceOrigin: locations.byPoint ? locations.origin : undefined};
  const requestUrl = (id: string, type: string) => serviceRequestUrl(id, type, requestSearch);
  const renderTech = ({tech:t,distance,regional}: (typeof matches)[number]) => (
    <article className="ux-person" key={t.id}>
      <div className="ux-person-name">
        {t.foto_perfil_url && /^https?:\/\//.test(t.foto_perfil_url) ? (
          <img src={t.foto_perfil_url} alt="" loading="lazy" />
        ) : (
          <span>
            <UserRound />
          </span>
        )}
        <div>
          <h3>{t.nome || 'Técnico'}</h3>
          <p>
            <MapPin size={14} />
            {[t.cidade, t.estado].filter(Boolean).join(' · ') || 'Localização não informada'}
            {distance !== null && ' · '+distance.toLocaleString('pt-BR',{maximumFractionDigits:1})+' km'+(regional?' (referência municipal)':'')}
          </p>
        </div>
      </div>
      <p>{coverageText(t)}</p>
      <ProfileLink role="tecnico" id={t.id} mean={t.stars} count={t.reviews_count}/>
      <div className="ux-tags">
        {(t.especialidades ?? []).map((spec) => (
          <span key={spec}>
            {equipmentTypeLabels[spec as EquipmentType] ?? serviceTypeLabels[spec] ?? spec}
          </span>
        ))}
      </div>
      <div className="ux-inline">
        <Link
          className="ux-primary"
          to={requestUrl(t.id, 'orcamento')} state={locations.byPoint?{serviceOrigin:locations.origin}:undefined}
        >
          Pedir orçamento
        </Link>
        <Link
          className="ux-link"
          to={requestUrl(t.id, 'visita')} state={locations.byPoint?{serviceOrigin:locations.origin}:undefined}
        >
          Solicitar visita
        </Link>
      </div>
    </article>
  );
  if (!inline && tab!=='mapa') {
    if (isError || geo.lookup.isError || (geo.byPoint && geo.borders.isError)) return <p role="alert">Não foi possível carregar os técnicos. <button className="ux-link" onClick={()=>{
      if (isError) void refetch();
      if (geo.lookup.isError) void geo.lookup.refetch();
      if (geo.borders.isError) void geo.borders.refetch();
    }}>Tentar novamente</button></p>;
    if (isLoading || (city && geo.lookup.isPending) || pointPending) return <p role="status">Carregando técnicos…</p>;
    if (city && !geo.origin) return geo.candidates.length>1
      ? <p>Qual estado de {city}? {geo.candidates.map(c=><button key={c.state} className="ux-secondary" onClick={()=>chooseState(c.state)}>{c.state}</button>)}</p>
      : <p role="status">Cidade não localizada. Abra o filtro e confira a cidade ou o CEP.</p>;
    const byState = tab==='regioes' && state && !city && !geo.byPoint;
    const technicians = byState ? compatible.filter(t=>t.cobertura_modo==='brasil' || directoryStates(t).includes(state))
      .sort((a,b)=>compareRanking(a,b,ranking.sort)) : rows.map(row=>row.tech);
    return <DirectoryProfileContext.Provider value={directoryProfile}><TechnicianDiscovery saved={saved} tab={tab} technicians={technicians} state={geo.destination?.state ?? state}
      scope={geo.origin?.label ?? [city,state].filter(Boolean).join(' / ')} sort={ranking.sort}
      filtered={ranked || Array.from(params.keys()).some(key=>key in names)}/></DirectoryProfileContext.Provider>;
  }
  return <DirectoryProfileContext.Provider value={directoryProfile}>
        <DirectoryMap ranked={ranked} locations={locations} visible={visible} mapWindow={mapWindow} setMapWindow={setMapWindow} loading={isLoading} failed={isError} connected={connected} updated={dataUpdatedAt}
          canPublish={userType === 'technician'} visit={visit} enlarged={enlarged} requestUrl={requestUrl} inline={inline} chooseState={chooseState}/>
        {inline ? <>
          {isError && <button className="ux-secondary" onClick={()=>void refetch()}>Tentar carregar os técnicos</button>}

        </> : <>
        <div id="resultados-tecnicos" className="ux-results-heading" tabIndex={-1}>
          <p className="in-search-status" role="status">
            {isLoading
              ? 'Buscando técnicos…'
              : isError
                ? 'Não foi possível carregar o diretório.'
                : matches.length
                  ? matches.length +
                    ' ' +
                    (matches.length === 1 ? 'técnico encontrado' : 'técnicos encontrados') + (locations.destination ? ' para o local consultado' : directoryWide ? ' em todas as regiões' : ' nesta área')
                  : ranked ? 'Nenhum técnico atende aos filtros de avaliação e rapidez nesta busca.' : locations.destination ? 'Nenhum técnico com cobertura confirmada para esta pesquisa.' : allRegions ? 'Nenhum técnico encontrado com esses filtros.' : 'Nenhum técnico nesta área do mapa.'}
          </p>
          {!ranked && !locations.destination && (allRegions || locations.rows.length>matches.length) && <button className="ux-link"
            onClick={()=>{
              saved.allRegions=!allRegions;
              setAllRegions(saved.allRegions);
            }}>{allRegions?'Mostrar só esta área':'Ver todos os técnicos compatíveis'}</button>}
        </div>
        {!isLoading && !isError && !geo.lookup.isPending && !pointPending && mapWindow && matches.length === 0 && (
          <div className="ux-inline">
            {(!isAuthenticated || userType === 'customer') && (
              <Link className="ux-link" to={requestUrl(chooseLater,'assistencia')}
                state={locations.byPoint?{serviceOrigin:locations.origin}:undefined}>Abrir chamado e escolher técnico depois</Link>
            )}
          </div>
        )}
        {isError ? (
          <button className="ux-secondary" onClick={() => void refetch()}>
            Tentar novamente
          </button>
        ) : (
          <div {...restore} className="ux-people">{matches.map(renderTech)}</div>
        )}
      </>}
    </DirectoryProfileContext.Provider>;
}
