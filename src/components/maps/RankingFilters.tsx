import { useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import FormAutofill from '@/components/address/FormAutofill';
import { equipmentCategories, equipmentTypeLabels } from '@/types/equipment';
import { brazilianStates, serviceTypeLabels } from '@/types/technician';
import { parseCityRegion } from '@/lib/service-location';
import { rankingFilters, rankings } from '@/lib/technician-ranking';
import './ranking-filters.css';

const fields = ['nome','equipamento','categoria','especialidade','cidade','estado','nota','min_avaliacoes','ordenar','resposta','inicio'];

export default function RankingFilters({params,onChange}:{params:URLSearchParams;onChange:(next:URLSearchParams)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [draft,setDraft] = useState<URLSearchParams | null>(null);
  const [revision,setRevision] = useState(0);
  const [family,setFamily] = useState('');
  const [model,setModel] = useState('');
  const modelGroups = family ? equipmentCategories.filter(g=>g.id===family) : equipmentCategories;
  const applied = fields.filter(key=>params.get(key)).length;

  function open() {
    flushSync(()=>{
      setDraft(new URLSearchParams(params));
      setFamily(params.get('categoria') ?? '');
      setModel(params.get('equipamento') ?? '');
    });
    dialog.current?.showModal();
  }
  function clear() {
    flushSync(()=>{
      setDraft(new URLSearchParams());
      setFamily('');
      setModel('');
      setRevision(n=>n+1);
    });
    dialog.current?.querySelector<HTMLInputElement>('input')?.focus();
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = new URLSearchParams(params);
    for (const key of fields) {
      const value=String(values.get(key) ?? '').trim();
      if (value && !(key==='min_avaliacoes' && Number(value)===0)) next.set(key,value);
      else next.delete(key);
    }
    const {city,state} = parseCityRegion(next.get('cidade') ?? '',next.get('estado') ?? '');
    if (city) next.set('cidade',city);
    if (state) next.set('estado',state);
    const group=equipmentCategories.find(g=>g.id===next.get('categoria'));
    if (group && next.has('equipamento') && !group.types.some(type=>type===next.get('equipamento'))) next.delete('categoria');
    dialog.current?.close();
    onChange(next);
  }
  const f = rankingFilters(draft ?? params);
  return <>
    <button type="button" className="td-filter-trigger" aria-haspopup="dialog" onClick={open}>
      <SlidersHorizontal size={17} aria-hidden="true"/> Filtro {applied>0 && <span aria-label={applied+' critérios ativos'}>{applied}</span>}
    </button>
    <dialog ref={dialog} className="td-dialog" aria-labelledby={title} onClose={()=>setDraft(null)}
      onClick={event=>{if(event.target===dialog.current) dialog.current.close();}}>
      {draft && <form key={revision} onSubmit={submit}>
        <header><h2 id={title}>Filtrar técnicos</h2><button type="button" aria-label="Fechar filtros" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
        <div className="td-filter-body">
          <fieldset><legend>Atendimento</legend><div className="td-fields">
            <label>Nome ou especialidade<input name="nome" type="search" defaultValue={draft.get('nome') ?? ''}/></label>
            <label>Tipo de serviço<select name="especialidade" defaultValue={draft.get('especialidade') ?? ''}><option value="">Todos os serviços</option>
              {Object.entries(serviceTypeLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            <label>Tipo de máquina<select name="categoria" value={family} onChange={e=>{
              const value=e.target.value;
              setFamily(value);
              const group=equipmentCategories.find(g=>g.id===value);
              if (group && !group.types.some(type=>type===model)) setModel('');
            }}><option value="">Todos os tipos</option>
              {equipmentCategories.map(g=><option key={g.id} value={g.id}>{g.id==='others'?'Costura':g.label}</option>)}</select></label>
            <label>Equipamento<select name="equipamento" value={model} onChange={e=>setModel(e.target.value)}><option value="">Qualquer equipamento</option>
              {modelGroups.map(g=><optgroup key={g.id} label={g.label}>{g.types.map(type=><option key={type} value={type}>{equipmentTypeLabels[type]}</option>)}</optgroup>)}</select></label>
            <label>Cidade ou CEP<input name="cidade" autoComplete="address-level2" defaultValue={draft.get('cidade') ?? ''}/></label>
            <label>Estado<select name="estado" defaultValue={draft.get('estado') ?? ''}><option value="">Todos os estados</option>
              {brazilianStates.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
          </div><FormAutofill cep="cidade" citySearch address={false} fields={{estado:'estado'}}/></fieldset>
          <fieldset><legend>Avaliações e rapidez</legend><div className="td-fields">
            <label>Nota mínima (1 a 5)<input type="number" name="nota" min="1" max="5" step="0.1" inputMode="decimal" placeholder="Qualquer nota" defaultValue={f.rating || ''}/></label>
            <label>Mínimo de avaliações<input type="number" name="min_avaliacoes" min="0" step="1" inputMode="numeric" placeholder="Qualquer quantidade" defaultValue={f.minReviews || ''}/></label>
            <label className="td-wide">Ordenar por<select name="ordenar" defaultValue={f.sort==='padrao'?'':f.sort}>
              {Object.entries(rankings).map(([key,label])=><option key={key} value={key==='padrao'?'':key}>{label}</option>)}</select></label>
          </div>
          <label className="td-check"><input name="resposta" type="checkbox" value="1h" defaultChecked={f.reply}/> Resposta em até 1 hora</label>
          <label className="td-check"><input name="inicio" type="checkbox" value="24h" defaultChecked={f.start}/> Início do serviço em até 24 horas</label>
          <details><summary>Como os destaques são calculados</summary><p>Os destaques mostram até três profissionais por critério. Para melhores avaliações, a nota mínima é 4,5.</p><p>Para os destaques de rapidez, o critério exige que o técnico tenha cumprido o prazo em pelo menos 80% dos chamados medidos nos últimos 90 dias, com pelo menos três clientes distintos. A resposta conta a partir da primeira mensagem do cliente. O início do serviço conta a partir da aprovação do orçamento e inclui visitas agendadas.</p></details></fieldset>
        </div>
        <footer><button type="button" className="ux-link" onClick={clear}>Limpar filtros</button>
          <button type="button" className="ux-secondary" onClick={()=>dialog.current?.close()}>Cancelar</button>
          <button type="submit" className="ux-primary">Aplicar filtros</button></footer>
      </form>}
    </dialog>
  </>;
}
