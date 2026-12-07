import FormAutofill from '@/components/address/FormAutofill';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BriefcaseBusiness, Building2, Search } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import PhotoHeading from '@/components/layout/PhotoHeading';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { contracts } from '@/types/opportunities';
import { base, employer, mine, jobFields, day, JobFacts, LoadError } from './shared';

const pageSize = 12;
const literal = (s: string) => s.replace(/[\\%_]/g, '\\$&');
export default function Board() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const term = params.get('cargo')?.trim().slice(0, 120) ?? '',
    city = params.get('cidade')?.trim().slice(0, 100) ?? '';
  const rawType = params.get('vinculo') ?? '',
    type = Object.prototype.hasOwnProperty.call(contracts, rawType)
      ? (rawType as keyof typeof contracts)
      : '';
  const page = Math.max(0, Math.min(10000, parseInt(params.get('pagina') ?? '1', 10) || 1) - 1);
  const results = useQuery({
    queryKey: ['jobs', 'board', term, city, type, page, user?.id],
    queryFn: async () => {
      let q = supabase.from('vagas').select(jobFields, { count: 'exact' }).eq('aberta', true);
      if (term) q = q.ilike('titulo', '%' + literal(term) + '%');
      if (city) q = q.ilike('cidade', '%' + literal(city) + '%');
      if (type) q = q.eq('vinculo', type);
      const { data, error, count } = await q
        .order('publicada_em', { ascending: false })
        .order('id')
        .range(page * pageSize, (page + 1) * pageSize - 1);
      if (error) throw error;
      return { rows: data, total: count ?? data.length };
    },
  });
  const filtered = Boolean(term || city || type);
  function filter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = new URLSearchParams();
    new FormData(e.currentTarget).forEach((value, key) => {
      if (String(value).trim()) next.set(key, String(value).trim());
    });
    setParams(next);
  }
  function go(n: number) {
    const next = new URLSearchParams(params);
    next.set('pagina', String(n + 1));
    setParams(next);
  }
  return (
    <PublicLayout section="oportunidades" className="jobs jobs-public">
      <PhotoHeading
        photo="oficina"
        title="Vagas e oportunidades"
        description="Encontre trabalho em impressão, comunicação visual e assistência técnica."
      >
        <div className="jobs-hero-actions">
          <Link to={employer + '/nova'}>
            <Building2 />
            Publicar uma vaga
          </Link>
          <Link to={mine}>
            Minhas candidaturas <ArrowRight />
          </Link>
        </div>
      </PhotoHeading>
      <div className="in-frame jobs-board">
        <form key={[term, city, type].join('|')} className="jobs-filters" onSubmit={filter}>
          <label>
            Cargo ou função
            <input
              name="cargo"
              type="search"
              maxLength={120}
              defaultValue={term}
              placeholder="Ex.: operador de impressão"
            />
          </label>
          <label>
            Cidade ou CEP
            <input
              name="cidade"
              type="search"
              maxLength={100}
              defaultValue={city}
              placeholder="Ex.: Joinville"
            />
          </label>
          <FormAutofill cep="cidade" citySearch address={false}/>
          <label>
            Tipo de contratação
            <select name="vinculo" defaultValue={type}>
              <option value="">Todos os tipos</option>
              {Object.entries(contracts).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button className="ux-primary">
            <Search size={17} />
            Buscar vagas
          </button>
        </form>
        <div className="jobs-section-title">
          <h2>Vagas abertas</h2>
          {filtered && (
            <Link className="ux-link" to={base}>
              Limpar filtros
            </Link>
          )}
        </div>
        {results.isPending ? (
          <p role="status">Buscando vagas…</p>
        ) : results.isError ? (
          <LoadError retry={results.refetch} />
        ) : results.data.rows.length ? (
          <>
            <p className="jobs-count">
              {results.data.total} {results.data.total === 1 ? 'oportunidade' : 'oportunidades'}
            </p>
            <div className="jobs-grid">
              {results.data.rows.map((job) => (
                <article key={job.id} className="job-card">
                  <div className="jobs-byline">
                    <Building2 />
                    {job.empresa}
                  </div>
                  <h3>
                    <Link to={base + '/' + job.id}>{job.titulo}</Link>
                  </h3>
                  <JobFacts job={job} />
                  <p className="jobs-excerpt">{job.descricao}</p>
                  <footer>
                    <small>{day(job.publicada_em)}</small>
                    <Link className="ux-link" to={base + '/' + job.id}>
                      Ver vaga <ArrowRight size={15} />
                    </Link>
                  </footer>
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="jobs-empty">
            <BriefcaseBusiness />
            <h3>
              {filtered
                ? 'Nenhuma vaga com esses filtros'
                : page
                  ? 'Nenhuma vaga nesta página'
                  : 'Ainda não há vagas abertas'}
            </h3>
            {filtered ? (
              <Link className="ux-link" to={base}>
                Ver todas as vagas
              </Link>
            ) : (
              <Link className="ux-link" to={employer + '/nova'}>
                Publicar uma oportunidade
              </Link>
            )}
          </div>
        )}
        {results.data && (page > 0 || results.data.total > (page + 1) * pageSize) && (
          <nav className="jobs-links" aria-label="Paginação">
            {page > 0 && <button onClick={() => go(page - 1)}>Página anterior</button>}
            {results.data.total > (page + 1) * pageSize && (
              <button onClick={() => go(page + 1)}>Próxima página</button>
            )}
          </nav>
        )}
      </div>
    </PublicLayout>
  );
}
