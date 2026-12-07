import { useId } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { rankingFilters, rankings, rankKeys } from '@/lib/technician-ranking';
import './ranking-filters.css';

export default function RankingFilters({params,onChange}:{params:URLSearchParams;onChange:(next:URLSearchParams)=>void}) {
  const id=useId();
  const f=rankingFilters(params);
  const active=f.rating>0 || f.reply || f.start || f.sort!=='padrao';
  function change(key:string,value:string) {
    const next=new URLSearchParams(params);
    if(value) next.set(key,value); else next.delete(key);
    onChange(next);
  }
  return <fieldset className="directory-ranking">
    <legend><SlidersHorizontal aria-hidden="true" size={16}/> Avaliação e rapidez</legend>
    <div className="ranking-fields">
      <label>Avaliação mínima<select value={String(f.rating)} onChange={e=>change('nota',e.target.value==='0'?'':e.target.value)}>
        <option value="0">Qualquer avaliação</option><option value="4">4 estrelas ou mais</option>
        <option value="4.5">4,5 estrelas ou mais</option><option value="5">Somente 5 estrelas</option>
      </select></label>
      <label>Ordenar técnicos<select value={f.sort} onChange={e=>change('ordenar',e.target.value==='padrao'?'':e.target.value)}>
        {Object.entries(rankings).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    <div className="ranking-checks" aria-describedby={id}>
      <label><input type="checkbox" checked={f.reply} onChange={e=>change('resposta',e.target.checked?'1h':'')}/>Resposta em até 1 hora</label>
      <label><input type="checkbox" checked={f.start} onChange={e=>change('inicio',e.target.checked?'24h':'')}/>Início do serviço em até 24 horas</label>
    </div>
    <p id={id}>Os filtros de rapidez exigem que o técnico tenha cumprido o prazo em pelo menos 80% dos casos medidos.</p>
    <div className="ranking-foot"><details><summary>Como calculamos</summary>
      <p>A nota usa as avaliações publicadas. Para aparecer em “Somente 5 estrelas”, todas precisam ser 5.</p>
      <p>Nos últimos 90 dias, medimos a primeira resposta do técnico à primeira mensagem do cliente no chat e o tempo entre a aprovação do orçamento e o registro de início da manutenção. Cada chamado conta uma vez por indicador, após vencer o prazo de 1 ou 24 horas. Um prazo vencido sem registro também entra no cálculo.</p>
      <p>Cada indicador precisa de pelo menos três clientes diferentes. Os prazos refletem o histórico, inclusive serviços agendados. A data da sua visita é combinada com o técnico.</p>
    </details>
    {active && <button type="button" className="ux-link" onClick={()=>{const next=new URLSearchParams(params);rankKeys.forEach(k=>next.delete(k));onChange(next);}}>Limpar preferências</button>}</div>
  </fieldset>;
}
