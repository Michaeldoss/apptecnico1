import { FormEvent, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { statusTone } from '@/lib/status-tone';
import { FileText } from 'lucide-react';
import { formatCurrency } from '@/lib/format';

const quoteLabels: Record<string, string> = { enviado: 'Enviado', aprovado: 'Aprovado', rejeitado: 'Recusado', expirado: 'Vencido' };

type Props = { orderId: string; client: string; technician: string; issuer?: boolean; closed?: boolean };
export default function OrderQuote({ orderId, client, technician, issuer = false, closed = false }: Props) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const q = useQuery({
    refetchInterval: closed ? false : 20000,
    queryKey: ['quotes', orderId, client, technician, issuer],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orcamentos')
        .select('id,status,descricao,valor_total,valor_total_pecas,data_validade,data_aprovacao')
        .eq('ordem_servico_id', orderId)
        .in('status', ['enviado', 'aprovado', 'rejeitado', 'expirado'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data.map(item => ({
        ...item,
        status: item.status === 'enviado' && item.data_validade && Date.parse(item.data_validade) <= Date.now() ? 'expirado' : item.status,
      }));
    },
  });
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      fields = new FormData(form);
    const deadline = String(fields.get('deadline') || '');
    if (deadline && Date.parse(deadline) <= Date.now()) {setNotice('Escolha uma validade futura.'); return;}
    const description = String(fields.get('scope') ?? '').trim();
    const labor = Math.round(Number(fields.get('labor')) * 100),
      parts = Math.round(Number(fields.get('parts')) * 100);
    if (
      description.length < 10 ||
      !Number.isSafeInteger(labor + parts) ||
      labor < 0 ||
      parts < 0 ||
      labor + parts <= 0
    ) {
      setNotice('Descreva o serviço e informe um valor total maior que zero.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase
        .from('orcamentos')
        .insert({
          tecnico_id: technician,
          cliente_id: client,
          ordem_servico_id: orderId,
          titulo: 'Proposta de atendimento',
          descricao: description,
          status: 'enviado',
          ...(deadline ? { data_validade: new Date(deadline).toISOString() } : {}),
          valor_visita: labor / 100,
          valor_total_pecas: parts / 100,
          valor_subtotal: (labor + parts) / 100,
          valor_total: (labor + parts) / 100,
        });
      if (error) throw error;
      form.reset();
      setNotice('Proposta enviada. O cliente tem um aviso no painel para revisar o orçamento.');
    } catch {
      setNotice('Não foi possível enviar. Confira se já existe uma proposta para este chamado.');
    } finally {
      await Promise.all([q.refetch(),cache.invalidateQueries({queryKey:['customer-orders',client]}),
        cache.invalidateQueries({queryKey:['technician-assigned-orders',technician]}),
        cache.invalidateQueries({queryKey:['rastreio-historico']})]);
      setBusy(false);
    }
  }
  async function decide(id: string, status: 'aprovado' | 'rejeitado') {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('orcamentos')
        .update({ status })
        .eq('id', id)
        .eq('status', 'enviado')
        .eq('cliente_id', client)
        .select('id')
        .single();
      if (error) throw error;
      setNotice(
        status === 'aprovado'
          ? 'Orçamento aprovado. O técnico tem um aviso no painel com o seu aceite.'
          : 'Orçamento recusado. O técnico tem um aviso no painel com a sua decisão.',
      );
    } catch {
      setNotice('Não foi possível registrar a decisão. Confira a situação atual da proposta.');
    } finally {
      await Promise.all([q.refetch(),cache.invalidateQueries({queryKey:['customer-orders',client]}),
        cache.invalidateQueries({queryKey:['technician-assigned-orders',technician]}),
        cache.invalidateQueries({queryKey:['rastreio-historico']})]);
      setBusy(false);
    }
  }
  return (
    <section className="ux-order-sheet portal-quote" data-tone={statusTone(q.data?.[0]?.status ?? 'rascunho')}>
      <h3><FileText size={19} aria-hidden="true"/> Orçamento do atendimento</h3>
      {q.isPending ? (
        <p role="status">Consultando propostas…</p>
      ) : q.isError ? (
        <button className="ux-link" onClick={() => q.refetch()}>
          Tentar consultar novamente
        </button>
      ) : (
        <>
          {q.data.length === 0 && <p>Aguardando uma proposta do técnico.</p>}
          {q.data.map((item) => (
            <div key={item.id} className="space-y-2 py-3">
              <div className="portal-quote-value"><strong>{formatCurrency(Number(item.valor_total))}</strong>
                <span className="portal-status" data-tone={statusTone(item.status)}>{quoteLabels[item.status ?? ''] ?? item.status}</span>
              </div>
              <p className="whitespace-pre-line">{item.descricao}</p>
              <p>Peças incluídas no total: {formatCurrency(Number(item.valor_total_pecas ?? 0))}.</p>
              {item.data_validade && <p>Validade: {new Date(item.data_validade).toLocaleString('pt-BR')}</p>}
              {item.data_aprovacao && (
                <p>Aceito em {new Date(item.data_aprovacao).toLocaleString('pt-BR')}.</p>
              )}
              {!issuer &&
                !closed &&
                item.status === 'enviado' &&
                (!item.data_validade || Date.parse(item.data_validade) > Date.now()) && (
                  <>
                    <p>
                      Ao aprovar, você contrata o serviço pelo valor acima. Nenhum valor será debitado neste aceite. A cobrança protegida pelo site ainda está indisponível. Uma taxa de visita ou diagnóstico precisa do seu aceite separado.
                    </p>
                    <div className="ux-inline">
                      <button
                        disabled={busy}
                        className="ux-primary"
                        onClick={() => decide(item.id, 'aprovado')}
                      >
                        Aprovar orçamento
                      </button>
                      <button
                        disabled={busy}
                        className="ux-secondary"
                        onClick={() => decide(item.id, 'rejeitado')}
                      >
                        Recusar
                      </button>
                    </div>
                  </>
                )}
            </div>
          ))}
          {issuer && !closed && !q.data.some((i) => ['aprovado', 'enviado'].includes(i.status ?? '')) && (
            <form className="ux-form" onSubmit={send}>
              <label>
                Serviço e peças incluídas
                <textarea required name="scope" minLength={10} maxLength={4000} />
              </label>
              <label>
                Serviço e deslocamento, incluindo eventual taxa (R$)
                <input name="labor" type="number" min="0" step=".01" required />
              </label>
              <label>
                Total das peças (R$)
                <input name="parts" type="number" min="0" step=".01" required defaultValue="0" />
              </label>
              <label>Validade da proposta (opcional)<input type="datetime-local" name="deadline" /></label>
              <button disabled={busy} className="ux-primary">
                Enviar orçamento para aprovação
              </button>
            </form>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
