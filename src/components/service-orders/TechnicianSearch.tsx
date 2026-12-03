import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, History } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { searchText } from '@/lib/equipmentSearch';
import { servicePoint, summarizeVisits, withinArea, type MapArea } from '@/lib/service-location';
const ServiceAreaMap = lazy(() => import('@/components/maps/ServiceAreaMap'));

type Option = {
  id: string;
  nome: string | null;
  cidade: string | null;
  estado: string | null;
  latitude: number | null;
  longitude: number | null;
};
type Props = { options: Option[]; client: string; value: string; onChange: (id: string) => void };
const label = (t: Option) =>
  [t.nome || 'Técnico', [t.cidade, t.estado].filter(Boolean).join('/')].filter(Boolean).join(' · ');

export function TechnicianSearch({ options, client, value, onChange }: Props) {
  const [mode, setMode] = useState<'lista' | 'mapa' | 'anteriores'>('lista');
  return (
    <div className="ux-wide technician-search">
      <div className="tech-search-modes" role="group" aria-label="Onde buscar técnicos">
        <button type="button" aria-pressed={mode === 'lista'} onClick={() => setMode('lista')}>
          Lista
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
      {mode === 'mapa' && <MappedTechnicians options={options} value={value} onChange={onChange} />}
      {mode === 'anteriores' && (
        <PreviousTechnicians options={options} client={client} value={value} onChange={onChange} />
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
function PreviousTechnicians({ options, client, value, onChange }: Props) {
  const history = useQuery({
    queryKey: ['previous-service-technicians', client],
    enabled: !!client,
    queryFn: async () => {
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from('ordens_servico')
          .select('tecnico_id,data_conclusao,updated_at,created_at')
          .eq('cliente_id', client)
          .in('status', ['em_diagnostico', 'em_andamento', 'aguardando_aceite', 'contestada', 'concluida'])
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
      .sort((a, b) => Date.parse(b.last) - Date.parse(a.last));
  }, [history.data, options]);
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
