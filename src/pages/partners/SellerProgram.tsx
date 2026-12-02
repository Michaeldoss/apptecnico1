import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/lib/format';
import type { SellerProduct, SellerQuote } from '@/types/storePartners';
import { SellerBalance, ReceiptForm } from './SellerPayments';
import { LoadError, percent, unwrap } from './partnerUi';

function ProductTerms({ p, refresh }: { p: SellerProduct; refresh: () => Promise<unknown> }) {
  const [raw, setRaw] = useState(p.rate?.toString().replace('.', ',') ?? '');
  const [privateOffer, setPrivateOffer] = useState(p.private ?? false),
    [emails, setEmails] = useState((p.invites ?? []).join(', '));
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const save = useMutation({
    mutationFn: async (enabled: boolean) =>
      unwrap(
        await supabase.rpc('partner_terms', {
          p_private: privateOffer,
          p_emails: emails
            .split(/[,;\s]+/)
            .map((email) => email.trim())
            .filter(Boolean),
          p_product: p.product_id,
          p_rate: enabled ? Number(raw.replace(',', '.')) : 0,
          p_enabled: enabled,
        }),
      ),
    onSuccess: async (_, enabled) => {
      await refresh();
      setNotice(
        enabled ? 'Oferta publicada com ' + percent(Number(raw.replace(',', '.'))) + '.' : 'Oferta pausada.',
      );
    },
  });
  function change(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (
      !/^\d{1,3}([.,]\d{1,2})?$/.test(raw.trim()) ||
      Number(raw.replace(',', '.')) <= 0 ||
      Number(raw.replace(',', '.')) > 100
    ) {
      setError('Informe de 0,01% a 100%.');
      return;
    }
    save.mutate(true);
  }
  return (
    <article className="cp-section">
      <h3>{p.product}</h3>
      <details>
        <summary>Código do produto para integração</summary>
        <code>{p.product_id}</code>
      </details>
      <p>
        {formatCurrency(p.price)} ·{' '}
        {p.listed && p.active ? 'Oferta ativa' : p.active ? 'Fora do programa' : 'Produto inativo'}
      </p>
      {p.active && (
        <form className="partner-terms" onSubmit={change}>
          <label>
            Comissão (%)
            <input
              inputMode="decimal"
              placeholder="Ex.: 8,5"
              required
              value={raw}
              onChange={(e) => {
                setRaw(e.target.value);
                setNotice('');
              }}
            />
          </label>
          <label>
            Quem pode se afiliar?
            <select
              value={privateOffer ? 'convite' : 'aberta'}
              onChange={(e) => setPrivateOffer(e.target.value === 'convite')}
            >
              <option value="aberta">Oferta aberta</option>
              <option value="convite">Somente convidados</option>
            </select>
          </label>
          {privateOffer && (
            <label>
              E-mails dos convidados
              <textarea
                required
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
                placeholder="Separe os e-mails por vírgula"
              />
            </label>
          )}
          <button className="ux-primary" disabled={save.isPending}>
            {p.listed ? 'Salvar percentual' : 'Publicar oferta'}
          </button>
        </form>
      )}
      {p.listed && (
        <button
          className="ux-link"
          disabled={save.isPending}
          onClick={() => {
            setError('');
            setNotice('');
            save.mutate(false);
          }}
        >
          Pausar oferta
        </button>
      )}
      {(error || save.isError) && (
        <p role="alert">{error || 'Não foi possível salvar. Confira o produto e tente novamente.'}</p>
      )}
      {notice && <p role="status">{notice}</p>}
    </article>
  );
}
function Quote({ q, refresh }: { q: SellerQuote; refresh: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const sale = useMutation({
    mutationFn: async (v: { amount: number; order: string }) =>
      unwrap(await supabase.rpc('partner_sale', { p_quote: q.id, p_order: v.order, p_amount: v.amount })),
    onSuccess: async () => {
      await refresh();
      setEditing(false);
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    sale.mutate({ amount: Number(v.get('amount')), order: String(v.get('order')).trim() });
  }
  return (
    <article className="cp-section">
      <h3>{q.product}</h3>
      <p>Indicação de {q.affiliate}</p>
      <details>
        <summary>Identificador da cotação</summary>
        <code>{q.id}</code>
      </details>
      <p>
        {q.buyer} ·{' '}
        <a className="ux-link" href={'mailto:' + encodeURIComponent(q.email)}>
          {q.email}
        </a>
      </p>
      <p>
        {new Date(q.date).toLocaleDateString('pt-BR')} · Comissão da cotação: {percent(q.rate)}
      </p>
      <p>
        <strong>{q.stage}</strong>
      </p>
      {q.protected_until && (
        <small>
          Primeira indicação protegida até {new Date(q.protected_until).toLocaleDateString('pt-BR')}.
        </small>
      )}
      {q.order && <ReceiptForm quote={q} refresh={refresh} />}
      {q.order ? (
        <p>
          Pedido {q.order} · Comissão registrada de {formatCurrency(q.commission ?? 0)}
        </p>
      ) : editing ? (
        <form className="ux-form" onSubmit={submit}>
          <label>
            Número do pedido
            <input name="order" required maxLength={80} />
          </label>
          <label>
            Valor vendido deste produto (R$)
            <input name="amount" type="number" min=".01" step=".01" max="99999999" required />
          </label>
          <button className="ux-primary" disabled={sale.isPending}>
            Confirmar venda
          </button>
          <button type="button" className="ux-link" onClick={() => setEditing(false)}>
            Cancelar
          </button>
          {sale.isError && (
            <p role="alert">
              Confira o pedido e o valor. Uma mesma venda só pode ser registrada uma vez por produto.
            </p>
          )}
        </form>
      ) : (
        <button className="ux-link" onClick={() => setEditing(true)}>
          Registrar venda
        </button>
      )}
    </article>
  );
}
export default function SellerProgram() {
  const { user } = useAuth(),
    cache = useQueryClient();
  const [term, setTerm] = useState('');
  const q = useQuery({
    queryKey: ['partner-seller', user?.id],
    queryFn: async () => unwrap(await supabase.rpc('partner_seller')),
  });
  async function refresh() {
    await Promise.all(
      ['partner-seller', 'partner-directory', 'partner-offers', 'partner-links', 'partner-referral'].map(
        (key) => cache.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }
  const mode = useMutation({
    mutationFn: async (v: boolean) => unwrap(await supabase.rpc('partner_shop_mode', { p_enabled: v })),
    onSuccess: refresh,
  });
  if (q.isPending) return <p role="status">Consultando programa da loja…</p>;
  if (q.isError || !q.data || !Array.isArray(q.data.products) || !Array.isArray(q.data.quotes)) {
    return <LoadError retry={q.refetch} />;
  }
  const { enabled, products, quotes } = q.data;
  return (
    <div className="cp-stack">
      <section className="cp-section">
        <h2>Vender por afiliados</h2>
        <p>
          {enabled
            ? 'O programa da sua loja está ativo. Escolha os produtos e publique a comissão de cada um.'
            : 'Ative o programa para oferecer comissão a clientes, técnicos e outras lojas que indicarem seus produtos.'}
        </p>
        <div className="ux-inline">
          <button
            className={enabled ? 'ux-link' : 'ux-primary'}
            disabled={mode.isPending}
            onClick={() => mode.mutate(!enabled)}
          >
            {enabled ? 'Pausar programa da loja' : 'Ativar programa da loja'}
          </button>
          {enabled && (
            <Link className="ux-link" to={'/lojas-parceiras/' + user?.id}>
              Abrir minha vitrine
            </Link>
          )}
        </div>
        {mode.isError && <p role="alert">Não foi possível alterar o programa. Tente novamente.</p>}
      </section>
      {(enabled || q.data.reserve !== 0 || quotes.length > 0 || q.data.topups?.length > 0) && (
        <SellerBalance program={q.data} refresh={refresh} />
      )}
      {enabled && (
        <section className="cp-stack">
          <h2>Produtos e comissões</h2>
          <p>O percentual é aplicado ao valor vendido do produto. Mudanças valem para novas cotações.</p>
          {products.length ? (
            <>
              <label className="ux-list-filter">
                Buscar produto
                <input value={term} onChange={(e) => setTerm(e.target.value)} />
              </label>
              <div className="ux-help-grid">
                {products
                  .filter((p) => p.product.toLowerCase().includes(term.toLowerCase()))
                  .map((p) => (
                    <ProductTerms key={p.product_id} p={p} refresh={refresh} />
                  ))}
              </div>
              {products.every((p) => !p.product.toLowerCase().includes(term.toLowerCase())) && (
                <p>Nenhum produto encontrado.</p>
              )}
            </>
          ) : (
            <div className="cp-section">
              <p>Cadastre o primeiro produto para definir a comissão.</p>
              <Link className="ux-primary" to="/loja/products/create">
                Cadastrar produto
              </Link>
            </div>
          )}
        </section>
      )}
      <section className="cp-stack">
        <h2>Cotações dos afiliados</h2>
        {quotes.length ? (
          quotes.map((q) => <Quote key={q.id} q={q} refresh={refresh} />)
        ) : (
          <p className="ux-empty">As solicitações enviadas pelos links dos afiliados chegam aqui.</p>
        )}
      </section>
    </div>
  );
}
