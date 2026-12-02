import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, QrCode, Share2 } from 'lucide-react';
import CustomerLayout from '@/components/layout/CustomerLayout';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { products } from '@/data/products';
import { formatCurrency } from '@/lib/format';
import './customer-portal.css';

const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-$/, '');
const date = (s: string) => new Date(s).toLocaleDateString('pt-BR');
export default function CustomerAffiliates() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [name, setName] = useState('');
  const [product, setProduct] = useState('');
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const key = ['customer-affiliate', user?.id];
  const profile = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('affiliate_profiles')
        .select('id,affiliate_slug,is_active,commission_pending,commission_paid')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const affiliate = profile.data;
  const history = useQuery({
    queryKey: ['affiliate-activity', affiliate?.id],
    enabled: !!affiliate,
    queryFn: async () => {
      const [sales, withdrawals] = await Promise.all([
        supabase
          .from('affiliate_sales')
          .select('id,product_name,sale_amount,commission_value,status,created_at')
          .eq('affiliate_id', affiliate!.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('affiliate_withdrawals')
          .select('id,amount,status,created_at')
          .eq('affiliate_id', affiliate!.id)
          .order('created_at', { ascending: false }),
      ]);
      if (sales.error || withdrawals.error) throw sales.error ?? withdrawals.error;
      return { sales: sales.data ?? [], withdrawals: withdrawals.data ?? [] };
    },
  });
  const reserved =
    history.data?.withdrawals
      .filter((w) => ['solicitado', 'processando'].includes(w.status))
      .reduce((sum, w) => sum + Number(w.amount), 0) ?? 0;
  const available = Math.max(0, Number(affiliate?.commission_pending ?? 0) - reserved);
  const link = new URL(
    product ? '/store/product/' + encodeURIComponent(product) : '/store',
    window.location.origin,
  );
  if (affiliate) link.searchParams.set('ref', affiliate.affiliate_slug);
  async function activate(event: FormEvent) {
    event.preventDefault();
    if (!user || busy) return;
    const base = slugify(name);
    if (!base) {
      setMessage('Informe um nome com letras ou números.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      let result = await supabase
        .from('affiliate_profiles')
        .insert({ user_id: user.id, affiliate_slug: base });
      if (result.error?.code === '23505') {
        const existing = await profile.refetch();
        if (existing.data) return;
        result = await supabase
          .from('affiliate_profiles')
          .insert({ user_id: user.id, affiliate_slug: base + '-' + crypto.randomUUID().slice(0, 8) });
      }
      if (result.error) throw result.error;
      await cache.invalidateQueries({ queryKey: key });
    } catch {
      setMessage('Não foi possível ativar seu link. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  async function copy(share = false) {
    try {
      if (share && navigator.share) {
        await navigator.share({ title: 'Catálogo Instalei', url: link.href });
        return;
      }
      await navigator.clipboard.writeText(link.href);
      setMessage('Link copiado.');
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError'))
        setMessage('Selecione o endereço acima e copie o link.');
    }
  }
  async function withdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!affiliate?.is_active || !history.data || busy) return;
    const form = event.currentTarget,
      values = new FormData(form);
    const amount = Number(String(values.get('amount')).replace(',', '.')),
      pixKey = String(values.get('pix') ?? '').trim();
    if (!Number.isFinite(amount) || amount < 50 || amount > available || !pixKey) {
      setMessage('Confira a chave Pix e o valor disponível.');
      return;
    }
    setMessage('');
    setBusy(true);
    try {
      const { error } = await supabase
        .from('affiliate_withdrawals')
        .insert({ affiliate_id: affiliate.id, amount, payment_method: 'pix', payment_details: { pixKey } });
      if (error) throw error;
      form.reset();
      setMessage('Pedido de saque registrado.');
    } catch {
      setMessage('Não foi possível registrar o pedido. Confira o saldo e tente novamente.');
    } finally {
      await history.refetch();
      setBusy(false);
    }
  }
  return (
    <CustomerLayout title="Afiliados" subtitle="Compartilhe o catálogo e acompanhe suas indicações.">
      {profile.isPending ? (
        <p role="status">Consultando indicações…</p>
      ) : profile.isError ? (
        <div className="ux-empty" role="alert">
          Não foi possível carregar suas indicações.{' '}
          <button className="ux-link" onClick={() => void profile.refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : !affiliate ? (
        <section className="cp-invite">
          <div>
            <h2>Seu link de indicação</h2>
            <p>
              Envie uma peça ou o catálogo completo. A cotação por e-mail leva seu código de afiliado para a
              equipe comercial.
            </p>
            <form className="ux-form cp-activate" onSubmit={activate}>
              <label>
                Nome para o link
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={64}
                  placeholder="Seu nome ou o da sua empresa"
                  required
                />
              </label>
              {slugify(name) && <small>Código sugerido: {slugify(name)}</small>}
              <button className="ux-primary" disabled={busy}>
                {busy ? 'Ativando…' : 'Criar meu link'}
              </button>
            </form>
          </div>
          <img src="/fotografia/bancada.webp" alt="Bancada de trabalho de assistência técnica" />
        </section>
      ) : (
        <div className="cp-stack">
          <section className="cp-section">
            <h2>Seu link de indicação</h2>
            {affiliate.is_active ? (
              <>
                <div className="cp-links ux-form">
                  <label>
                    O que você quer indicar?
                    <select
                      value={product}
                      onChange={(e) => {
                        setProduct(e.target.value);
                        setMessage('');
                      }}
                    >
                      <option value="">Catálogo completo</option>
                      {products.map((p) => (
                        <option key={p.codigo} value={p.codigo}>
                          {p.nome} · {p.codigo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Endereço para compartilhar
                    <input readOnly value={link.href} onFocus={(e) => e.target.select()} />
                  </label>
                </div>
                <div className="cp-actions">
                  <button className="ux-primary" onClick={() => void copy()}>
                    <Copy size={16} />
                    Copiar link
                  </button>
                  {typeof navigator.share === 'function' && (
                    <button className="ux-link" onClick={() => void copy(true)}>
                      <Share2 size={16} />
                      Compartilhar
                    </button>
                  )}
                  <button className="ux-link" aria-expanded={qr} onClick={() => setQr(!qr)}>
                    <QrCode size={16} />
                    {qr ? 'Ocultar QR Code' : 'Mostrar QR Code'}
                  </button>
                  <a className="ux-link" href={link.href} target="_blank" rel="noreferrer">
                    Abrir link
                  </a>
                </div>
                {qr && (
                  <div className="cp-qr">
                    <QRCodeSVG
                      value={link.href}
                      size={148}
                      marginSize={4}
                      title="QR Code do seu link de indicação"
                    />
                  </div>
                )}
              </>
            ) : (
              <p>Seu link está pausado. O histórico continua disponível abaixo.</p>
            )}
          </section>
          <Tabs defaultValue="sales" onValueChange={() => setMessage('')}>
            <TabsList className="cp-tabs">
              <TabsTrigger value="sales">Vendas indicadas</TabsTrigger>
              <TabsTrigger value="withdrawals">Comissões e saques</TabsTrigger>
            </TabsList>
            {history.isPending ? (
              <p role="status">Carregando histórico…</p>
            ) : history.isError || !history.data ? (
              <div className="ux-empty" role="alert">
                Não foi possível atualizar o histórico.{' '}
                <button className="ux-link" onClick={() => void history.refetch()}>
                  Tentar novamente
                </button>
              </div>
            ) : (
              <>
                <TabsContent value="sales" className="cp-section">
                  <h2>Vendas indicadas</h2>
                  {history.data.sales.length ? (
                    <ul className="cp-ledger">
                      {history.data.sales.map((s) => (
                        <li key={s.id}>
                          <div>
                            <strong>{s.product_name}</strong>
                            <small>
                              {date(s.created_at)} · {s.status} · venda de {formatCurrency(s.sale_amount)}
                            </small>
                          </div>
                          <b>{formatCurrency(s.commission_value)} de comissão</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>
                      Ainda não há vendas registradas para o seu código. Uma cotação só aparece aqui depois
                      que a venda é registrada.
                    </p>
                  )}
                </TabsContent>
                <TabsContent value="withdrawals" className="cp-section">
                  <h2>Comissões e saques</h2>
                  <dl className="cp-totals">
                    <div>
                      <dt>Disponível para solicitar</dt>
                      <dd>{formatCurrency(available)}</dd>
                    </div>
                    <div>
                      <dt>Em solicitação</dt>
                      <dd>{formatCurrency(reserved)}</dd>
                    </div>
                    <div>
                      <dt>Já pago</dt>
                      <dd>{formatCurrency(affiliate.commission_paid ?? 0)}</dd>
                    </div>
                  </dl>
                  {affiliate.is_active && available >= 50 ? (
                    <form className="ux-form cp-fields" onSubmit={withdraw}>
                      <label>
                        Valor do saque (R$)
                        <input required name="amount" type="number" min="50" max={available} step=".01" />
                      </label>
                      <label>
                        Chave Pix
                        <input name="pix" required maxLength={160} />
                      </label>
                      <button className="ux-primary" disabled={busy}>
                        Solicitar saque
                      </button>
                    </form>
                  ) : (
                    <p>O valor mínimo para solicitar um saque é R$ 50,00.</p>
                  )}
                  {history.data.withdrawals.length > 0 && (
                    <ul className="cp-ledger">
                      {history.data.withdrawals.map((w) => (
                        <li key={w.id}>
                          <div>
                            <strong>Saque via Pix</strong>
                            <small>
                              {date(w.created_at)} · {w.status}
                            </small>
                          </div>
                          <b>{formatCurrency(w.amount)}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                </TabsContent>
              </>
            )}
          </Tabs>
        </div>
      )}
      {message && (
        <p role="status" className="ux-notice">
          {message}
        </p>
      )}
    </CustomerLayout>
  );
}
