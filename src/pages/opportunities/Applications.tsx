import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { applicationStages } from '@/types/opportunities';
import { base, mine, day, listSize, JobPortal, LoadError, Pager } from './shared';
import ApplicationPanel from './ApplicationPanel';

export default function Applications() {
  const [params] = useSearchParams();
  const selected = params.get('abrir') || '';
  return <List key={selected} selected={selected} />;
}
function List({ selected }: { selected: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(selected),
    [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ['jobs', 'my-applications', user?.id, selected, page],
    enabled: !!user,
    refetchInterval: 15000,
    queryFn: async () => {
      let req = supabase
        .from('vaga_candidaturas')
        .select('*,vagas(id,titulo,empresa,aberta)', { count: 'exact' })
        .eq('candidato_id', user!.id);
      if (selected) req = req.eq('id', selected);
      const { data, error, count } = await req
        .order('enviada_em', { ascending: false })
        .order('id')
        .range(page * listSize, (page + 1) * listSize - 1);
      if (error) throw error;
      return { rows: data, total: count ?? data.length };
    },
  });
  return (
    <JobPortal title="Minhas candidaturas">
      {selected && (
        <Link className="ux-link" to={mine}>
          Ver todas as candidaturas
        </Link>
      )}
      {q.isPending ? (
        <p role="status">Consultando candidaturas…</p>
      ) : q.isError ? (
        <LoadError retry={q.refetch} />
      ) : q.data.rows.length ? (
        <>
          {q.data.rows.map((a) => (
            <article className="job-card" key={a.id}>
              <span className="jobs-byline">{a.vagas?.empresa}</span>
              <h2>{a.vagas?.titulo ?? 'Oportunidade'}</h2>
              <p>
                <span className="jobs-stage" data-stage={a.situacao}>
                  {applicationStages[a.situacao]}
                </span>{' '}
                · {day(a.enviada_em)}
              </p>
              <div className="jobs-links">
                <button
                  className="ux-secondary"
                  aria-expanded={open === a.id}
                  onClick={() => setOpen(open === a.id ? '' : a.id)}
                >
                  {open === a.id ? 'Fechar detalhes' : 'Ver candidatura e conversa'}
                </button>
                <Link className="ux-link" to={base + '/' + a.vaga_id}>
                  Ver vaga
                </Link>
              </div>
              {open === a.id && <ApplicationPanel application={a} recruiter={false} />}
            </article>
          ))}
          <Pager page={page} total={q.data.total} onChange={setPage} />
        </>
      ) : (
        <div className="jobs-empty">
          <h2>{selected ? 'Candidatura indisponível' : 'Você ainda não se candidatou'}</h2>
          <Link className="ux-link" to={base}>
            Explorar vagas abertas
          </Link>
        </div>
      )}
    </JobPortal>
  );
}
