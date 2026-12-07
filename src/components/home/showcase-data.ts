import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { categoryGroups, normalizeSearch, typesForCategory } from '@/lib/marketplace';

export type Kind = 'tecnico' | 'loja' | 'peca' | 'equipamento';
export type Highlight = { kind: Kind; name: string; detail: string; to: string; photo?: string | null };

const explore: Record<Kind, Highlight> = {
  tecnico: { kind: 'tecnico', name: 'Encontre um técnico', detail: 'Explorar profissionais', to: '/encontrar-tecnico?aba=destaques', photo: '/fotografia/tecnico-720.webp' },
  loja: { kind: 'loja', name: 'Lojas parceiras', detail: 'Conhecer as lojas', to: '/lojas-parceiras', photo: '/marca/expedicao.webp' },
  peca: { kind: 'peca', name: 'Catálogo de peças', detail: 'Consultar por nome ou código', to: '/catalogo-de-pecas', photo: '/marca/pecas.webp' },
  equipamento: { kind: 'equipamento', name: 'Máquinas usadas', detail: 'Explorar categoria', to: '/marketplace?categoria=equipamento-usado', photo: '/fotografia/impressora.webp' },
};

const limit = 4;
const options = { staleTime: 300_000, refetchOnWindowFocus: false, retry: 1 };
const place = (city: string | null, state: string | null) => [city, state].filter(Boolean).join(' / ');

async function profiles(): Promise<Highlight[]> {
  const { data, error } = await supabase.rpc('home_showcase_profiles');
  if (error) throw error;
  return data.map(row => {
    const score = row.reviews && row.score != null
      ? '★ ' + row.score.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : '';
    return {
      kind: row.role, name: row.name, photo: row.photo, to: '/perfil/' + row.role + '/' + row.id,
      detail: [score, place(row.city, row.state)].filter(Boolean).join(' · ') || (row.role === 'loja' ? 'Conhecer a loja' : 'Ver perfil técnico'),
    };
  });
}

async function offers(kind: 'peca' | 'equipamento'): Promise<Highlight[]> {
  let query = supabase.from('marketplace_offers').select('id,nome,preco,capa,loja').gt('estoque', 0);
  if (kind === 'peca') {
    const parts = categoryGroups.find(group => group.label === 'Peças e componentes')!.categories.map(category => category.value);
    query = query.or('categoria.in.(' + [...parts, 'pecas-uv', 'pecas-dtf'].join(',') + '),and(categoria.eq.cnc,tipo_busca.in.(spindle,fresa)),and(categoria.eq.eco-solvente,tipo_busca.eq."peca de reposicao")');
  } else {
    const sublimation = typesForCategory('sublimacao').map(type => '"' + normalizeSearch(type) + '"').join(',');
    query = query.or('categoria.eq.equipamento-usado,and(categoria.eq.sublimacao,tipo_busca.in.(' + sublimation + ')),and(categoria.eq.eco-solvente,tipo_busca.eq.impressora),and(categoria.eq.cnc,tipo_busca.eq."router cnc")');
  }
  const { data, error } = await query.order('created_at', { ascending: false }).order('id').limit(limit);
  if (error) throw error;
  return data.map(p => ({
    kind, name: p.nome, detail: [formatCurrency(p.preco), p.loja].filter(Boolean).join(' · '),
    photo: p.capa, to: '/marketplace/produto/' + p.id,
  }));
}

export function useHomeShowcase(): Highlight[] {
  const people = useQuery({ ...options, queryKey: ['home-showcase', 'profiles'], queryFn: profiles });
  const parts = useQuery({ ...options, queryKey: ['home-showcase', 'peca'], queryFn: () => offers('peca') });
  const machines = useQuery({ ...options, queryKey: ['home-showcase', 'equipamento'], queryFn: () => offers('equipamento') });
  const groups = {
    tecnico: people.data?.filter(item => item.kind === 'tecnico'),
    loja: people.data?.filter(item => item.kind === 'loja'),
    peca: parts.data,
    equipamento: machines.data,
  };
  const byKind = Object.values(explore).map(link => groups[link.kind]?.length ? groups[link.kind]! : [link]);
  return Array.from({ length: Math.max(...byKind.map(group => group.length)) }, (_, index) =>
    byKind.flatMap(group => group[index] ? [group[index]] : [])
  ).flat();
}
