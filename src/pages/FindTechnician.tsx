import RankingFilters from '@/components/maps/RankingFilters';
import { compareRanking, meetsRanking, performanceLabels, rankingFilters } from '@/lib/technician-ranking';
import { coverageText } from '@/lib/service-coverage';
import { ProfileLink } from '@/components/reputation/Reputation';
import FormAutofill from '@/components/address/FormAutofill';
import { useMemo, useState } from 'react';
import { useNearbyDirectory } from '@/components/maps/useNearbyDirectory';
import type { DirectoryWindow } from '@/lib/map-bubbles';
import { withinArea, parseCityRegion } from '@/lib/service-location';
import DirectoryMap from '@/components/maps/DirectoryMap';
import { directoryFilters, openVisit } from '@/lib/directory-visit';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useOrderTechnicians } from '@/components/service-orders/OrderTechnician';
import { MapPin, Search, UserRound } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { matchesEquipment, searchText } from '@/lib/equipmentSearch';
import { brazilianStates, serviceTypeLabels } from '@/types/technician';
import { useAuth } from '@/context/AuthContext';
export default function FindTechnician() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const expanded = location.hash === '#mapa-ampliado';
  function setParams(next:URLSearchParams) {
    navigate({pathname:location.pathname, search:directoryFilters(next), hash:expanded ? location.hash : ''});
  }
  return <PublicLayout section="assistencia">
    {expanded ? <h1 className="sr-only">Encontrar técnico</h1> :
      <PhotoHeading title="Encontrar técnico" description="Busque por equipamento, especialidade e região." photo="tecnico"/>}
    <section id={expanded ? "mapa-ampliado" : undefined} className="in-frame ux-section ux-directory">
      <TechnicianResults key={location.state?.rankingVisitKey ?? location.key} params={params} setParams={setParams} enlarged={expanded}/>
    </section>
  </PublicLayout>;
}
export function TechnicianResults({params,setParams,inline=false,enlarged=false}:{
  params:URLSearchParams; setParams:(next:URLSearchParams)=>void; inline?:boolean; enlarged?:boolean;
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
  const ranking=rankingFilters(params);
  const ranked=ranking.rating>0 || ranking.reply || ranking.start || ranking.sort!=='padrao';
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
  }), [data,query,equipment,group,specialty,ranking.rating,ranking.reply,ranking.start]);
  const location = useLocation();
  const navigate=useNavigate();
  const filters=directoryFilters(params);
  const visit=useMemo(()=>openVisit(location.key,filters,location.state?.directoryView),[location.key,filters,location.state]);
  function changeRanking(next:URLSearchParams) {
    const search=directoryFilters(next);
    navigate({pathname:location.pathname,search,hash:location.hash},{
      replace:true,preventScrollReset:true,state:{...location.state,rankingVisitKey:location.state?.rankingVisitKey ?? location.key,
        directoryView:{...visit,filters:search}},
    });
  }
  const geo=useNearbyDirectory(compatible,city,state,visit.origin);
  const rows=useMemo(()=>ranking.sort==='padrao'?geo.rows:[...geo.rows].sort((a,b)=>compareRanking(a.tech,b.tech,ranking.sort)),[geo.rows,ranking.sort]);
  const locations={...geo,rows};
  const [mapWindow,setMapWindow] = useState<DirectoryWindow | null>(null);
  const [allRegions,setAllRegions] = useState(false);
  const visible = locations.rows.flatMap(row => row.point && mapWindow && withinArea(row.point,mapWindow.area)
    ? [{...row,point:row.point}] : []);
  const directoryWide=allRegions || (ranked && !locations.destination);
  const matches = locations.destination || directoryWide ? locations.rows : visible;
  function chooseState(uf:string) {
    const next=new URLSearchParams(params);
    next.set('cidade',locations.city);
    next.set('estado',uf);
    setParams(next);
  }
  function apply(form: HTMLFormElement) {
    const next = new URLSearchParams(params);
    for (const [key, val] of new FormData(form)) {
      const value = String(val).trim();
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const region=parseCityRegion(next.get('cidade') ?? '', next.get('estado') ?? '');
    if (region.city) next.set('cidade',region.city);
    if (region.state) next.set('estado',region.state);
    const model = next.get('equipamento');
    if (model && group && !group.types.some(type => type === model)) next.delete('categoria');
    setParams(next);
  }
  const applyCategory = (id: string) => {
    const next = new URLSearchParams(params);
    const category = equipmentCategories.find(g => g.id === id);
    if (category && equipment && !category.types.includes(equipment)) next.delete('equipamento');
    if (id) next.set('categoria', id);
    else next.delete('categoria');
    setParams(next);
  };
  const requestUrl = (id: string, type: string) => {
    const request = new URLSearchParams({tecnico: id, tipo: type});
    if(locations.destination?.city) request.set('cidade',locations.destination.city);
    if(locations.destination?.state) request.set('estado',locations.destination.state);
    if (equipment) request.set('equipamento', equipment);
    return '/cliente/solicitar-servico?' + request;
  };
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
      {performanceLabels(t).map(line=><p key={line}>{line}</p>)}
      {t.resposta_1h_pct==null && t.inicio_24h_pct==null && <small>Rapidez de atendimento · histórico insuficiente</small>}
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
  return <>
        <RankingFilters params={params} onChange={changeRanking}/>
        <DirectoryMap ranked={ranked} locations={locations} visible={visible} mapWindow={mapWindow} setMapWindow={setMapWindow} loading={isLoading} failed={isError} connected={connected} updated={dataUpdatedAt}
          canPublish={userType === 'technician'} visit={visit} enlarged={enlarged} requestUrl={requestUrl} inline={inline} chooseState={chooseState}/>
        {inline ? <>
          {isError && <button className="ux-secondary" onClick={()=>void refetch()}>Tentar carregar os técnicos</button>}

        </> : <>
        <form id="filtros-tecnicos"
          key={params.toString()}
          className="ux-filter-form"
          aria-label="Buscar técnicos por equipamento e localização"
          onSubmit={(e) => {
            e.preventDefault();
            apply(e.currentTarget);
          }}
        >
          <label>
            Equipamento
            <select name="equipamento" defaultValue={equipment}>
              <option value="">Qualquer equipamento</option>
              {equipmentCategories.map((g) => (
                <optgroup key={g.id} label={g.label}>
                  {g.types.map((type) => (
                    <option value={type} key={type}>
                      {equipmentTypeLabels[type]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            Cidade ou CEP
            <input
              name="cidade"
              placeholder="Cidade ou CEP"
              defaultValue={city}
              autoComplete="address-level2"
            />
          </label>
          <FormAutofill cep="cidade" citySearch address={false} fields={{estado:'estado'}}/>
          <button className="ux-primary">
            <Search size={17} /> Buscar técnicos
          </button>
          <details className="ux-more-filters" open={state || query || specialty ? true : undefined}>
            <summary>Mais filtros</summary>
            <div>
              <label>
                Nome ou especialidade
                <input name="nome" defaultValue={query} />
              </label>
              <label>
                Estado
                <select name="estado" defaultValue={state}>
                  <option value="">Todos</option>
                  {brazilianStates.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Serviço
                <select name="especialidade" defaultValue={specialty}>
                  <option value="">Todos</option>
                  {Object.entries(serviceTypeLabels).map(([key, s]) => (
                    <option key={key} value={key}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </details>
        </form>
        <div className="ux-chips" role="group" aria-label="Categoria de equipamento">
          <button aria-pressed={!group} onClick={() => applyCategory('')}>
            Todos
          </button>
          {equipmentCategories.map((g) => (
            <button key={g.id} aria-pressed={group?.id === g.id} onClick={() => applyCategory(g.id)}>
              {g.id === 'others' ? 'Costura' : g.label}
            </button>
          ))}
        </div>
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
            onClick={()=>setAllRegions(!allRegions)}>{allRegions?'Mostrar só esta área':'Ver todos os técnicos compatíveis'}</button>}
          {(ranked || Array.from(params.keys()).some((k) => k in names)) && (
            <button
              className="ux-link"
              onClick={() => {
                setParams(new URLSearchParams());
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
        {!isLoading && !isError && matches.length === 0 && (
          <div className="ux-inline">
            {(!isAuthenticated || userType === 'customer') && (
              <Link className="ux-link" to={equipment
                ? '/cliente/solicitar-servico?' + new URLSearchParams({ equipamento: equipment })
                : '/cliente/solicitar-servico'}>Abrir chamado e escolher técnico depois</Link>
            )}
          </div>
        )}
        {isError ? (
          <button className="ux-secondary" onClick={() => void refetch()}>
            Tentar novamente
          </button>
        ) : (
          <div className="ux-people">{matches.map(renderTech)}</div>
        )}
      </>}
    </>;
}
