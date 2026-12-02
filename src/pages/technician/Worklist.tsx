import OrderQuote from '@/components/service-orders/OrderQuote';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import TechnicianLayout from '@/components/layout/TechnicianLayout';
import { supabase } from '@/integrations/supabase/client';

const statuses: Record<string, string> = {
  aberta: 'Aberta',
  agendada: 'Agendada',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};
const nextStates: Record<string, string[]> = {
  aberta: ['agendada', 'em_andamento', 'cancelada'],
  agendada: ['agendada', 'em_andamento', 'cancelada'],
  em_andamento: ['concluida', 'cancelada'],
};
export default function Worklist({ schedule = false }: { schedule?: boolean }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const selected = params.get('ordem');
  const [term, setTerm] = useState('');
  const [quoteFor, setQuoteFor] = useState('');
  const [editing, setEditing] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const query = useQuery({
    queryKey: ['technician-assigned-orders', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordens_servico')
        .select('id,cliente_id,titulo,status,descricao,endereco_servico,data_agendada')
        .eq('tecnico_id', user!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = (query.data ?? []).filter(
    (o) =>
      (!selected || o.id === selected) &&
      (!schedule || (o.data_agendada && ['agendada', 'em_andamento'].includes(o.status ?? ''))) &&
      [o.titulo, o.endereco_servico, o.status].join(' ').toLowerCase().includes(term.toLowerCase()),
  );
  if (schedule) rows.sort((a, b) => a.data_agendada!.localeCompare(b.data_agendada!));
  async function update(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    if (!user || busy) return;
    const f = new FormData(e.currentTarget);
    const date = String(f.get('visit') ?? '');
    const status = String(f.get('status'));
    if (status === 'agendada' && !date) {
      setMessage('Escolha uma data e hora para agendar a visita.');
      return;
    }
    const previous = query.data?.find((row) => row.id === id);
    if (!previous) return;
    const time = date ? new Date(date).toISOString() : null;
    const changed = time ? Date.parse(time) !== Date.parse(previous.data_agendada ?? '') : false;
    if (changed && Date.parse(time!) <= Date.now()) {
      setMessage('Escolha uma data e uma hora futuras.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const updateOrder = supabase
        .from('ordens_servico')
        .update({ status, ...(changed ? { data_agendada: time } : {}) })
        .eq('id', id)
        .eq('tecnico_id', user.id)
        .eq('status', previous.status!);
      const { error } = await (
        previous.data_agendada
          ? updateOrder.eq('data_agendada', previous.data_agendada)
          : updateOrder.is('data_agendada', null)
      )
        .select('id')
        .single();
      if (error) throw error;
      await query.refetch();
      setEditing('');
      setMessage('Atendimento atualizado.');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      setMessage(
        code === '23505'
          ? 'Você já tem outra visita nesse horário. Escolha outro horário.'
          : 'Não foi possível salvar. Confira a situação atual e a data da visita.',
      );
      await query.refetch();
    } finally {
      setBusy(false);
    }
  }
  return (
    <TechnicianLayout
      title={schedule ? 'Minha agenda' : 'Chamados recebidos'}
      subtitle={
        schedule
          ? 'Datas confirmadas nas suas ordens de serviço.'
          : 'Consulte os pedidos atribuídos a você e marque as visitas.'
      }
      action={
        <Link className="ux-primary" to={schedule ? '/tecnico/servicos' : '/tecnico/ordens-servico'}>
          {schedule ? 'Agendar um chamado' : 'Ordens de serviço'}
        </Link>
      }
    >
      {selected && (
        <button className="ux-link" onClick={() => setParams({})}>
          Mostrar todos os chamados
        </button>
      )}
      <label className="ux-list-filter">
        Pesquisar atendimento
        <input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Assunto, local ou situação"
        />
      </label>
      {message && (
        <p role="status" className="ux-notice">
          {message}
        </p>
      )}
      <div className="ux-records">
        {query.isLoading ? (
          <p role="status">Consultando atendimentos…</p>
        ) : query.isError ? (
          <button className="ux-secondary" onClick={() => void query.refetch()}>
            Falha na consulta. Tentar novamente
          </button>
        ) : rows.length ? (
          rows.map((o) => (
            <article key={o.id} id={'os-' + o.id}>
              <div>
                <span className="ux-status">{statuses[o.status ?? ''] ?? o.status}</span>
                <h2>{o.titulo}</h2>
                <p>
                  {o.endereco_servico} ·{' '}
                  {o.data_agendada ? new Date(o.data_agendada).toLocaleString('pt-BR') : 'Data a combinar'}
                </p>
                <details>
                  <summary>Ver descrição</summary>
                  <p className="whitespace-pre-line">{o.descricao}</p>
                </details>
              </div>
              {o.cliente_id && user && (
                <div>
                  <button
                    className="ux-link"
                    aria-expanded={quoteFor === o.id}
                    onClick={() => setQuoteFor(quoteFor === o.id ? '' : o.id)}
                  >
                    Orçamento
                  </button>
                  {quoteFor === o.id && (
                    <OrderQuote
                      orderId={o.id}
                      client={o.cliente_id}
                      technician={user.id}
                      issuer
                      closed={['cancelada', 'concluida'].includes(o.status ?? '')}
                    />
                  )}
                </div>
              )}
              {!!nextStates[o.status ?? ''] && (
                <button
                  className="ux-secondary"
                  onClick={() => {
                    setEditing(o.id);
                    setMessage('');
                  }}
                >
                  Atualizar atendimento
                </button>
              )}
              {editing === o.id && (
                <form className="ux-form ux-work-update" onSubmit={(e) => void update(e, o.id)}>
                  <label>
                    Situação
                    <select name="status" defaultValue={nextStates[o.status ?? '']?.[0]}>
                      {Object.entries(statuses)
                        .filter(([k]) => nextStates[o.status ?? '']?.includes(k))
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Data e hora da visita
                    <input
                      name="visit"
                      type="datetime-local"
                      defaultValue={
                        o.data_agendada
                          ? new Date(
                              Date.parse(o.data_agendada) -
                                new Date(o.data_agendada).getTimezoneOffset() * 60000,
                            )
                              .toISOString()
                              .slice(0, 16)
                          : ''
                      }
                    />
                  </label>
                  <div className="ux-inline">
                    <button className="ux-primary" disabled={busy}>
                      Salvar
                    </button>
                    <button className="ux-link" type="button" onClick={() => setEditing('')}>
                      Cancelar edição
                    </button>
                  </div>
                </form>
              )}
            </article>
          ))
        ) : (
          <p className="ux-empty">
            {schedule
              ? 'Nenhuma visita agendada para esta seleção.'
              : 'Nenhum chamado encontrado para esta seleção.'}
          </p>
        )}
      </div>
    </TechnicianLayout>
  );
}
