import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Boxes, ShoppingBag } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { whatsappDraft } from '@/lib/supportContact';
import { products } from '@/data/products';

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export default function Catalog({ mode = 'parts' }: { mode?: 'parts' | 'publish' | 'reference' }) {
  const { codigo } = useParams();
  const [params] = useSearchParams();
  const rawRef = params.get('ref') ?? '';
  const explicitReferral = /^[a-z0-9_-]{1,120}$/i.test(rawRef) ? rawRef : '';
  const [savedReferral, setSavedReferral] = useState(() => {
    try {
      const value = sessionStorage.getItem('instalei.catalog.ref') ?? '';
      return /^[a-z0-9_-]{1,120}$/i.test(value) ? value : '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    if (!explicitReferral) return;
    setSavedReferral(explicitReferral);
    try {
      sessionStorage.setItem('instalei.catalog.ref', explicitReferral);
    } catch {
      /* Link remains usable. */
    }
  }, [explicitReferral]);
  const referral = explicitReferral || savedReferral;
  const catalogUrl = (path: string) => (referral ? path + '?ref=' + encodeURIComponent(referral) : path);
  const inquiry = (subject: string, body: string) =>
    whatsappDraft(subject, referral ? body + '\n\nIndicação Instalei: ' + referral : body);
  const urlTerm = (params.get('q') || '').slice(0,100);
  const [term, setTerm] = useState(urlTerm);
  useEffect(() => setTerm(urlTerm), [urlTerm]);
  const match = (s: string) => fold(s).includes(fold(term.trim()));
  const references = products.filter((p) => match(p.nome + ' ' + p.codigo + ' ' + p.categoria));
  const ref = products.find((p) => p.codigo === codigo);
  const title =
    mode === 'publish'
      ? 'Anunciar equipamento'
      : mode === 'reference'
        ? (ref?.nome ?? 'Referência não encontrada')
        : 'Catálogo de referência';
  return (
    <PublicLayout section="catalogo">
      <PhotoHeading
        title={title}
        description={
          mode === 'parts'
            ? 'Localize peças pelo nome ou código e consulte os anúncios das lojas no Marketplace.'
            : undefined
        }
        photo={mode === 'publish' ? 'oficina' : 'componentes'}
        photoSrc={mode === 'publish' ? undefined : '/marca/pecas.webp'}
      >
        <Link
          className="in-text-link"
          to={mode === 'reference' ? catalogUrl('/catalogo-de-pecas') : '/marketplace'}
        >
          {mode === 'reference' ? 'Voltar ao catálogo de referência' : 'Ver Marketplace'}
        </Link>
      </PhotoHeading>
      <section className="ux-section in-frame ux-catalog">
        {mode === 'publish' ? (
          <div className="ux-help-grid">
            <article className="ux-catalog-card">
              <ShoppingBag />
              <h2>Publicar pela minha loja</h2>
              <p>
                Entre no portal da loja, informe o modelo, o preço e as condições da máquina. O anúncio ativo
                aparece na área de compra e venda.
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
                Envie os detalhes para a equipe avaliar. Na conversa pelo WhatsApp, anexe fotos e informe
                cidade, modelo, preço e um contato.
              </p>
              <a
                className="ux-link"
                href={inquiry(
                  'Solicitação de anúncio de máquina',
                  'Modelo: \nCidade: \nPreço: \nCondição: \nContato: ',
                )}
              >
                Preparar mensagem
              </a>
            </article>
          </div>
        ) : mode === 'reference' ? (
          ref ? (
            <article className="ux-catalog-card">
              <h2>Ficha de referência</h2>
              <p>
                {ref.categoria} · Código {ref.codigo} · Unidade {ref.unidade}
              </p>
              <p>Consulte anúncios para verificar o preço e o estoque das lojas.</p>
              <Link className="ux-link" to={'/marketplace?q=' + encodeURIComponent(ref.nome)}>
                Procurar no Marketplace
              </Link>
              <a
                className="ux-primary"
                href={inquiry(
                  'Cotação da peça ' + ref.codigo,
                  'Gostaria de consultar ' + ref.nome + ' (código ' + ref.codigo + ').',
                )}
              >
                Consultar peça pelo WhatsApp
              </a>
            </article>
          ) : (
            <p className="ux-empty">Código não encontrado no catálogo.</p>
          )
        ) : (
          <>
            <label className="ux-list-filter">
              Pesquisar peça
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Nome, código ou categoria"
              />
            </label>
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
            {references.length === 0 && <p className="ux-empty">Nenhuma peça encontrada para essa busca.</p>}
          </>
        )}
      </section>
    </PublicLayout>
  );
}
