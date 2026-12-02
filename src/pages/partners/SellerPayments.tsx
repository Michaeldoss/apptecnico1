import { useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { SellerProgram, SellerQuote } from '@/types/storePartners';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { checkoutUrl } from '@/hooks/useCarteira';
import { unwrap } from './partnerUi';

export function ReceiptForm({ quote, refresh }: { quote: SellerQuote; refresh: () => Promise<unknown> }) {
  const [edit, setEdit] = useState(false);
  const save = useMutation({
    mutationFn: async (v: { reference: string; refund: number }) =>
      unwrap(
        await supabase.rpc('partner_receipt', {
          p_quote: quote.id,
          p_order: quote.order!,
          p_amount: quote.amount!,
          p_reference: v.reference,
          p_refunded: v.refund,
        }),
      ),
    onSuccess: async () => {
      await refresh();
      setEdit(false);
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    save.mutate({
      reference: String(v.get('ref') ?? quote.reference).trim(),
      refund: Number(v.get('refund') ?? 0),
    });
  }
  if (!quote.amount || quote.refunded === quote.amount) return null;
  if (!edit)
    return (
      <button className="ux-link" onClick={() => setEdit(true)}>
        {quote.paid_at ? 'Registrar estorno' : 'Informar pagamento recebido'}
      </button>
    );
  return (
    <form className="ux-form" onSubmit={submit}>
      <p>
        Informe o recebimento somente após conferir o pagamento do comprador. O valor liberado ao afiliado sai
        do saldo da sua loja.
      </p>
      <label>
        Referência do recebimento
        <input
          name="ref"
          defaultValue={quote.reference ?? ''}
          readOnly={!!quote.reference}
          required
          maxLength={120}
          placeholder="Identificador do Pix ou da baixa financeira"
        />
      </label>
      {quote.paid_at && (
        <label>
          Total já estornado neste produto (R$)
          <input
            name="refund"
            type="number"
            min={quote.refunded}
            max={quote.amount}
            step=".01"
            required
            defaultValue={quote.refunded}
          />
        </label>
      )}
      <div className="ux-inline">
        <button disabled={save.isPending} className="ux-primary">
          {quote.paid_at ? 'Salvar estorno' : 'Confirmar recebimento'}
        </button>
        <button type="button" className="ux-link" onClick={() => setEdit(false)}>
          Cancelar
        </button>
      </div>
      {save.isError && (
        <p role="alert">Não foi possível registrar. Confira o pedido, a referência e os valores.</p>
      )}
    </form>
  );
}
export function SellerBalance({
  program,
  refresh,
}: {
  program: SellerProgram;
  refresh: () => Promise<unknown>;
}) {
  const [raw, setRaw] = useState(''),
    [key, setKey] = useState(''),
    [keyError, setKeyError] = useState(''),
    pending = useRef<{ amount: number; id: string }>();
  const start = useMutation({
    mutationFn: async (amount: number) => {
      if (pending.current?.amount !== amount) pending.current = { amount, id: crypto.randomUUID() };
      const { data, error } = await supabase.functions.invoke('partner-settlement', {
        body: { id: pending.current.id, amount },
      });
      const next = checkoutUrl(data?.checkout);
      if (error || !next) throw new Error('Checkout indisponível');
      return next;
    },
    onSuccess: (next) => window.location.assign(next),
  });
  const generate = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('partner_integration_key')),
    onSuccess: async (value) => {
      setKey(value ?? '');
      setKeyError('');
      await refresh();
    },
  });
  const endpoint = 'https://zvokljetwvykcpolyqgp.supabase.co/functions/v1/partner-settlement?action=receipt';
  return (
    <section className="cp-section">
      <h2>Saldo para comissões</h2>
      <strong className="partner-rate">{formatCurrency(program.reserve ?? 0)}</strong>
      <p>
        Quando um pedido é pago, a comissão é liberada usando este saldo. Depósitos entram pelo valor líquido
        confirmado pelo Mercado Pago.
      </p>
      <details>
        <summary>Adicionar saldo e ver depósitos</summary>
        <form
          className="partner-terms"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate(Number(raw));
          }}
        >
          <label>
            Valor do depósito (R$)
            <input
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              type="number"
              min="10"
              max="999999"
              step=".01"
              required
            />
          </label>
          <button disabled={start.isPending} className="ux-primary">
            Continuar no Mercado Pago
          </button>
        </form>
        {start.isError && <p role="alert">Não foi possível abrir o pagamento. Tente novamente.</p>}
        {(program.topups ?? []).map((t) => (
          <p key={t.id}>
            {new Date(t.created_at).toLocaleDateString('pt-BR')} · {formatCurrency(t.amount)} ·{' '}
            {t.reconciled ? (
              'Crédito líquido ' + formatCurrency(t.credited)
            ) : checkoutUrl(t.checkout) ? (
              <a className="ux-link" href={checkoutUrl(t.checkout)}>
                Retomar depósito
              </a>
            ) : (
              'Aguardando checkout'
            )}
          </p>
        ))}
        <button type="button" className="ux-link" onClick={() => void refresh()}>
          Atualizar saldo
        </button>
      </details>
      <details className="partner-integration">
        <summary>Integrar pedidos pagos da loja</summary>
        <p>
          Seu sistema financeiro pode avisar o Instalei quando receber um pedido ou registrar um estorno. Use
          a chave apenas no servidor da loja.
        </p>
        <p>
          Envie um POST em JSON para este endereço com a chave no cabeçalho <code>X-Instalei-Key</code>.
        </p>
        <code className="partner-code">{endpoint}</code>
        <p>
          Informe o identificador da cotação, o número do pedido, o valor vendido deste produto, a referência
          do pagamento e o total acumulado de estornos. Para localizar a primeira indicação protegida, você
          também pode enviar <code>produto_id</code> e <code>email_comprador</code> no lugar de{' '}
          <code>cotacao_id</code>.
        </p>
        <pre className="partner-code">
          {JSON.stringify(
            {
              cotacao_id: 'UUID da cotação',
              pedido: '1234',
              valor_produto: 1000,
              referencia_pagamento: 'PIX-1234',
              total_estornado: 0,
            },
            null,
            2,
          )}
        </pre>
        <button
          className="ux-link"
          disabled={generate.isPending}
          onClick={() => {
            if (!program.has_key || window.confirm('Substituir a chave? Atualize também o sistema da loja.'))
              generate.mutate();
          }}
        >
          {program.has_key ? 'Substituir chave da integração' : 'Gerar chave da integração'}
        </button>
        {key && (
          <div>
            <label>
              Chave gerada
              <input
                type="password"
                value={key}
                readOnly
                aria-label="Chave gerada"
                onFocus={(e) => e.target.select()}
              />
            </label>
            <button
              type="button"
              className="ux-link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(key);
                  setKeyError('Chave copiada.');
                } catch {
                  setKeyError('Selecione a chave e copie manualmente.');
                }
              }}
            >
              Copiar chave
            </button>
            <p role="status">{keyError}</p>
          </div>
        )}
        {generate.isError && <p role="alert">Não foi possível gerar a chave.</p>}
      </details>
    </section>
  );
}
