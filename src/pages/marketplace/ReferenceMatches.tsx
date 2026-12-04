import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen } from 'lucide-react';
import { products } from '@/data/products';
import { normalizeSearch } from '@/lib/marketplace';

export default function ReferenceMatches({ term }: { term: string }) {
  const words = normalizeSearch(term).split(/\s+/).filter(Boolean);
  const matches = products
    .filter(
      (p) =>
        p.categoria !== 'Serviços' &&
        words.every((w) => normalizeSearch(p.nome + ' ' + p.codigo + ' ' + p.categoria).includes(w)),
    )
    .slice(0, 4);
  if (!matches.length) return null;
  return (
    <section className="md-references">
      <div className="mk-section-head">
        <h2>
          <BookOpen size={20} /> {term ? 'Referências relacionadas' : 'Consulte peças por código'}
        </h2>
        <Link to={'/catalogo-de-pecas' + (term ? '?' + new URLSearchParams({ q: term }) : '')}>
          Abrir catálogo <ArrowRight size={14} />
        </Link>
      </div>
      <p>Fichas técnicas do catálogo. Preço e disponibilidade aparecem nos anúncios das lojas.</p>
      <div>
        {matches.map((p) => (
          <Link key={p.codigo} to={'/store/product/' + encodeURIComponent(p.codigo)}>
            <small>Código {p.codigo}</small>
            <strong>{p.nome.toLocaleLowerCase('pt-BR')}</strong>
            <span>
              Ver ficha <ArrowRight size={13} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
