import { useParams, Link } from 'react-router-dom';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { getProductsByCategory } from '@/data/products';

const categories: Record<string,string> = {
  'cabecas-de-impressao': 'Cabeças de Impressão',
  'componentes-de-impressao': 'Componentes de Impressão',
  'pecas-de-reposicao': 'Peças de Reposição',
};
export default function CategoryPage() {
  const { categorySlug } = useParams();
  const name = categories[categorySlug ?? ''];
  const references = name ? getProductsByCategory(name) : [];
  return <PublicLayout>
    <PhotoHeading title={name ?? 'Categoria não encontrada'} description={name ? 'Escolha uma peça para consultar a ficha e a disponibilidade.' : undefined} photo="componentes">
      <Link className="in-text-link" to="/catalogo-de-pecas">Voltar ao catálogo</Link>
    </PhotoHeading>
    <section className="ux-section in-frame ux-catalog">
      {references.length ? <div className="ux-reference-list">{references.map(p =>
        <Link key={p.codigo} to={'/store/product/' + p.codigo}><span>{p.nome}</span><small>Código {p.codigo}</small></Link>)}</div>
        : <p className="ux-empty">Nenhuma referência nesta categoria. <Link to="/catalogo-de-pecas">Ver catálogo de peças</Link></p>}
    </section>
  </PublicLayout>;
}
