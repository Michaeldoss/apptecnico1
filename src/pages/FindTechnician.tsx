import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Search, UserRound } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { supabase } from '@/integrations/supabase/client';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';
import { matchesEquipment, searchText } from '@/lib/equipmentSearch';
import { brazilianStates, serviceTypeLabels, type Technician } from '@/types/technician';
const UniversalMap = lazy(() => import('@/components/maps/UniversalMap'));
export default function FindTechnician() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Technician | null>(null);
  const names = {
    cidade: 'Cidade',
    estado: 'Estado',
    nome: 'Nome ou especialidade',
    especialidade: 'Serviço',
    equipamento: 'Equipamento',
    categoria: 'Categoria',
  };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['directory', 'public'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tecnicos_public')
        .select('id,nome,cidade,estado,especialidades,foto_perfil_url,latitude,longitude,verificado')
        .eq('ativo', true)
        .order('nome');
      if (error) throw error;
      return data ?? [];
    },
  });
  const value = params.get('equipamento') ?? '';
  const equipment = Object.prototype.hasOwnProperty.call(equipmentTypeLabels, value)
    ? (value as EquipmentType)
    : undefined;
  const city = params.get('cidade') ?? '',
    state = params.get('estado') ?? '',
    query = params.get('nome') ?? '',
    specialty = params.get('especialidade') ?? '';
  const group = equipmentCategories.find((g) => g.id === params.get('categoria'));
  const all = data ?? [];
  const matches = all.filter((t) => {
    const specs = t.especialidades ?? [];
    const text = searchText([t.nome, t.cidade, t.estado, ...specs].join(' '));
    return (
      (!query || text.includes(searchText(query))) &&
      (!city || searchText(t.cidade ?? '').includes(searchText(city))) &&
      (!state || t.estado === state) &&
      (!equipment || matchesEquipment(specs, equipment)) &&
      (!group || group.types.some((type) => matchesEquipment(specs, type))) &&
      (!specialty ||
        specs.some(
          (s) =>
            searchText(s).includes(searchText(serviceTypeLabels[specialty] ?? specialty)) ||
            s === specialty,
        ))
    );
  });
  function apply(form: HTMLFormElement) {
    const next = new URLSearchParams(params);
    for (const [key, val] of new FormData(form)) {
      const value = String(val).trim();
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSelected(null);
    setParams(next);
  }
  const applyCategory = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set('categoria', id);
    else next.delete('categoria');
    setSelected(null);
    setParams(next);
  };
  const points = matches.filter(
    (t) => t.latitude != null && t.longitude != null && (t.latitude !== 0 || t.longitude !== 0),
  );
  const markers: Technician[] = points.map((t, i) => ({
    id: i + 1,
    name: t.nome || 'Técnico',
    location: [t.cidade, t.estado].filter(Boolean).join(' · '),
    specialties: t.especialidades ?? [],
    description: '',
    reviewCount: 0,
    rating: 0,
    coordinates: [t.latitude!, t.longitude!],
  }));
  const renderTech = (t: (typeof all)[number]) => (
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
          </p>
        </div>
      </div>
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
          to={'/cliente/solicitar-servico?tipo=orcamento&tecnico=' + encodeURIComponent(t.id)}
        >
          Pedir orçamento
        </Link>
        <Link
          className="ux-link"
          to={'/cliente/solicitar-servico?tipo=visita&tecnico=' + encodeURIComponent(t.id)}
        >
          Solicitar visita
        </Link>
      </div>
    </article>
  );
  return (
    <PublicLayout>
      <PhotoHeading
        title="Encontrar técnico"
        description="Busque por equipamento, especialidade e região."
        photo="tecnico"
      />
      <section className="in-frame ux-section ux-directory">
        <form
          key={params.toString()}
          className="ux-filter-form"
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
            Cidade
            <input
              name="cidade"
              placeholder="Digite a cidade"
              defaultValue={city}
              autoComplete="address-level2"
            />
          </label>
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
        <div className="ux-chips" aria-label="Categoria de equipamento">
          <button aria-pressed={!group} onClick={() => applyCategory('')}>
            Todos
          </button>
          {equipmentCategories.map((g) => (
            <button key={g.id} aria-pressed={group?.id === g.id} onClick={() => applyCategory(g.id)}>
              {g.id === 'others' ? 'Costura' : g.label}
            </button>
          ))}
        </div>
        <div className="ux-results-heading">
          <p className="in-search-status" role="status">
            {isLoading
              ? 'Buscando técnicos…'
              : isError
                ? 'Não foi possível carregar o diretório.'
                : matches.length
                  ? matches.length +
                    ' ' +
                    (matches.length === 1 ? 'técnico encontrado' : 'técnicos encontrados')
                  : 'Nenhum técnico encontrado com esses filtros.'}
          </p>
          {Array.from(params.keys()).some((k) => k in names) && (
            <button
              className="ux-link"
              onClick={() => {
                setSelected(null);
                setParams({});
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
        {isError ? (
          <button className="ux-secondary" onClick={() => void refetch()}>
            Tentar novamente
          </button>
        ) : (
          <Tabs defaultValue="list">
            <TabsList>
              <TabsTrigger value="list">Lista de Técnicos</TabsTrigger>
              <TabsTrigger value="map">Mapa</TabsTrigger>
            </TabsList>
            <TabsContent value="list">
              <div className="ux-people">{matches.map(renderTech)}</div>
            </TabsContent>
            <TabsContent value="map">
              {markers.length ? (
                <>
                  <Suspense fallback={<p>Carregando mapa…</p>}>
                    <UniversalMap
                      technicians={markers}
                      selectedTechnician={selected}
                      setSelectedTechnician={setSelected}
                      height="400px"
                    />
                  </Suspense>
                  {selected && points[selected.id - 1] && renderTech(points[selected.id - 1])}
                </>
              ) : (
                <p className="ux-empty">Nenhum técnico desta busca informou a posição no mapa.</p>
              )}
            </TabsContent>
          </Tabs>
        )}
      </section>
    </PublicLayout>
  );
}
