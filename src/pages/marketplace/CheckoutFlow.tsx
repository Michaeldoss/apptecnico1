import FormAutofill from '@/components/address/FormAutofill';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, MapPin, PackageCheck, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { areaForRole } from '@/components/layout/navigation';
import { formatCurrency } from '@/lib/format';
import { validProductId } from '@/lib/marketplace';
import './checkout-flow.css';

type Address = {
  cep: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
};
type Choice = {
  service: string | null;
  freight: number | null;
  days: number | null;
  preferred?: 'PIX' | 'CREDIT_CARD' | 'NONE';
  method: 'PIX' | 'CREDIT_CARD' | 'NONE';
};
type Group = {
  subtotal: number;
  service: string;
  freight: number | null;
  days: number | null;
  method: Choice['method'];
  maxInstallments: number;
  preferred?: Choice['method'];
};
type Quote = { id: string; expires: string; shops: Record<string, Group> };
type Rate = { service: string; price: number; days: number | null };
type Shipping = { shopId: string; message?: string; options?: Rate[] };
type Row = {
  id: string;
  quantity: number;
  referral?: string;
  offer?: { nome: string; loja: string; loja_id: string; preco: number };
};
export async function checkoutCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('market-checkout', { body });
  if (error) {
    const response = await error.context?.json?.().catch(() => null);
    throw Error(
      typeof response?.error === 'string'
        ? response.error
        : 'Não foi possível consultar o checkout. Tente novamente.',
    );
  }
  if (!data) throw Error('O checkout não respondeu. Tente novamente.');
  return data;
}
const blank: Address = {
  cep: '',
  endereco: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  estado: '',
};
const labels: Record<keyof Address, string> = {
  cep: 'CEP',
  endereco: 'Rua ou avenida',
  numero: 'Número',
  complemento: 'Complemento (opcional)',
  bairro: 'Bairro',
  cidade: 'Cidade',
  estado: 'UF',
};
const methods = { PIX: 'Pix', CREDIT_CARD: 'Cartão de crédito', NONE: 'Pré-pedido sem cobrança' };
const steps = ['Endereço', 'Entrega', 'Pagamento', 'Revisão'];
export function StepNav({ step }: { step: number }) {
  return (
    <ol className="co-steps" aria-label="Etapas da compra">
      {steps.map((s, i) => (
        <li aria-current={step === i ? 'step' : undefined} data-done={i < step} key={s}>
          <span>{i < step ? <Check size={14} /> : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}
export default function CheckoutFlow({ rows, clear }: { rows: Row[]; clear: () => void }) {
  const { user, userType, isLoading } = useAuth();
  const { pathname, search } = useLocation();
  const area = areaForRole(userType);
  if (isLoading) return <p role="status">Consultando sua conta…</p>;
  if (!user)
    return (
      <section className="mk-panel">
        <StepNav step={0} />
        <h2>Entre para escolher a entrega</h2>
        <p>Seu carrinho continua aqui depois do login.</p>
        <Link className="mk-primary" to="/login" state={{ from: { pathname, search } }}>
          Entrar e continuar
        </Link>
      </section>
    );
  if (!area || area === 'admin') return <p>Entre com um perfil de comprador para continuar.</p>;
  return (
    <Flow
      key={user.id + JSON.stringify(rows.map((r) => [r.id, r.quantity, r.offer?.preco, r.referral]))}
      rows={rows}
      clear={clear}
      userId={user.id}
      table={area === 'tecnico' ? 'tecnicos' : area === 'loja' ? 'lojas' : 'clientes'}
    />
  );
}
function Flow({
  rows,
  clear,
  userId,
  table,
}: {
  rows: Row[];
  clear: () => void;
  userId: string;
  table: 'clientes' | 'lojas' | 'tecnicos';
}) {
  const [step, setStep] = useState(0),
    [address, setAddress] = useState<Address | null>(null),
    [choices, setChoices] = useState<Record<string, Choice>>({});
  const [quote, setQuote] = useState<Quote | null>(null),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState('');
  const navigate = useNavigate(),
    cache = useQueryClient();
  const intent = useRef<{ key: string; id: string } | null>(null);
  const addressQ = useQuery({
    queryKey: ['shipping-address', userId, table],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table)
        .select('cep,endereco,numero,complemento,bairro,cidade,estado')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const options = useQuery({
    queryKey: ['checkout-options', userId],
    queryFn: () =>
      checkoutCall<{ sandboxShop: string | null; maxInstallments: number }>({ action: 'options' }),
    retry: false,
  });
  const lines = rows
    .map((r) => ({
      id: r.id,
      quantity: r.quantity,
      price: r.offer!.preco,
      referral: validProductId(r.referral ?? null) ? r.referral! : null,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const shops = [...new Map(rows.map((r) => [r.offer!.loja_id, r.offer!.loja])).entries()];
  const freight = useQuery({
    queryKey: ['checkout-freight', userId, address?.cep, lines],
    enabled: !!address && step === 1,
    retry: false,
    staleTime: 180000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ quotes: Shipping[] }>('store-freight', {
        body: { cep: address?.cep, items: lines.map(({ id, quantity }) => ({ id, quantity })) },
      });
      if (error || !Array.isArray(data?.quotes)) throw Error('Cotação indisponível.');
      return data.quotes;
    },
  });
  const subtotal = lines.reduce((sum, l) => sum + Math.round(l.price * 100) * l.quantity, 0) / 100;
  const canTest = (id: string) => options.data?.sandboxShop === id && choices[id]?.freight != null;
  const isTest = shops.some(([id]) => choices[id]?.method && choices[id].method !== 'NONE');
  function next(n: number) {
    setErr('');
    setStep(n);
  }
  function saveAddress(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const a = { ...blank };
    for (const k of Object.keys(a) as (keyof Address)[]) a[k] = String(f.get(k) ?? '').trim();
    a.cep = a.cep.replace(/\D/g, '');
    a.estado = a.estado.toUpperCase();
    if (
      !/^\d{8}$/.test(a.cep) ||
      !' AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO '.includes(
        ' ' + a.estado + ' ',
      )
    ) {
      setErr('Confira o CEP e a UF do endereço.');
      return;
    }
    if (a.cep !== address?.cep) setChoices({});
    setQuote(null);
    setAddress(a);
    next(1);
  }
  function chooseShop(id: string, c: Choice) {
    setChoices((old) => ({ ...old, [id]: c }));
    setQuote(null);
    setErr('');
  }
  async function review() {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const bytes = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify([userId, address, lines, choices])),
      );
      const key = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
      if (intent.current?.key !== key) {
        let id = crypto.randomUUID();
        try {
          const previous = JSON.parse(sessionStorage.getItem('instalei.market.review') || 'null');
          if (previous?.key === key && validProductId(previous.id)) id = previous.id;
          sessionStorage.setItem('instalei.market.review', JSON.stringify({ key, id }));
        } catch {}
        intent.current = { key, id };
      }
      const saved = await checkoutCall<Quote>({
        action: 'prepare',
        id: intent.current.id,
        address,
        lines,
        choices,
      });
      if (Date.parse(saved.expires) <= Date.now()) {
        intent.current = null;
        try {
          sessionStorage.removeItem('instalei.market.review');
        } catch {}
        setStep(1);
        throw Error('Cotação expirada. Consulte a entrega novamente.');
      }
      setQuote(saved);
      next(3);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!quote || busy) return;
    setBusy(true);
    setErr('');
    try {
      const { error } = await supabase.rpc('market_checkout_confirm', { p_quote: quote.id });
      if (error) {
        if (/expirada|estoque|preço|venda/i.test(error.message)) {
          intent.current = null;
          try {
            sessionStorage.removeItem('instalei.market.review');
          } catch {}
          setQuote(null);
          setStep(1);
          void freight.refetch();
          void cache.invalidateQueries({ queryKey: ['market-basket'] });
        }
        throw Error(
          /^(Verificação cadastral|Cotação|Revise |O preço|O estoque|Um anúncio|Limite)/.test(error.message)
            ? error.message
            : 'Não foi possível confirmar o pedido. Tente novamente.',
        );
      }
      try {
        sessionStorage.removeItem('instalei.market.review');
      } catch {}
      void cache.invalidateQueries({ queryKey: ['market-requests'] });
      clear();
      navigate('/minhas-compras?solicitacao=' + quote.id, { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function currentChoice(id:string){
    if(step===3 && quote)return quote.shops[id];
    const c=choices[id];
    if(step!==1 || !c?.service)return c;
    return freight.data?.find(q=>q.shopId===id)?.options?.some(o=>o.service===c.service&&o.price===c.freight&&o.days===c.days)?c:undefined;
  }
  const feesKnown = shops.every(([id]) => currentChoice(id)?.freight != null);
  const fees = shops.reduce((sum, [id]) => sum + Math.round((currentChoice(id)?.freight ?? 0) * 100), 0) / 100;
  return (
    <div className="co-wrap">
      <StepNav step={step} />
      <div className="mk-basket">
        <section className="mk-panel co-main">
          {step === 0 && (
            <>
              <h2>
                <MapPin /> Onde você quer receber?
              </h2>
              {addressQ.isPending && !address ? (
                <p role="status">Buscando endereço do cadastro…</p>
              ) : (
                <form className="co-address" onSubmit={saveAddress}>
                  {(Object.keys(blank) as (keyof Address)[]).map((k) => (
                    <label key={k} className={'co-' + k}>
                      {labels[k]}
                      <input
                        name={k}
                        required={k !== 'complemento'}
                        defaultValue={address?.[k] ?? addressQ.data?.[k] ?? ''}
                        inputMode={k === 'cep' ? 'numeric' : undefined}
                        maxLength={
                          k === 'cep'
                            ? 9
                            : k === 'estado'
                              ? 2
                              : k === 'numero'
                                ? 16
                                : k === 'endereco'
                                  ? 160
                                  : 80
                        }
                        pattern={
                          k === 'cep' ? '[0-9]{5}-?[0-9]{3}' : k === 'estado' ? '[A-Za-z]{2}' : undefined
                        }
                        autoComplete={
                          k === 'cep'
                            ? 'postal-code'
                            : k === 'cidade'
                              ? 'address-level2'
                              : k === 'estado'
                                ? 'address-level1'
                                : undefined
                        }
                      />
                    </label>
                  ))}
                  <FormAutofill cep="cep"/>
                  <button className="mk-primary">Continuar para entrega</button>
                </form>
              )}
            </>
          )}
          {step === 1 && (
            <>
              <h2>
                <Truck /> Escolha a entrega por loja
              </h2>
              <p>
                {address?.endereco}, {address?.numero} · {address?.cidade}/{address?.estado} · CEP{' '}
                {address?.cep}
              </p>
              {freight.isPending ? (
                <p role="status">Consultando as transportadoras…</p>
              ) : (
                <>
                  {shops.map(([id, name]) => {
                    const rate = freight.data?.find((q) => q.shopId === id);
                    return (
                      <fieldset key={id}>
                        <legend>{name}</legend>
                        {rate?.options?.length ? (
                          rate.options.map((o) => (
                            <label className="co-option" key={o.service}>
                              <input
                                type="radio"
                                name={'envio' + id}
                                checked={
                                  choices[id]?.service === o.service &&
                                  choices[id]?.freight === o.price &&
                                  choices[id]?.days === o.days
                                }
                                onChange={() =>
                                  chooseShop(id, {
                                    service: o.service,
                                    freight: o.price,
                                    days: o.days,
                                    method: 'NONE',
                                  })
                                }
                              />
                              <span>
                                <strong>{o.service}</strong>
                                <small>
                                  {o.days === null ? (o.service==='Retirada na loja'?'Combine o local e o horário com a loja':'Prazo não informado') : o.days === 0
                                    ? 'No dia da postagem'
                                    : o.days + ' dia(s) útil(eis) após postagem'}
                                </small>
                              </span>
                              <b>{formatCurrency(o.price)}</b>
                            </label>
                          ))
                        ) : (
                          <p>{rate?.message || 'Não foi possível obter um frete para esta loja.'}</p>
                        )}
                        <label className="co-option">
                          <input
                            type="radio"
                            name={'envio' + id}
                            checked={!!choices[id] && choices[id].service === null}
                            onChange={() =>
                              chooseShop(id, { service: null, freight: null, days: null, method: 'NONE' })
                            }
                          />
                          <span>
                            <strong>Combinar com a loja</strong>
                            <small>Enviar pré-pedido para consultar a entrega. Frete pendente.</small>
                          </span>
                        </label>
                      </fieldset>
                    );
                  })}
                  <button
                    className="ux-link"
                    onClick={() => {
                      setChoices({});
                      void freight.refetch();
                    }}
                  >
                    Atualizar fretes
                  </button>
                  <button
                    className="mk-primary"
                    disabled={freight.isFetching || shops.some(([id]) => !currentChoice(id))}
                    onClick={() => next(2)}
                  >
                    Continuar para pagamento
                  </button>
                </>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <h2>
                <CreditCard /> Como deseja pagar?
              </h2>
              {shops.map(([id, name]) => (
                <fieldset key={id}>
                  <legend>{name}</legend>
                  {canTest(id) ? (
                    <>
                      {(['PIX', 'CREDIT_CARD', 'NONE'] as const).map((method) => (
                        <label key={method} className="co-option">
                          <input
                            type="radio"
                            name={'pay' + id}
                            checked={choices[id].method === method}
                            onChange={() => chooseShop(id, { ...choices[id], method })}
                          />
                          <span>
                            <strong>{methods[method]}</strong>
                            {method !== 'NONE' && (
                              <small>
                                {method === 'PIX'
                                  ? 'Teste com QR Code e Pix Copia e Cola'
                                  : 'Teste no Asaas · até ' + options.data!.maxInstallments + 'x'}
                              </small>
                            )}
                          </span>
                        </label>
                      ))}
                    </>
                  ) : (
                    <>
                      <strong>Pré-pedido sem cobrança</strong>
                      <p>
                        {choices[id]?.freight === null
                          ? 'Combine o frete antes de pagar.'
                          : 'Esta loja ainda não recebe Pix ou cartão pelo Instalei.'}{' '}
                        A loja recebe sua solicitação.
                      </p>
                      <label>
                        Preferência de pagamento (opcional)
                        <select
                          value={choices[id]?.preferred ?? 'NONE'}
                          onChange={(e) =>
                            chooseShop(id, {
                              ...choices[id],
                              method: 'NONE',
                              preferred: e.target.value as Choice['method'],
                            })
                          }
                        >
                          <option value="NONE">Sem preferência</option>
                          <option value="PIX">Pix</option>
                          <option value="CREDIT_CARD">Cartão de crédito</option>
                        </select>
                      </label>
                    </>
                  )}
                </fieldset>
              ))}
              {options.isError && (
                <p role="alert">
                  Não foi possível consultar os meios de pagamento.{' '}
                  <button className="ux-link" onClick={() => void options.refetch()}>
                    Consultar novamente
                  </button>
                </p>
              )}
              <button
                className="mk-primary"
                disabled={busy || options.isPending}
                onClick={() => void review()}
              >
                {busy ? 'Conferindo valores…' : 'Revisar pedido'}
              </button>
            </>
          )}
          {step === 3 && quote && (
            <>
              <h2>
                <PackageCheck /> Confira antes de confirmar
              </h2>
              <p>
                {shops.every(([id])=>quote.shops[id].service==='Retirada na loja')?'Retirada em todas as lojas. Combine o local e o horário com cada vendedor.':'Endereço para os itens com entrega · '+[
                  address?.endereco,
                  address?.numero,
                  address?.complemento,
                  address?.bairro,
                  address?.cidade,
                  address?.estado,
                  address?.cep,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              {shops.map(([id, name]) => {
                const s = quote.shops[id];
                return (
                  <fieldset key={id}>
                    <legend>{name}</legend>
                    {rows
                      .filter((i) => i.offer!.loja_id === id)
                      .map((i) => (
                        <p key={i.id}>
                          {i.quantity} × {i.offer!.nome} · {formatCurrency(i.offer!.preco * i.quantity)}
                        </p>
                      ))}
                    <p>
                      {s.service} · {s.freight === null ? 'Frete pendente' : formatCurrency(s.freight)}
                    </p>
                    <p>
                      {methods[s.method]}
                      {s.method !== 'NONE'
                        ? ' · ambiente de teste'
                        : s.preferred && s.preferred !== 'NONE'
                          ? ' · preferência por ' + methods[s.preferred]
                          : ''}
                    </p>
                  </fieldset>
                );
              })}
              <p>
                {isTest
                  ? 'O pagamento de teste será feito por loja em Minhas compras.'
                  : 'Ao confirmar, a loja recebe o pré-pedido. Nenhum valor será cobrado.'}
              </p>
              <button className="mk-primary" disabled={busy} onClick={() => void confirm()}>
                {busy ? 'Confirmando…' : isTest ? 'Confirmar pedido de teste' : 'Confirmar pré-pedido'}
              </button>
            </>
          )}
          {err && <p role="alert">{err}</p>}
          {step > 0 && (
            <button className="ux-link" disabled={busy} onClick={() => next(step - 1)}>
              Voltar para {steps[step - 1].toLowerCase()}
            </button>
          )}
        </section>
        <aside className="mk-panel mk-summary">
          <h2>Resumo da compra</h2>
          {shops.map(([id,name])=>{
            const group=rows.filter(r=>r.offer!.loja_id===id);
            const count=group.reduce((sum,r)=>sum+r.quantity,0);
            const value=group.reduce((sum,r)=>sum+Math.round(r.offer!.preco*100)*r.quantity,0);
            const c=currentChoice(id);
            return <div key={id} className="mk-shop-review">
              <strong>{name}</strong>
              <small>{count} {count===1?'unidade':'unidades'} · {formatCurrency(value/100)}</small>
              <small>{c?.service || (c?'Frete a combinar':'Entrega a escolher')}{c?.freight!=null && ' · '+formatCurrency(c.freight)}</small>
              {c?.freight!=null && <b>Total da loja · {formatCurrency((value+Math.round(c.freight*100))/100)}</b>}
            </div>;
          })}
          <p>
            Produtos <strong>{formatCurrency(subtotal)}</strong>
          </p>
          <p>
            Frete <strong>{feesKnown ? formatCurrency(fees) : 'A definir'}</strong>
          </p>
          <hr />
          <p>
            Total <strong>{feesKnown ? formatCurrency(subtotal + fees) : 'Aguardando frete'}</strong>
          </p>
        </aside>
      </div>
    </div>
  );
}
