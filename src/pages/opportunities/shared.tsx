import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BriefcaseBusiness, Building2, FileText, MapPin } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { areaForRole } from '@/components/layout/navigation';
import Workspace from '@/components/layout/Workspace';
import { contracts, workplaces, type Job } from '@/types/opportunities';
import './opportunities.css';

export const base = '/oportunidades';
export const employer = base + '/empresa';
export const mine = base + '/candidaturas';
export const jobFields =
  'id,empresa,titulo,vinculo,modalidade,cidade,uf,descricao,remuneracao,aberta,publicada_em' as const;
export const day = (s: string) => new Date(s).toLocaleDateString('pt-BR');
export function useJob(id: string, own = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['jobs', 'detail', id, own, user?.id],
    enabled: !!id,
    queryFn: async () => {
      if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) return null;
      let query = supabase.from('vagas').select(jobFields).eq('id', id);
      if (own) query = query.eq('empresa_id', user!.id);
      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
export function JobFacts({ job }: { job: Job }) {
  const location = [job.cidade, job.uf].filter(Boolean).join(' / ');
  return (
    <div className="jobs-facts">
      <span>
        <BriefcaseBusiness />
        {contracts[job.vinculo]}
      </span>
      <span>
        <MapPin />
        {workplaces[job.modalidade]}
        {location && ' · ' + location}
      </span>
      {job.remuneracao && <span className="jobs-pay">{job.remuneracao}</span>}
    </div>
  );
}
export function JobPortal({ title, children }: { title: string; children: ReactNode }) {
  const { userType } = useAuth();
  return (
    <Workspace area={areaForRole(userType) ?? 'cliente'} title={title}>
      <div className="jobs">
        <nav className="jobs-links" aria-label="Oportunidades profissionais">
          <NavLink to={base} end>
            <BriefcaseBusiness />
            Ver vagas
          </NavLink>
          <NavLink to={mine} end>
            <FileText />
            Minhas candidaturas
          </NavLink>
          <NavLink to={employer}>
            <Building2 />
            Área da empresa
          </NavLink>
        </nav>
        {children}
      </div>
    </Workspace>
  );
}
export function LoadError({ retry }: { retry: () => unknown }) {
  return (
    <div className="jobs-empty" role="alert">
      Não foi possível carregar os dados.{' '}
      <button className="ux-link" onClick={retry}>
        Tentar novamente
      </button>
    </div>
  );
}
export const listSize = 20;
export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (value: number) => void;
}) {
  if (page === 0 && total <= listSize) return null;
  return (
    <nav className="jobs-links" aria-label="Paginação">
      <button disabled={!page} onClick={() => onChange(page - 1)}>
        Anterior
      </button>
      <span>Página {page + 1}</span>
      <button disabled={(page + 1) * listSize >= total} onClick={() => onChange(page + 1)}>
        Próxima
      </button>
    </nav>
  );
}
