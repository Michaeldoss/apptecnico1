import type { MapOrigin } from '@/lib/service-location';
import { useNearbyDirectory } from '@/components/maps/useNearbyDirectory';
import { orderMapOrigin, orderCity, type Destination } from '@/lib/service-coverage';
import { TechnicianSearch } from './TechnicianSearch';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const chooseLater = 'depois';

export async function loadOrderTechnicians() {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from('tecnicos_reputacao')
      .select('id,nome,cidade,estado,latitude,longitude,especialidades,foto_perfil_url,verificado,empresarial,stars,reviews_count,cobertura_modo,cobertura_estados,cobertura_raio_km,resposta_1h_pct,resposta_amostra,inicio_24h_pct,inicio_amostra')
      .eq('ativo', true)
      .order('nome')
      .order('id')
      .range(offset, offset + 499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export function useOrderTechnicians(live = false, onConnection?: (connected: boolean) => void) {
  const cache = useQueryClient();
  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      if (timer !== undefined || document.hidden) return;
      timer = setTimeout(() => {
        timer = undefined;
        void cache.invalidateQueries({ queryKey: ['order-technician-options'] });
      }, 350);
    }
    const channel = supabase.channel('public-technician-map')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mapa_tecnicos_revisao' }, refresh)
      .subscribe(status => {
        onConnection?.(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') refresh();
      });
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      void supabase.removeChannel(channel);
    };
  }, [cache, live, onConnection]);
  return useQuery({
    queryKey: ['order-technician-options'],
    staleTime: 30000,
    refetchInterval: live ? 60000 : false,
    queryFn: loadOrderTechnicians,
  });
}

type Directory = ReturnType<typeof useOrderTechnicians>;
export function useOrderCoverage(directory:Directory, address:string, point?:MapOrigin) {
  const region=orderCity(address);
  const locations=useNearbyDirectory(directory.data ?? [],region.city,region.state,undefined,point);
  return {options:locations.destination?.state && (locations.destination?.city || point) ? locations.rows.map(row=>row.tech) : [],destination:locations.destination};
}
type SelectProps = {
  directory: Directory;
  eligible: Awaited<ReturnType<typeof loadOrderTechnicians>>;
  destination?: Destination;
  client: string;
  value: string;
  onChange: (value: string) => void;
  allowLater?: boolean;
};

export function TechnicianSelect({ directory, eligible, destination, client, value, onChange, allowLater }: SelectProps) {
  const options = useMemo(
    () => eligible.filter((t) => t.id !== client),
    [eligible, client],
  );
  return (
    <>
      {!destination?.state && <p className="ux-wide" role="status">Informe a cidade e a UF do atendimento para consultar os técnicos disponíveis.</p>}
      {directory.isSuccess && destination?.state && (
        <TechnicianSearch options={options} client={client} value={value} onChange={onChange} />
      )}
      {allowLater && (
        <label className="tech-later ux-wide">
          <input
            type="checkbox"
            checked={value === chooseLater}
            onChange={(e) => onChange(e.target.checked ? chooseLater : '')}
          />
          Escolher o técnico depois
        </label>
      )}
      {directory.isError ? (
        <p role="alert" className="ux-wide">
          Não foi possível carregar os técnicos.{' '}
          <button type="button" className="ux-link" onClick={() => void directory.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : directory.isPending ? (
        <p className="ux-wide" role="status">
          Carregando técnicos…
        </p>
      ) : (
        destination?.state && !options.length && (
          <p className="ux-wide" role="status">
            Nenhum técnico disponível agora.{' '}
            <button type="button" className="ux-link" onClick={() => void directory.refetch()}>
              Atualizar lista
            </button>
          </p>
        )
      )}
    </>
  );
}

export function AssignedTechnician({ id }: { id: string }) {
  const directory = useOrderTechnicians();
  const technician = directory.data?.find((t) => t.id === id);
  return <>{technician?.nome || (directory.isPending ? 'Consultando…' : 'Técnico vinculado')}</>;
}

export function AssignOrderTechnician({ orderId, client, address }: { orderId: string; client: string; address:string }) {
  const directory = useOrderTechnicians();
  const cache = useQueryClient();
  const original=orderCity(address ?? '');
  const [municipality,setMunicipality]=useState([original.city,original.state].filter(Boolean).join('/'));
  const originalLookup=useOrderCoverage(directory,address ?? '');
  const hasMunicipality=!!originalLookup.destination?.city;
  const fixedPoint=useMemo(()=>orderMapOrigin(address ?? ''),[address]);
  const {options,destination}=useOrderCoverage(directory,hasMunicipality?address:municipality,fixedPoint);
  const [selection, setSelection] = useState('');
  const eligible=options.some(t=>t.id===selection && t.id!==client);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !eligible) return;
    setBusy(true);
    setProblem('');
    try {
      const { error } = await supabase.rpc('atribuir_tecnico_os', {
        p_ordem: orderId,
        p_tecnico: selection,
      });
      if (error) throw error;
    } catch (e) {
      const error = e as { code?: string; message?: string };
      setProblem(
        error.code === 'P0001' && error.message
          ? error.message
          : 'Não foi possível encaminhar. Tente novamente neste chamado.',
      );
      void directory.refetch();
    } finally {
      await cache.invalidateQueries({ queryKey: ['customer-orders', client] });
      setBusy(false);
    }
  }
  return (
    <section className="ux-notice space-y-3">
      <h3>Escolher técnico para este chamado</h3>
      <p>Seu pedido está salvo. Escolha quem vai recebê-lo no painel de atendimentos.</p>
      <form className="ux-form" onSubmit={submit}>
        <label>Cidade e UF do atendimento<input value={municipality} readOnly={hasMunicipality} placeholder="Ex.: Joinville/SC" onChange={e=>{setMunicipality(e.target.value);setSelection('');}} required/></label>
        <TechnicianSelect
          directory={directory} eligible={options} destination={destination}
          client={client}
          value={selection}
          onChange={setSelection}
        />
        <div className="ux-inline ux-wide">
          <button
            className="ux-primary"
            disabled={busy || !eligible}
          >
            {busy ? 'Encaminhando…' : 'Encaminhar chamado'}
          </button>
        </div>
        {problem && (
          <p className="ux-wide" role="alert">
            {problem}
          </p>
        )}
      </form>
    </section>
  );
}
