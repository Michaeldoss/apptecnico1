import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import PublicLayout from '@/components/layout/PublicLayout';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { applicationStages } from '@/types/opportunities';
import { base, employer, mine, useJob, JobFacts, day, LoadError } from './shared';

import { uploadResume, validateResume } from './resume';

export default function JobDetail() {
  const { id = '' } = useParams();
  return <Detail key={id} id={id} />;
}
function Detail({ id }: { id: string }) {
  const { user, userType, isLoading } = useAuth(),
    location = useLocation(),
    cache = useQueryClient();
  const job = useJob(id);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const personal = useQuery({
    queryKey: ['jobs', 'applicant', user?.id, id],
    enabled: !!user && !!job.data,
    queryFn: async () => {
      const [application, owned] = await Promise.all([
        supabase
          .from('vaga_candidaturas')
          .select('id,situacao')
          .eq('candidato_id', user!.id)
          .eq('vaga_id', id)
          .maybeSingle(),
        supabase.from('vagas').select('id').eq('empresa_id', user!.id).eq('id', id).maybeSingle(),
      ]);
      if (application.error || owned.error) throw application.error || owned.error;
      return { application: application.data, own: !!owned.data };
    },
  });
  async function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !user) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNotice('');
    try {
      const file = f.get('curriculo');
      const pdf = file instanceof File && file.size > 0 ? file : null;
      if (pdf) {
        try { await validateResume(pdf); } catch { setNotice('Escolha um PDF de até 5 MB.'); return; }
      }
      const { data, error } = await supabase
        .from('vaga_candidaturas')
        .insert({
          vaga_id: id,
          nome: String(f.get('nome')).trim(),
          apresentacao: String(f.get('apresentacao')).trim(),
        }).select('id').single();
      if (error && error.code !== '23505') throw error;
      await cache.invalidateQueries({ queryKey: ['jobs'] });
      if (data && pdf) {
        try { await uploadResume(data.id, pdf); } catch {
          setNotice('Candidatura registrada. Abra sua candidatura para tentar anexar o currículo novamente.');
          return;
        }
      }
      setNotice(error ? 'Sua candidatura já está registrada.' : 'Candidatura enviada à empresa.');
    } catch {
      setNotice('Não foi possível enviar. Confira os campos e se a vaga continua aberta.');
      await job.refetch();
    } finally {
      setBusy(false);
    }
  }
  const v = job.data;
  return (
    <PublicLayout section="oportunidades" className="jobs">
      <div className="in-frame jobs-board jobs-detail">
        <Link className="ux-link" to={base}>
          ← Voltar às oportunidades
        </Link>
        {job.isPending ? (
          <p role="status">Carregando vaga…</p>
        ) : job.isError ? (
          <LoadError retry={job.refetch} />
        ) : !v ? (
          <div className="jobs-empty">
            <h1>Vaga indisponível</h1>
            <p>Consulte as oportunidades que estão recebendo candidaturas.</p>
          </div>
        ) : (
          <>
            <header className="jobs-post">
              <span className="jobs-byline">
                <Building2 />
                {v.empresa}
              </span>
              <h1>{v.titulo}</h1>
              <JobFacts job={v} />
              <small>
                {v.aberta ? 'Publicada em ' + day(v.publicada_em) : 'Candidaturas encerradas'}
              </small>
            </header>
            <section className="job-card">
              <h2>Sobre a oportunidade</h2>
              <p className="jobs-text">{v.descricao}</p>
            </section>
            <section className="job-card">
              <h2>Candidatura</h2>
              {isLoading || (user && personal.isPending) ? (
                <p>Consultando sua conta…</p>
              ) : user && personal.isError ? (
                <LoadError retry={personal.refetch} />
              ) : personal.data?.own ? (
                <Link className="ux-link" to={employer + '/' + id}>
                  Gerenciar esta vaga e ver candidatos
                </Link>
              ) : personal.data?.application ? (
                <>
                  <p>{applicationStages[personal.data.application.situacao]}</p>
                  <Link className="ux-link" to={mine + '?abrir=' + personal.data.application.id}>
                    Acompanhar minha candidatura
                  </Link>
                </>
              ) : !v.aberta ? (
                <p>Esta vaga encerrou as candidaturas.</p>
              ) : !user ? (
                <div className="jobs-links">
                  <Link className="ux-primary" to="/login" state={{ from: location }}>
                    Entrar para me candidatar
                  </Link>
                  <Link className="ux-link" to="/register" state={{ from: location }}>
                    Criar minha conta
                  </Link>
                </div>
              ) : userType === 'admin' ? (
                <p>Use um perfil profissional para se candidatar.</p>
              ) : (
                <form className="ux-form jobs-form" onSubmit={apply}>
                  <label>
                    Seu nome
                    <input
                      name="nome"
                      autoComplete="name"
                      defaultValue={user.user_metadata?.nome ?? user.user_metadata?.full_name ?? ''}
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </label>
                  <label>
                    Sua experiência
                    <textarea
                      name="apresentacao"
                      rows={4}
                      minLength={10}
                      maxLength={3000}
                      required
                      placeholder="Conte com quais equipamentos já trabalhou e sua disponibilidade."
                    />
                  </label>
                  <label>Currículo em PDF (opcional, até 5 MB)<input type="file" accept=".pdf,application/pdf" name="curriculo" /></label>
                  <p>
                    Seu nome e sua apresentação serão enviados à empresa. Vocês poderão conversar pelo
                    Instalei.
                  </p>
                  <button className="ux-primary" disabled={busy}>
                    {busy ? 'Enviando…' : 'Enviar candidatura'}
                  </button>
                </form>
              )}
              {notice && <p role="status">{notice}</p>}
            </section>
          </>
        )}
      </div>
    </PublicLayout>
  );
}
