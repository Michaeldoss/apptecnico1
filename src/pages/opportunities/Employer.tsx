import FormAutofill from '@/components/address/FormAutofill';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import {
  applicationStages,
  contracts,
  workplaces,
  type Job,
  type JobDraft,
} from '@/types/opportunities';
import { brazilianStates } from '@/types/technician';
import {
  employer,
  day,
  jobFields,
  listSize,
  JobPortal,
  LoadError,
  Pager,
  useJob,
  JobFacts,
} from './shared';
import ApplicationPanel from './ApplicationPanel';

function useCompany() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['jobs', 'company', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('empresa_para_vaga');
      if (error) throw error;
      return data;
    },
  });
}
function CompanyInfo() {
  const { userType } = useAuth();
  return (
    <section className="jobs-empty">
      <h2>Identifique a empresa contratante</h2>
      {userType === 'customer' ? (
        <>
          <p>Preencha o campo Empresa no seu perfil de cliente para publicar vagas em nome dela.</p>
          <Link className="ux-link" to="/cliente/perfil">
            Completar perfil da empresa
          </Link>
        </>
      ) : userType === 'company' ? (
        <>
          <p>Informe o nome da sua loja para identificar o anúncio.</p>
          <Link className="ux-link" to="/loja/profile">
            Abrir perfil da loja
          </Link>
        </>
      ) : (
        <p>
          As vagas são publicadas pelo perfil da loja ou pelo cliente com a empresa preenchida no
          cadastro.
        </p>
      )}
    </section>
  );
}
export function EmployerHome() {
  const company = useCompany(),
    { user } = useAuth();
  const [page, setPage] = useState(0);
  const jobs = useQuery({
    queryKey: ['jobs', 'employer', user?.id, page],
    enabled: !!user,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from('vagas')
        .select(jobFields, { count: 'exact' })
        .eq('empresa_id', user!.id)
        .order('publicada_em', { ascending: false })
        .order('id')
        .range(page * listSize, (page + 1) * listSize - 1);
      if (error) throw error;
      return { rows: data, total: count ?? data.length };
    },
  });
  return (
    <JobPortal title="Vagas da minha empresa">
      {company.isPending ? (
        <p>Consultando empresa…</p>
      ) : company.isError ? (
        <LoadError retry={company.refetch} />
      ) : company.data ? (
        <div className="jobs-section-title">
          <h2>{company.data}</h2>
          <Link className="ux-primary" to={employer + '/nova'}>
            <Plus size={16} />
            Publicar uma vaga
          </Link>
        </div>
      ) : (
        <CompanyInfo />
      )}
      {jobs.isPending ? (
        <p>Carregando vagas…</p>
      ) : jobs.isError ? (
        <LoadError retry={jobs.refetch} />
      ) : jobs.data.rows.length ? (
        <>
          {jobs.data.rows.map((job) => (
            <article key={job.id} className="job-card">
              <span className="jobs-byline">
                {job.aberta ? 'Recebendo candidaturas' : 'Candidaturas encerradas'}
              </span>
              <h2>{job.titulo}</h2>
              <JobFacts job={job} />
              <Link className="ux-link" to={employer + '/' + job.id}>
                Gerenciar vaga e candidatos
              </Link>
            </article>
          ))}
          <Pager page={page} total={jobs.data.total} onChange={setPage} />
        </>
      ) : (
        company.data && (
          <div className="jobs-empty">
            <h3>Sua empresa ainda não publicou vagas.</h3>
          </div>
        )
      )}
    </JobPortal>
  );
}

export function EmployerEdit({ create = false }: { create?: boolean }) {
  const { id = '' } = useParams(),
    company = useCompany(),
    q = useJob(create ? '' : id, true);
  return (
    <JobPortal title={create ? 'Publicar uma vaga' : 'Editar vaga'}>
      <Link className="ux-link" to={create ? employer : employer + '/' + id}>
        ← Voltar
      </Link>
      {company.isPending || (!create && q.isPending) ? (
        <p>Consultando cadastro…</p>
      ) : company.isError ? (
        <LoadError retry={company.refetch} />
      ) : !create && q.isError ? (
        <LoadError retry={q.refetch} />
      ) : !create && !q.data ? (
        <p>Vaga indisponível neste perfil.</p>
      ) : create && !company.data ? (
        <CompanyInfo />
      ) : (
        <JobForm
          key={id || 'nova'}
          job={create ? undefined : (q.data ?? undefined)}
          company={company.data ?? q.data?.empresa ?? ''}
        />
      )}
    </JobPortal>
  );
}
function JobForm({ job, company }: { job?: Job; company: string }) {
  const { user } = useAuth(),
    cache = useQueryClient(),
    navigate = useNavigate();
  const [id] = useState(() => job?.id ?? crypto.randomUUID());
  const [mode, setMode] = useState<JobDraft['modalidade']>(job?.modalidade ?? 'presencial');
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !user) return;
    const form = new FormData(e.currentTarget),
      f = (key: string) => String(form.get(key) ?? '').trim();
    const payload: JobDraft = {
      titulo: f('titulo'),
      descricao: f('descricao'),
      vinculo: f('vinculo') as JobDraft['vinculo'],
      modalidade: mode,
      cidade: f('cidade'),
      uf: f('uf'),
      remuneracao: f('remuneracao'),
    };
    setBusy(true);
    setNotice('');
    try {
      const { error } = job
        ? await supabase
            .from('vagas')
            .update(payload)
            .eq('id', id)
            .eq('empresa_id', user.id)
            .select('id')
            .single()
        : await supabase
            .from('vagas')
            .insert({ ...payload, id })
            .select('id')
            .single();
      if (error) {
        if (job || error.code !== '23505') throw error;
        const { data } = await supabase
          .from('vagas')
          .select('id')
          .eq('empresa_id', user.id)
          .eq('id', id)
          .maybeSingle();
        if (!data) throw error;
      }
      await cache.invalidateQueries({ queryKey: ['jobs'] });
      navigate(employer + '/' + id, { replace: true });
    } catch {
      setNotice(
        'Não foi possível salvar a vaga. Confira o cargo, a descrição, a cidade e o perfil da empresa.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="job-card ux-form jobs-form" onSubmit={save}>
      <p>
        Empresa contratante <strong>{company}</strong>
      </p>
      <label>
        Cargo ou função
        <input
          name="titulo"
          defaultValue={job?.titulo}
          required
          minLength={3}
          maxLength={120}
          placeholder="Ex.: técnico de manutenção de impressoras"
        />
      </label>
      <div className="jobs-pair">
        <label>
          Tipo de contratação
          <select name="vinculo" required defaultValue={job?.vinculo ?? ''}>
            <option value="">Selecione</option>
            {Object.entries(contracts).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Local de trabalho
          <select value={mode} onChange={(e) => setMode(e.target.value as JobDraft['modalidade'])}>
            {Object.entries(workplaces).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="jobs-pair">
        <label>
          CEP do local de trabalho (opcional)<input name="cep" maxLength={9} inputMode="numeric" autoComplete="postal-code"/></label>
        <FormAutofill cep="cep" address={false} fields={{cidade:'cidade',estado:'uf'}}/>
        <label>
          Cidade{mode === 'remoto' ? ' (opcional)' : ''}
          <input
            name="cidade"
            defaultValue={job?.cidade}
            required={mode !== 'remoto'}
            minLength={2}
            maxLength={100}
          />
        </label>
        <label>
          Estado{mode === 'remoto' ? ' (opcional)' : ''}
          <select name="uf" defaultValue={job?.uf ?? ''} required={mode !== 'remoto'}>
            <option value="">Selecione</option>
            {brazilianStates.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Remuneração (opcional)
        <input
          name="remuneracao"
          defaultValue={job?.remuneracao}
          maxLength={100}
          placeholder="Ex.: R$ 3.200 por mês ou R$ 250 por diária"
        />
      </label>
      <label>
        Descrição e requisitos
        <textarea
          name="descricao"
          defaultValue={job?.descricao}
          required
          minLength={20}
          maxLength={6000}
          rows={6}
          placeholder="Descreva as atividades, experiência desejada, horário e benefícios."
        />
      </label>
      <div className="jobs-links">
        <button className="ux-primary" disabled={busy}>
          {busy ? 'Salvando…' : job ? 'Salvar alterações' : 'Publicar vaga'}
        </button>
        <Link className="ux-link" to={job ? employer + '/' + id : employer}>
          Voltar
        </Link>
      </div>
      {notice && <p role="alert">{notice}</p>}
    </form>
  );
}

export function EmployerDetail() {
  const { id = '' } = useParams();
  return <Manage key={id} id={id} />;
}
function Manage({ id }: { id: string }) {
  const { user } = useAuth(),
    cache = useQueryClient(),
    job = useJob(id, true);
  const [open, setOpen] = useState(''),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false),
    [notice, setNotice] = useState('');
  const candidates = useQuery({
    queryKey: ['jobs', 'candidates', user?.id, id, page],
    enabled: !!user && !!job.data,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from('vaga_candidaturas')
        .select('*', { count: 'exact' })
        .eq('vaga_id', id)
        .eq('empresa_id', user!.id)
        .order('enviada_em', { ascending: false })
        .order('id')
        .range(page * listSize, (page + 1) * listSize - 1);
      if (error) throw error;
      return { rows: data, total: count ?? data.length };
    },
  });
  async function toggle() {
    if (!job.data || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const { error } = await supabase
        .from('vagas')
        .update({ aberta: !job.data.aberta })
        .eq('id', id)
        .eq('empresa_id', user!.id)
        .eq('aberta', job.data.aberta)
        .select('id')
        .single();
      if (error) throw error;
      setConfirm(false);
    } catch {
      setNotice('Não foi possível alterar a publicação. Confira a situação da vaga.');
    } finally {
      await cache.invalidateQueries({ queryKey: ['jobs'] });
      setBusy(false);
    }
  }
  return (
    <JobPortal title="Gerenciar vaga">
      <Link className="ux-link" to={employer}>
        ← Minhas vagas
      </Link>
      {job.isPending ? (
        <p>Carregando vaga…</p>
      ) : job.isError ? (
        <LoadError retry={job.refetch} />
      ) : !job.data ? (
        <p>Vaga indisponível neste perfil.</p>
      ) : (
        <>
          <section className="job-card">
            <span className="jobs-byline">
              {job.data.aberta ? 'Recebendo candidaturas' : 'Candidaturas encerradas'}
            </span>
            <h2>{job.data.titulo}</h2>
            <JobFacts job={job.data} />
            <div className="jobs-links">
              <Link className="ux-link" to={employer + '/' + id + '/editar'}>
                Editar vaga
              </Link>
              {!confirm && (
                <button
                  className="ux-link"
                  disabled={busy}
                  onClick={() => (job.data.aberta ? setConfirm(true) : void toggle())}
                >
                  {job.data.aberta ? 'Encerrar candidaturas' : 'Reabrir vaga'}
                </button>
              )}
            </div>
            {confirm && (
              <div>
                <p>A vaga sairá do mural. Você ainda poderá conversar com quem já se candidatou.</p>
                <div className="jobs-links">
                  <button className="ux-secondary" disabled={busy} onClick={toggle}>
                    Confirmar encerramento
                  </button>
                  <button className="ux-link" disabled={busy} onClick={() => setConfirm(false)}>
                    Voltar
                  </button>
                </div>
              </div>
            )}
            {notice && <p role="status">{notice}</p>}
          </section>
          <h2>Candidaturas{candidates.data ? ' (' + candidates.data.total + ')' : ''}</h2>
          {candidates.isPending ? (
            <p>Consultando candidatos…</p>
          ) : candidates.isError ? (
            <LoadError retry={candidates.refetch} />
          ) : candidates.data.rows.length ? (
            <>
              {candidates.data.rows.map((a) => (
                <article className="job-card" key={a.id}>
                  <h3>{a.nome}</h3>
                  <p>
                    <span className="jobs-stage" data-stage={a.situacao}>
                      {applicationStages[a.situacao]}
                    </span>{' '}
                    · {day(a.enviada_em)}
                  </p>
                  <button
                    className="ux-secondary"
                    aria-expanded={open === a.id}
                    onClick={() => setOpen(open === a.id ? '' : a.id)}
                  >
                    {open === a.id ? 'Fechar candidatura' : 'Ver candidatura e conversar'}
                  </button>
                  {open === a.id && <ApplicationPanel key={a.id} application={a} recruiter />}
                </article>
              ))}
              <Pager page={page} total={candidates.data.total} onChange={setPage} />
            </>
          ) : (
            <div className="jobs-empty">
              <h3>Ainda não há candidaturas para esta vaga.</h3>
            </div>
          )}
        </>
      )}
    </JobPortal>
  );
}
