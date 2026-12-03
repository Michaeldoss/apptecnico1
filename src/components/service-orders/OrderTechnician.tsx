import { TechnicianSearch } from './TechnicianSearch';
import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const chooseLater = 'depois';

export function useOrderTechnicians() {
  return useQuery({
    queryKey: ['order-technician-options'],
    staleTime: 30000,
    queryFn: async () => {
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from('tecnicos_public')
          .select('id,nome,cidade,estado,latitude,longitude')
          .eq('ativo', true)
          .order('nome')
          .order('id')
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    },
  });
}

type Directory = ReturnType<typeof useOrderTechnicians>;
type SelectProps = {
  directory: Directory;
  client: string;
  value: string;
  onChange: (value: string) => void;
  allowLater?: boolean;
};

export function TechnicianSelect({ directory, client, value, onChange, allowLater }: SelectProps) {
  const options = useMemo(
    () => directory.data?.filter((t) => t.id !== client) ?? [],
    [directory.data, client],
  );
  return (
    <>
      {directory.isSuccess && (
        <TechnicianSearch options={options} client={client} value={value} onChange={onChange} />
      )}
      <label className="ux-wide">
        Técnico responsável
        <select name="technician" required value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="" disabled>
            Selecione um técnico
          </option>
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {[t.nome || 'Técnico', [t.cidade, t.estado].filter(Boolean).join('/')]
                .filter(Boolean)
                .join(' · ')}
            </option>
          ))}
          {allowLater && <option value={chooseLater}>Escolher depois</option>}
        </select>
      </label>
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
        !options.length && (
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

export function AssignOrderTechnician({ orderId, client }: { orderId: string; client: string }) {
  const directory = useOrderTechnicians();
  const cache = useQueryClient();
  const [selection, setSelection] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selection) return;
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
        <TechnicianSelect directory={directory} client={client} value={selection} onChange={setSelection} />
        <div className="ux-inline ux-wide">
          <button
            className="ux-primary"
            disabled={busy || !directory.data?.some((t) => t.id === selection)}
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
