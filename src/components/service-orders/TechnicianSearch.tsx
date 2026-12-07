import RankingFilters from '@/components/maps/RankingFilters';
import { compareRanking, meetsRanking, performanceLabels, rankingFilters, type RankedTechnician, type Ranking } from '@/lib/technician-ranking';
import { coverageText, type Coverage } from '@/lib/service-coverage';
import { ratingText } from '@/components/reputation/Reputation';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, History, CheckCircle2, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { serviceTypeLabels } from '@/types/technician';
import { searchText } from '@/lib/equipmentSearch';
import { servicePoint, summarizeVisits, withinArea, type MapArea } from '@/lib/service-location';
const ServiceAreaMap = lazy(() => import('@/components/maps/ServiceAreaMap'));

type Option = Partial<Coverage> & RankedTechnician & {
  id: string;
  nome: string | null;
  especialidades: string[] | null;
  cidade: string | null;
  estado: string | null;
  latitude: number | null;
  longitude: number | null;
};
type Props = { options: Option[]; client: string; value: string; onChange: (id: string) => void };
const label = (t: Option) =>
  [t.nome || 'Técnico', ratingText(t.stars,t.reviews_count), [t.cidade, t.estado].filter(Boolean).join('/')].filter(Boolean).join(' · ');

export function TechnicianSearch({ options, client, value, onChange }: Props) {
  const [mode, setMode] = useState<'lista' | 'mapa' | 'anteriores'>('lista');
  const [search, setSearch] = useState('');
  const [params,setParams]=useState(()=>new URLSearchParams());
  const ranking=rankingFilters(params);
  const eligible=options.filter(t=>meetsRanking(t,ranking)).sort((a,b)=>compareRanking(a,b,ranking.sort));
  const skills = (t: Option) =>
    (t.especialidades ?? []).map(
      (s) => equipmentTypeLabels[s as EquipmentType] ?? serviceTypeLabels[s] ?? s,
    );
  const filtered = eligible.filter((t) =>
    searchText([label(t), ...skills(t)].join(' ')).includes(searchText(search)),
  );
  return (
    <div className="ux-wide technician-search">
      <RankingFilters params={params} onChange={setParams}/>
      <div className="tech-search-modes" role="group" aria-label="Onde buscar técnicos">
        <button type="button" aria-pressed={mode === 'lista'} onClick={() => setMode('lista')}>
          <Search size={16} /> Por nome ou especialidade
        </button>
        <button type="button" aria-pressed={mode === 'mapa'} onClick={() => setMode('mapa')}>
          <MapPin size={16} />
          Buscar no mapa
        </button>
        <button type="button" aria-pressed={mode === 'anteriores'} onClick={() => setMode('anteriores')}>
          <History size={16} />
          Quem já me atendeu
        </button>
      </div>
      {mode === 'lista' && (
        <section className="tech-search-panel" aria-label="Escolher profissional">
          <label>
            Nome, cidade ou especialidade
            <input
              type="search"
              placeholder="Ex.: Joinville, DTF ou nome do técnico"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </label>
          <ul>
            {filtered.map((t) => (
              <li key={t.id}>
                <button type="button" aria-pressed={value === t.id} onClick={() => onChange(t.id)}>
                  <span>
                    <strong>{t.nome || 'Técnico'}</strong><small>{ratingText(t.stars,t.reviews_count)}</small><small>{coverageText(t)}</small>{performanceLabels(t).map(line=><small key={line}>{line}</small>)}
                    <small>
                      {[[t.cidade, t.estado].filter(Boolean).join('/'), skills(t).join(' · ')]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  {value === t.id && <CheckCircle2 aria-label="Selecionado" size={19} />}
                </button>
              </li>
            ))}
          </ul>
          {!filtered.length && <p role="status">Nenhum profissional encontrado com esses dados.</p>}
        </section>
      )}
      {mode === 'mapa' && <MappedTechnicians options={eligible} value={value} onChange={onChange} />}
      {mode === 'anteriores' && (
        <PreviousTechnicians sort={ranking.sort} options={eligible} client={client} value={value} onChange={onChange} />
      )}
    </div>
  );
}
function MappedTechnicians({ options, value, onChange }: Omit<Props, 'client'>) {
  const [search, setSearch] = useState('');
  const [area, setArea] = useState<MapArea | null>(null);
  const allPins = useMemo(
    () =>
      options.flatMap((t) => {
        const point = servicePoint(t.latitude, t.longitude);
        return point ? [{ id: t.id, label: label(t), point }] : [];
      }),
    [options],
  );
  const pins = useMemo(
    () => allPins.filter((pin) => searchText(pin.label).includes(searchText(search))),
    [allPins, search],
  );
  const visible = pins.filter((pin) => withinArea(pin.point, area));
  return (
    <section className="tech-search-panel" aria-label="Buscar técnico no mapa">
      <label>
        Buscar por cidade, estado ou nome
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder="Ex.: Joinville ou SC"
        />
      </label>
      <Suspense fallback={<p role="status">Abrindo mapa…</p>}>
        <ServiceAreaMap pins={pins} selected={value} onSelect={onChange} onArea={setArea} />
      </Suspense>
      {!allPins.length ? (
        <p role="status">
          Ainda não há técnicos com base publicada no mapa. Você pode escolher pela lista de nomes.
        </p>
      ) : !pins.length ? (
        <p role="status">Nenhum técnico com base publicada corresponde à busca.</p>
      ) : !visible.length ? (
        <p role="status">Nenhum técnico nesta área. Mova o mapa ou diminua o zoom.</p>
      ) : (
        <ul aria-label="Técnicos nesta área">
          {visible.map((pin) => (
            <li key={pin.id}>
              <button type="button" aria-pressed={value === pin.id} onClick={() => onChange(pin.id)}>
                {pin.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
function PreviousTechnicians({ options, client, value, onChange, sort }: Props & {sort:Ranking}) {
  const history = useQuery({
    queryKey: ['previous-service-technicians', client],
    enabled: !!client,
    queryFn: async () => {
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from('rastreio_os')
          .select('tecnico_id,data_conclusao,updated_at,created_at')
          .eq('cliente_id', client)
          .or(
            'houve_chegada.eq.true,status.in.(em_diagnostico,em_andamento,aguardando_aceite,contestada,concluida)',
          )
          .order('id')
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    },
  });
  const previous = useMemo(() => {
    const visits = summarizeVisits(history.data ?? []);
    return options
      .flatMap((t) => {
        const v = visits.get(t.id);
        return v ? [{ tech: t, ...v }] : [];
      })
      .sort((a, b) => compareRanking(a.tech,b.tech,sort) || Date.parse(b.last) - Date.parse(a.last));
  }, [history.data, options, sort]);
  return (
    <section aria-label="Técnicos de atendimentos anteriores" className="tech-search-panel">
      {history.isPending ? (
        <p role="status">Consultando seus atendimentos…</p>
      ) : history.isError ? (
        <button type="button" className="ux-link" onClick={() => void history.refetch()}>
          Tentar carregar seu histórico
        </button>
      ) : !previous.length ? (
        <p role="status">
          Nenhum técnico disponível já registrou diagnóstico, manutenção ou entrega em um chamado seu.
        </p>
      ) : (
        <ul>
          {previous.map(({ tech, count, last }) => (
            <li key={tech.id}>
              <button type="button" aria-pressed={value === tech.id} onClick={() => onChange(tech.id)}>
                <strong>{label(tech)}</strong>
                <small>
                  {count} {count === 1 ? 'atendimento' : 'atendimentos'} · Último registro em{' '}
                  {new Date(last).toLocaleDateString('pt-BR')}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
