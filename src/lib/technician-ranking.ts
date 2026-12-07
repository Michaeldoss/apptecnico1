export type Performance = {
  resposta_1h_pct: number | null; resposta_amostra: number | null;
  inicio_24h_pct: number | null; inicio_amostra: number | null;
};
export type RankedTechnician = Partial<Performance> & { stars:number|null; reviews_count:number };
export const rankings = {
  padrao:'Ordem da busca', nota:'Melhor avaliação', avaliacoes:'Mais avaliações',
  resposta:'Maior percentual de respostas em 1 hora', inicio:'Maior percentual de inícios em 24 horas',
};
export type Ranking = keyof typeof rankings;
export const rankKeys=['nota','resposta','inicio','ordenar','min_avaliacoes'] as const;
export function rankingViewportKey(filters:string) {
  const params=new URLSearchParams(filters);
  for(const key of rankKeys) params.delete(key);
  return params.toString();
}
export function rankingFilters(params:URLSearchParams) {
  const sort=params.get('ordenar');
  const rating=Number(params.get('nota'));
  const count=Number(params.get('min_avaliacoes'));
  return {
    rating: Number.isFinite(rating) && rating>=1 && rating<=5 ? rating : 0,
    minReviews: Number.isSafeInteger(count) && count>0 ? count : 0,
    reply:params.get('resposta')==='1h', start:params.get('inicio')==='24h',
    sort:(sort && Object.prototype.hasOwnProperty.call(rankings,sort)?sort:'padrao') as Ranking,
  };
}
export function meetsRanking(t:RankedTechnician,f:ReturnType<typeof rankingFilters>) {
  return (!f.minReviews || t.reviews_count>=f.minReviews) && (!f.rating || (t.reviews_count>0 && t.stars!=null && t.stars>=f.rating))
    && (!f.reply || (t.resposta_1h_pct ?? -1)>=80)
    && (!f.start || (t.inicio_24h_pct ?? -1)>=80);
}
// For equal results, preserve the existing distance/name order of the search.
export function compareRanking(a:RankedTechnician,b:RankedTechnician,sort:Ranking) {
  switch(sort) {
    case 'nota': return (b.stars ?? -1)-(a.stars ?? -1) || b.reviews_count-a.reviews_count;
    case 'avaliacoes': return b.reviews_count-a.reviews_count || (b.stars ?? -1)-(a.stars ?? -1);
    case 'resposta': return (b.resposta_1h_pct ?? -1)-(a.resposta_1h_pct ?? -1) || (b.resposta_amostra ?? 0)-(a.resposta_amostra ?? 0);
    case 'inicio': return (b.inicio_24h_pct ?? -1)-(a.inicio_24h_pct ?? -1) || (b.inicio_amostra ?? 0)-(a.inicio_amostra ?? 0);
    default: return 0;
  }
}
export function performanceLabels(t:Partial<Performance>) {
  const labels:string[]=[];
  if (t.resposta_1h_pct!=null) labels.push('Respondeu em até 1 h em '+t.resposta_1h_pct+'% de '+t.resposta_amostra+' chamados');
  if (t.inicio_24h_pct!=null) labels.push('Iniciou em até 24 h em '+t.inicio_24h_pct+'% de '+t.inicio_amostra+' serviços');
  return labels;
}
