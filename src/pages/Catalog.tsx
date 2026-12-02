import FreightEstimate from '@/components/commerce/FreightEstimate';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, Package, ShoppingBag } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/hooks/useCart';
import { formatCurrency } from '@/lib/format';
import { products } from '@/data/products';

const inquiryLink = (subject: string, body: string) =>
  'mailto:comercial@dossgroup.com.br?subject=' +
  encodeURIComponent(subject) +
  '&body=' +
  encodeURIComponent(body);
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export default function Catalog({
  mode = 'parts',
}: {
  mode?: 'parts' | 'machines' | 'item' | 'cart' | 'publish' | 'reference';
}) {
  const { id, codigo } = useParams();
  const {user}=useAuth();
  const [params] = useSearchParams();
  const rawRef = params.get('ref') ?? '';
  const explicitReferral = /^[a-z0-9_-]{1,120}$/i.test(rawRef) ? rawRef : '';
  const [savedReferral, setSavedReferral] = useState(() => {
    try {
      const value = sessionStorage.getItem('instalei.catalog.ref') ?? '';
      return /^[a-z0-9_-]{1,120}$/i.test(value) ? value : '';
    } catch { return ''; }
  });
  useEffect(() => {
    if (!explicitReferral) return;
    setSavedReferral(explicitReferral);
    try { sessionStorage.setItem('instalei.catalog.ref', explicitReferral); } catch { /* Link remains usable. */ }
  }, [explicitReferral]);
  const referral = explicitReferral || savedReferral;
  const catalogUrl = (path: string) => referral ? path + '?ref=' + encodeURIComponent(referral) : path;
  const inquiry = (subject: string, body: string) =>
    inquiryLink(subject, referral ? body + '\n\nIndicação Instalei: ' + referral : body);
  const [term, setTerm] = useState('');
  const { cart, addToCart, updateQuantity, removeFromCart } = useCart();
  const machines = mode === 'machines';
  const partners = useQuery({
    queryKey: ['partner-directory', user?.id], enabled: ['parts','machines','item'].includes(mode),
    queryFn: async () => { const {data,error}=await supabase.rpc('partner_directory'); if(error)throw error; return data??[]; }
  });
  const list = useQuery({
    queryKey: ['public-products', mode, id],
    enabled: ['parts', 'machines', 'item'].includes(mode),
    queryFn: async () => {
      let query = supabase
        .from('produtos')
        .select('id,loja_id,nome,preco,descricao,categoria,estoque,marca,modelo,imagens_url')
        .eq('ativo', true);
      if (mode === 'item' && id) query = query.eq('id', id);
      if (machines) query = query.eq('categoria', 'equipamento-usado');
      const { data, error } = await query.order('nome');
      if (error) throw error;
      return data ?? [];
    },
  });
  const match = (s: string) => fold(s).includes(fold(term.trim()));
  const results = (list.data ?? []).filter((p) =>
    match([p.nome, p.marca, p.modelo, p.categoria].join(' ')),
  );
  const references = products.filter((p) => match(p.nome + ' ' + p.codigo + ' ' + p.categoria));
  const ref = products.find((p) => p.codigo === codigo);
  const title =
    mode === 'cart'
      ? 'Minha lista de cotação'
      : mode === 'publish'
        ? 'Anunciar equipamento'
        : mode === 'reference'
          ? (ref?.nome ?? 'Referência não encontrada')
          : mode === 'item'
            ? (results[0]?.nome ?? 'Detalhes do anúncio')
            : machines
              ? 'Compra e venda de máquinas'
              : 'Catálogo de peças';
  const full = (p: (typeof results)[number]) => {
    const picture = Array.isArray(p.imagens_url)
      ? p.imagens_url.find(
          (v): v is string =>
            typeof v === 'string' && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(v),
        )
      : undefined;
    return (
      <article key={p.id} className="ux-catalog-card">
        {picture ? <img src={picture} alt={p.nome} loading="lazy" /> : <Package size={28} />}
        <h2>{p.nome}</h2>
        {partners.data?.some(shop=>shop.shop_id===p.loja_id) && <Link className="ux-link" to={'/lojas-parceiras/'+p.loja_id}>Ver loja e comissões</Link>}
        <p>{[p.marca, p.modelo].filter(Boolean).join(' · ')}</p>
        <strong>{formatCurrency(p.preco)}</strong>
        {mode === 'item' ? (
          <>
            <p>{p.descricao}</p>
            <FreightEstimate items={[{id:p.id,quantity:1}]}/>
            <div className="ux-inline">
              {(p.estoque ?? 0) > 0 && (
                <button
                  className="ux-primary"
                  onClick={() =>
                    addToCart({
                      id: p.id,
                      nome: p.nome,
                      preco: p.preco,
                      quantidadeEstoque: p.estoque!,
                      imagemPrincipal: picture ?? '',
                      vendorName: 'Loja anunciante',
                      tipoEquipamento: [],
                    })
                  }
                >
                  Adicionar à cotação
                </button>
              )}
              <a
                className="ux-link"
                href={inquiry(
                  'Consulta sobre ' + p.nome,
                  'Olá, gostaria de consultar o anúncio ' + p.nome + ' (' + p.id + ').',
                )}
              >
                Consultar por e-mail
              </a>
            </div>
          </>
        ) : (
          <Link className="ux-link" to={catalogUrl('/marketplace/produto/' + p.id)}>
            Ver anúncio
          </Link>
        )}
      </article>
    );
  };
  return (
    <PublicLayout>
      <PhotoHeading
        title={title}
        description={
          machines
            ? 'Consulte máquinas anunciadas por lojas da rede.'
            : mode === 'parts'
              ? 'Localize uma peça pelo nome ou pelo código de referência.'
              : undefined
        }
        photo={machines || mode === 'publish' ? 'oficina' : 'componentes'}
        photoSrc={machines || mode === 'publish' ? undefined : '/marca/pecas.webp'}
      >
        <Link
          className="in-text-link"
          to={catalogUrl(
            mode === 'cart' || mode === 'reference' || mode === 'item'
              ? '/store'
              : machines
                ? '/sell-equipment/create'
                : '/carrinho'
          )}
        >
          {mode === 'cart' || mode === 'reference' || mode === 'item'
            ? 'Voltar ao catálogo'
            : machines
              ? 'Anunciar minha máquina'
              : 'Minha lista de cotação (' + cart.itemCount + ')'}
        </Link>
      </PhotoHeading>
      <section className="ux-section in-frame ux-catalog">
        {mode === 'publish' ? (
          <div className="ux-help-grid">
            <article className="ux-catalog-card">
              <ShoppingBag />
              <h2>Publicar pela minha loja</h2>
              <p>
                Entre no portal da loja, informe o modelo, o preço e as condições da máquina. O anúncio
                ativo aparece na área de compra e venda.
              </p>
              <Link className="ux-primary" to="/loja/products/create?categoria=equipamento-usado">
                Cadastrar máquina
              </Link>
              <Link className="ux-link" to="/loja/register">
                Criar conta de loja
              </Link>
            </article>
            <article className="ux-catalog-card">
              <Boxes />
              <h2>Vender como particular</h2>
              <p>
                Envie os detalhes para a equipe avaliar. No seu aplicativo de e-mail, anexe fotos e informe
                cidade, modelo, preço e um contato.
              </p>
              <a
                className="ux-link"
                href={inquiry(
                  'Solicitação de anúncio de máquina',
                  'Modelo: \nCidade: \nPreço: \nCondição: \nContato: ',
                )}
              >
                Preparar e-mail
              </a>
            </article>
          </div>
        ) : mode === 'cart' ? (
          <>
            <h2>Peças selecionadas</h2>
            <div className="ux-records">
              {cart.items.length === 0 ? (
                <p className="ux-empty">Sua lista está vazia. Adicione peças nos anúncios do catálogo.</p>
              ) : (
                cart.items.map(({ product, quantity, subtotal }) => (
                  <article key={product.id}>
                    <div>
                      <h3>{product.nome}</h3>
                      <p>{formatCurrency(product.preco)} por unidade</p>
                    </div>
                    <label>
                      Quantidade{' '}
                      <input
                        type="number"
                        min="1"
                        max={product.quantidadeEstoque}
                        value={quantity}
                        onChange={(e) => {
                          const n = e.target.valueAsNumber;
                          if (Number.isInteger(n) && n > 0) updateQuantity(product.id, n);
                        }}
                      />
                    </label>
                    <strong>{formatCurrency(subtotal)}</strong>
                    <button className="ux-link" onClick={() => removeFromCart(product.id)}>
                      Remover
                    </button>
                  </article>
                ))
              )}
            </div>
            {cart.items.length > 0 && <FreightEstimate items={cart.items.map(i=>({id:i.product.id,quantity:i.quantity}))}/>}
            {cart.items.length > 0 && (
              <div className="ux-inline">
                <strong>Total de referência {formatCurrency(cart.total)}</strong>
                <a
                  className="ux-primary"
                  href={inquiry(
                    'Cotação de peças',
                    cart.items
                      .map((i) => i.quantity + ' × ' + i.product.nome + ' — ' + formatCurrency(i.subtotal))
                      .join('\n'),
                  )}
                >
                  Consultar por e-mail
                </a>
              </div>
            )}
          </>
        ) : mode === 'reference' ? (
          ref ? (
            <article className="ux-catalog-card">
              <h2>Ficha de referência</h2>
              <p>
                {ref.categoria} · Código {ref.codigo} · Unidade {ref.unidade}
              </p>
              <p>Consulte a disponibilidade e o preço atual com a equipe.</p>
              <a
                className="ux-primary"
                href={inquiry(
                  'Cotação da peça ' + ref.codigo,
                  'Gostaria de consultar ' + ref.nome + ' (código ' + ref.codigo + ').',
                )}
              >
                Consultar peça por e-mail
              </a>
            </article>
          ) : (
            <p className="ux-empty">Código não encontrado no catálogo.</p>
          )
        ) : (
          <>
            {mode !== 'item' && (
              <label className="ux-list-filter">
                Pesquisar {machines ? 'máquina' : 'peça'}
                <input
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder={machines ? 'Nome, marca ou modelo' : 'Nome, código ou categoria'}
                />
              </label>
            )}
            <h2>{mode === 'item' ? 'Informações do anúncio' : 'Anúncios de lojas'}</h2>
            {list.isLoading ? (
              <p role="status">Consultando catálogo…</p>
            ) : list.isError ? (
              <p role="alert" className="ux-empty">
                Não foi possível consultar os anúncios.{' '}
                <button className="ux-link" onClick={() => void list.refetch()}>
                  Tentar novamente
                </button>
              </p>
            ) : results.length ? (
              <div className="ux-help-grid">{results.map(full)}</div>
            ) : (
              <p className="ux-empty">
                {term
                  ? 'Nenhum anúncio corresponde à pesquisa.'
                  : mode === 'item'
                    ? 'Este anúncio não está disponível.'
                    : 'Ainda não há anúncios publicados nesta seleção.'}
              </p>
            )}
            {mode === 'parts' && (
              <>
                <h2>Catálogo de referência</h2>
                <div className="ux-reference-list">
                  {references.map((p) => (
                    <Link key={p.codigo} to={catalogUrl('/store/product/' + p.codigo)}>
                      <span>{p.nome}</span>
                      <small>
                        {p.categoria} · {p.codigo}
                      </small>
                    </Link>
                  ))}
                </div>
                {references.length === 0 && (
                  <p className="ux-empty">Nenhuma peça encontrada para essa busca.</p>
                )}
              </>
            )}
          </>
        )}
      </section>
    </PublicLayout>
  );
}
