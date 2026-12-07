import { ProfileLink, ratingText } from '@/components/reputation/Reputation';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { loadOrderTechnicians } from '@/components/service-orders/OrderTechnician';
import { cityKey, distanceKm, servicePoint, type ServicePoint } from '@/lib/service-location';
import { brazilianStates } from '@/types/technician';

const ServiceAreaMap = lazy(() => import('./ServiceAreaMap'));
type Directory = Awaited<ReturnType<typeof loadOrderTechnicians>>;
type Cities = Record<string, ServicePoint>;
const states = new Set(brazilianStates.map(state => state.value));
const km = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export default function DirectoryMap({ technicians, loading, failed, connected, updated, canPublish, filterKey, requestUrl }: {
  technicians: Directory;
  connected: boolean;
  updated: number;
  canPublish: boolean;
  loading: boolean;
  failed: boolean;
  filterKey: string;
  requestUrl: (id: string, type: string) => string;
}) {
  const [selection, setSelection] = useState<{key: string; pin: string}>();
  const [origin, setOrigin] = useState<{point: ServicePoint; device: boolean}>();
  const regions = useMemo(() => [...new Set(technicians
    .filter(t => !servicePoint(t.latitude, t.longitude) && t.cidade)
    .map(t => t.estado?.trim().toUpperCase() ?? '').filter(uf => states.has(uf)))].sort(), [technicians]);
  const lookups = useQueries({queries: regions.map(uf => ({
    queryKey: ['mapa-municipios', uf],
    staleTime: Infinity,
    queryFn: async () => {
      const response = await fetch('/mapa/' + uf + '.json');
      if (!response.ok) throw new Error('Falha ao carregar a região.');
      return await response.json() as Cities;
    },
  }))});
  const entries = technicians.flatMap(tech => {
    const base = servicePoint(tech.latitude, tech.longitude);
    const uf = tech.estado?.trim().toUpperCase() ?? '';
    const city = tech.cidade && lookups[regions.indexOf(uf)]?.data?.[cityKey(tech.cidade)];
    const point = base || (Array.isArray(city) && servicePoint(city[0], city[1]));
    if (!point) return [];
    return [{tech, point, regional: !base, pin: point.join(','), distance: origin ? distanceKm(origin.point,point) : null}];
  });
  const groups = new Map<string, typeof entries>();
  for (const row of entries) {
    const group = groups.get(row.pin);
    if (group) group.push(row);
    else groups.set(row.pin,[row]);
  }
  const pins = [...groups.entries()].map(([id, rows]) => ({
    id, point: rows[0].point, regional: rows.every(row => row.regional),
    label: rows.slice(0,4).map(({tech}) => (tech.nome || 'Técnico') + ' · ' + ratingText(tech.stars,tech.reviews_count)).join('\n')
      + (rows.length>4?'\n+'+(rows.length-4)+' técnicos neste ponto':'')
      + (rows[0].regional?'\nRegião de '+rows[0].tech.cidade:''),
  }));
  const active = selection?.key === filterKey ? selection.pin : undefined;
  const atPin = active ? groups.get(active) : undefined;
  const ranked = [...entries].sort((a,b) => (a.distance ?? 0) - (b.distance ?? 0));
  const nearby = atPin ?? (origin ? ranked.slice(0, 3) : []);
  const pending = loading || lookups.some(q => q.isPending);
  return <section className="directory-map" aria-labelledby="mapa-titulo">
    <div className="directory-map-head">
      <div><h2 id="mapa-titulo">Técnicos no mapa</h2>
        <p>Aproxime o mapa e selecione um ponto para ver quem atende na região.</p></div>
      <a className="ux-link" href="#filtros-tecnicos">Filtrar técnicos</a>
    </div>
    <div className="directory-map-body">
      <Suspense fallback={<p role="status">Abrindo mapa…</p>}>
        <ServiceAreaMap pins={pins} viewKey={filterKey} selected={atPin ? active : undefined}
          onSelect={pin => setSelection({key: filterKey, pin})}
          onOrigin={(point, device) => { setOrigin({point,device}); setSelection(undefined); }}/>
      </Suspense>
      <aside className="directory-map-key" aria-label="Profissionais e legenda do mapa">
        <h3>{atPin ? 'Técnicos neste ponto' : origin ? 'Mais próximos' : 'Nesta busca'}</h3>
        <p role="status">{pending ? 'Localizando as regiões…' : failed && !technicians.length ? 'Diretório indisponível no momento.' : entries.length
          ? entries.length + (entries.length === 1 ? ' técnico no mapa.' : ' técnicos no mapa.')
          : 'Nenhum técnico desta busca tem localização publicada no mapa.'}</p>
        {lookups.some(q => q.isError) && <button className="ux-link" onClick={() => lookups.filter(q => q.isError).forEach(q => void q.refetch())}>Recarregar regiões</button>}
        <p className="directory-map-updates">{failed ? 'Aguardando atualização' : connected ? 'Atualizações ao vivo' : 'Atualização automática'}
          {updated > 0 && <> · <time dateTime={new Date(updated).toISOString()}>{new Date(updated).toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time></>}</p>
        {canPublish && <Link className="ux-link" to="/tecnico/perfil#base-de-atendimento">Configurar minha base</Link>}
        <p className="map-legend"><i aria-hidden="true"/>Base publicada <i className="regional" aria-hidden="true"/>Região da cidade</p>
        {origin && <p>Distância em linha reta {origin.device ? 'da sua localização' : 'do ponto escolhido'}.</p>}
        {nearby.length > 0 && <ul className="map-shortlist">{nearby.map(({tech,regional,distance}) => <li key={tech.id}>
          <ProfileLink role="tecnico" id={tech.id} mean={tech.stars} count={tech.reviews_count}/>
          <strong>{tech.nome || 'Técnico'}</strong>
          <span>{regional ? 'Região de ' : 'Base de atendimento'}{regional ? tech.cidade : tech.cidade ? ' · ' + tech.cidade : ''}
            {distance !== null && ' · aprox. ' + km.format(distance) + ' km'}</span>
          <Link className="ux-link" to={requestUrl(tech.id, 'orcamento')}>Pedir orçamento</Link>
        </li>)}</ul>}
        {atPin && origin && <button className="ux-link" onClick={() => setSelection(undefined)}>Ver os mais próximos</button>}
        <a className="ux-link" href="#resultados-tecnicos">Ver lista de técnicos</a>
      </aside>
    </div>
  </section>;
}
