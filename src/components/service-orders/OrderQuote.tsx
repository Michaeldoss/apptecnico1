import AgreedPrice from './AgreedPrice';
import { FormEvent, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { statusTone } from '@/lib/status-tone';
import { PaymentFields, TermsSummary, cents, formLabel } from './QuoteTerms';
import { FileText } from 'lucide-react';
import { formatCurrency } from '@/lib/format';

const quoteLabels: Record<string, string> = {
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  rejeitado: 'Recusado',
  expirado: 'Vencido',
};

type Props = {
  orderId: string;
  client: string;
  technician: string;
  issuer?: boolean;
  closed?: boolean;
};
export default function OrderQuote({
  orderId,
  client,
  technician,
  issuer = false,
  closed = false,
}: Props) {
  const cache = useQueryClient();
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const q = useQuery({
    refetchInterval: closed ? false : 20000,
    queryKey: ['quotes', orderId, client, technician, issuer],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orcamentos')
        .select(
          'id,status,descricao,valor_total,valor_total_pecas,data_validade,data_aprovacao,deslocamento_gratuito,valor_deslocamento,valor_total_mao_obra,pct_entrada_deslocamento,pct_entrada_mao_obra,pct_entrada_pecas,formas_propostas,entrada_proposta,aceites_pagamento_os(forma)',
        )
        .eq('ordem_servico_id', orderId)
        .in('status', ['enviado', 'aprovado', 'rejeitado', 'expirado'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data.map((item) => ({
        ...item,
        status:
          item.status === 'enviado' &&
          item.data_validade &&
          Date.parse(item.data_validade) <= Date.now()
            ? 'expirado'
            : item.status,
      }));
    },
  });
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      fields = new FormData(form);
    const deadline = String(fields.get('deadline') || '');
    if (deadline && Date.parse(deadline) <= Date.now()) {
      setNotice('Escolha uma validade futura.');
      return;
    }
    const description = String(fields.get('scope') ?? '').trim();
    const amounts = ['travel', 'labor', 'parts'].map((key) =>
      cents(String(fields.get(key) || '0')),
    );
    const travelMode = fields.get('travel_mode');
    if (travelMode !== 'gratis' && travelMode !== 'cobrar') {
      setNotice('Escolha como cobrar o deslocamento neste orçamento.');
      return;
    }
    const freeTravel = travelMode === 'gratis';
    if (!freeTravel && !(amounts[0] > 0)) {
      setNotice('Informe um valor de deslocamento maior que zero.');
      return;
    }
    if (freeTravel) amounts[0] = 0;
    const rates = ['travel_pct', 'labor_pct', 'parts_pct'].map((key) =>
      Number(fields.get(key)),
    );
    if (freeTravel) rates[0] = 0;
    const methods = fields
      .getAll('forma')
      .map(Number)
      .sort((a, b) => a - b);
    const total = amounts.reduce((a, b) => a + b, 0);
    const entry = amounts.reduce(
      (sum, v, i) => sum + Math.round((v * rates[i]) / 100),
      0,
    );
    if (
      description.length < 10 ||
      !Number.isSafeInteger(total) ||
      total < 1 ||
      total > 9999999999 ||
      amounts.some((v) => v < 0)
    ) {
      setNotice(
        'Descreva o serviço e informe um total entre R$ 0,01 e R$ 99.999.999,99.',
      );
      return;
    }
    if (!methods.length || Math.max(...methods) > (total - entry || total)) {
      setNotice(
        'Escolha ao menos uma forma de pagamento. Cada parcela precisa ter pelo menos um centavo.',
      );
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from('orcamentos').insert({
        tecnico_id: technician,
        cliente_id: client,
        ordem_servico_id: orderId,
        titulo: 'Proposta de atendimento',
        descricao: description,
        status: 'enviado',
        ...(deadline
          ? { data_validade: new Date(deadline).toISOString() }
          : {}),
        deslocamento_gratuito: freeTravel,
        valor_deslocamento: amounts[0] / 100,
        valor_total_mao_obra: amounts[1] / 100,
        valor_total_pecas: amounts[2] / 100,
        pct_entrada_deslocamento: rates[0],
        pct_entrada_mao_obra: rates[1],
        pct_entrada_pecas: rates[2],
        formas_propostas: methods,
        valor_subtotal: total / 100,
        valor_total: total / 100,
      });
      if (error) throw error;
      form.reset();
      setNotice(
        'Proposta enviada. O cliente tem um aviso no painel para revisar o orçamento.',
      );
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
      setNotice(message.startsWith('Verificação cadastral') ? message :
        'Não foi possível enviar. Confira se já existe uma proposta para este chamado.',
      );
    } finally {
      await Promise.all([
        q.refetch(),
        cache.invalidateQueries({ queryKey: ['customer-orders', client] }),
        cache.invalidateQueries({
          queryKey: ['technician-assigned-orders', technician],
        }),
        cache.invalidateQueries({ queryKey: ['rastreio-historico'] }),
      ]);
      setBusy(false);
    }
  }
  async function decide(
    id: string,
    status: 'aprovado' | 'rejeitado',
    method?: number,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } =
        method !== undefined && status === 'aprovado'
          ? await supabase.rpc('aceitar_condicoes_os', {
              p_orcamento: id,
              p_forma: method,
            })
          : await supabase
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
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
      setNotice(message.startsWith('Verificação cadastral') ? message :
        'Não foi possível registrar a decisão. Confira a situação atual da proposta.',
      );
    } finally {
      await Promise.all([
        q.refetch(),
        cache.invalidateQueries({ queryKey: ['customer-orders', client] }),
        cache.invalidateQueries({
          queryKey: ['technician-assigned-orders', technician],
        }),
        cache.invalidateQueries({ queryKey: ['rastreio-historico'] }),
      ]);
      setBusy(false);
    }
  }
  return (
    <section
      id={'proposta-'+orderId} className="ux-order-sheet portal-quote"
      data-tone={statusTone(q.data?.[0]?.status ?? 'rascunho')}
    >
      <h3>
        <FileText size={19} aria-hidden="true" /> Orçamento do atendimento
      </h3>
      {q.isPending ? (
        <p role="status">Consultando propostas…</p>
      ) : q.isError ? (
        <button className="ux-link" onClick={() => q.refetch()}>
          Tentar consultar novamente
        </button>
      ) : (
        <>
          {q.data.length === 0 && <p>Aguardando uma proposta do técnico.</p>}
          {!closed && !q.data.some((i) => i.status === 'aprovado') && (
            <AgreedPrice
              order={orderId}
              client={client}
              technician={technician}
              issuer={issuer}
              quote={q.data.find((i) => i.status === 'enviado')?.id ?? null}
            />
          )}
          {q.data.map((item) => (
            <div key={item.id} className="space-y-2 py-3">
              <div className="portal-quote-value">
                <strong>{formatCurrency(Number(item.valor_total))}</strong>
                <span
                  className="portal-status"
                  data-tone={statusTone(item.status)}
                >
                  {quoteLabels[item.status ?? ''] ?? item.status}
                </span>
              </div>
              <p className="whitespace-pre-line">{item.descricao}</p>
              {item.formas_propostas ? (
                <>
                  <TermsSummary
                    freeTravel={item.deslocamento_gratuito}
                    amounts={[
                      cents(item.valor_deslocamento),
                      cents(item.valor_total_mao_obra),
                      cents(item.valor_total_pecas),
                    ]}
                    rates={[
                      Number(item.pct_entrada_deslocamento),
                      Number(item.pct_entrada_mao_obra),
                      Number(item.pct_entrada_pecas),
                    ]}
                    entryCents={cents(item.entrada_proposta)}
                    choice={
                      item.aceites_pagamento_os?.forma ??
                      choices[item.id] ??
                      (item.formas_propostas.length === 1
                        ? item.formas_propostas[0]
                        : undefined)
                    }
                  />
                  {!item.aceites_pagamento_os && (
                    <p>
                      Opções oferecidas ·{' '}
                      {item.formas_propostas.map(formLabel).join(' · ')}
                    </p>
                  )}
                  {!issuer &&
                    !closed &&
                    item.status === 'enviado' &&
                    item.formas_propostas.length > 1 && (
                      <label className="quote-choice">
                        Como você quer pagar{' '}
                        {Number(item.entrada_proposta) <
                          Number(item.valor_total) &&
                        Number(item.entrada_proposta) > 0
                          ? 'o saldo'
                          : 'o total'}
                        ?
                        <select
                          value={choices[item.id] ?? ''}
                          onChange={(e) =>
                            setChoices({
                              ...choices,
                              [item.id]: Number(e.target.value),
                            })
                          }
                        >
                          <option value="" disabled>
                            Escolha uma condição
                          </option>
                          {item.formas_propostas.map((v) => (
                            <option key={v} value={v}>
                              {formLabel(v)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                </>
              ) : (
                <>
                  {(item.deslocamento_gratuito || Number(item.valor_deslocamento)>0) && <p>
                    Deslocamento · {item.deslocamento_gratuito ? 'Gratuito' : formatCurrency(Number(item.valor_deslocamento))}
                  </p>}
                  <p>Peças incluídas no total: {formatCurrency(Number(item.valor_total_pecas ?? 0))}.</p>
                </>
              )}
              {item.data_validade && (
                <p>
                  Validade:{' '}
                  {new Date(item.data_validade).toLocaleString('pt-BR')}
                </p>
              )}
              {item.data_aprovacao && (
                <p>
                  Aceito em{' '}
                  {new Date(item.data_aprovacao).toLocaleString('pt-BR')}.
                </p>
              )}
              {!issuer &&
                !closed &&
                item.status === 'enviado' &&
                (!item.data_validade ||
                  Date.parse(item.data_validade) > Date.now()) && (
                  <>
                    <p>
                      Ao aprovar, você contrata o serviço pelo valor acima.
                      Nenhum valor será debitado neste aceite. A cobrança
                      protegida pelo site ainda está indisponível. Uma taxa de
                      visita ou diagnóstico precisa do seu aceite separado.
                    </p>
                    <div className="ux-inline">
                      <ConfirmQuote key={JSON.stringify([item,choices[item.id]])}
                        disabled={busy || (!!item.formas_propostas && item.formas_propostas.length>1 && choices[item.id]===undefined)}
                        total={Number(item.valor_total)} entry={Number(item.entrada_proposta??0)}
                        method={choices[item.id]??item.formas_propostas?.[0]}
                        expires={item.data_validade}
                        approve={()=>void decide(item.id,'aprovado',choices[item.id]??item.formas_propostas?.[0])}/>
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
          {issuer &&
            !closed &&
            !q.data.some((i) =>
              ['aprovado', 'enviado'].includes(i.status ?? ''),
            ) && (
              <form className="ux-form" onSubmit={send}>
                <label>
                  Serviço e peças incluídas
                  <textarea
                    required
                    name="scope"
                    minLength={10}
                    maxLength={4000}
                  />
                </label>
                <PaymentFields />
                <label>
                  Validade da proposta (opcional)
                  <input type="datetime-local" name="deadline" />
                </label>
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

function ConfirmQuote({disabled,total,entry,method,expires,approve}:{
  disabled:boolean;total:number;entry:number;method?:number;expires:string|null;approve:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [expired,setExpired]=useState(false);
  return <>
    <button className="ux-primary" disabled={disabled || expired} onClick={()=>dialog.current?.showModal()}>
      {expired?'Orçamento vencido':'Revisar e aprovar'}
    </button>
    <dialog className="quote-check" ref={dialog} aria-label="Confirmar orçamento">
      <h3>Confirmar contratação</h3>
      <strong>Total do serviço · {formatCurrency(total)}</strong>
      {entry>0 && <p>Entrada combinada · {formatCurrency(entry)}{entry<total?' via Pix':method!==undefined?' via '+formLabel(method):''}</p>}
      {method!==undefined && entry<total && <p>{entry>0?'Saldo no aceite final':'Pagamento'} · {formatCurrency(total-entry)} via {formLabel(method)}</p>}
      <p>O aceite contrata o serviço. O Instalei não fará nenhum débito agora. A cobrança protegida ainda está indisponível.</p>
      <p>Visita ou diagnóstico exigem aprovação separada.</p>
      <div className="ux-inline">
        <button type="button" className="ux-secondary" autoFocus onClick={()=>dialog.current?.close()}>Voltar</button>
        <button type="button" className="ux-primary" disabled={disabled} onClick={()=>{
          dialog.current?.close();
          if(expires && Date.parse(expires)<=Date.now()){setExpired(true);return;}
          approve();
        }}>Aprovar orçamento</button>
      </div>
    </dialog>
  </>;
}
