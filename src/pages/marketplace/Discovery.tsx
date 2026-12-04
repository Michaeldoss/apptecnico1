import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ScanSearch, Tags, SlidersHorizontal } from 'lucide-react';
import { categoryOptions, normalizeSearch } from '@/lib/marketplace';
import { formatCurrency } from '@/lib/format';

export function readPrice(value: string | null) {
  if (!value?.trim()) return null;
  const raw = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw) && !/^\d+\.\d{1,2}$/.test(raw)) return NaN;
  return Number(
    raw.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '').replace(',', '.') : raw,
  );
}
export const modelKey = (model: string) => normalizeSearch(model).replace(/[^a-z0-9]/g, '');
export function Price({ current, previous }: { current: number; previous: number | null }) {
  return (
    <div className="md-price">
      {previous != null && previous > current && (
        <span>
          <s>{formatCurrency(previous)}</s>
          <small>Baixou de preço</small>
        </span>
      )}
      <strong>{formatCurrency(current)}</strong>
    </div>
  );
}
export function ShoppingTools() {
  const [model, setModel] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  function find(event: FormEvent) {
    event.preventDefault();
    if (!modelKey(model)) {
      setError('Informe o modelo da máquina.');
      return;
    }
    const params = new URLSearchParams({ maquina: model.trim() });
    if (category) params.set('categoria', category);
    navigate('/marketplace?' + params);
  }
  return (
    <div className="md-discovery">
      <section className="md-finder">
        <div className="md-finder-copy">
          <ScanSearch size={25} />
          <h2>Encontre peças para sua máquina</h2>
          <p>Busque pelos modelos que as lojas informaram no anúncio.</p>
          <form onSubmit={find}>
            <label>
              Modelo da máquina
              <input
                placeholder="Ex.: Polar 1801"
                required
                maxLength={80}
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </label>
            <label>
              Tipo de peça
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Todas as peças</option>
                {categoryOptions
                  .filter((c) => c.value !== 'equipamento-usado')
                  .map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
              </select>
            </label>
            <button className="mk-primary">
              Encontrar peças <ArrowRight size={16} />
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
        </div>
      </section>
      <section className="md-budget">
        <Tags size={23} />
        <h2>Comprar por preço</h2>
        <div>
          {[100, 500, 1000].map((max) => (
            <Link key={max} to={'/marketplace?max=' + max}>
              Até {formatCurrency(max).replace(',00', '')} <ArrowRight size={14} />
            </Link>
          ))}
        </div>
        <Link className="md-offers-link" to="/marketplace?ofertas=1">
          Ver ofertas das lojas <ArrowRight size={15} />
        </Link>
      </section>
    </div>
  );
}
export function DetailedFilters({
  params,
  apply,
}: {
  params: URLSearchParams;
  apply: (next: URLSearchParams) => void;
}) {
  const [brand, setBrand] = useState(params.get('marca') || '');
  const [machine, setMachine] = useState(params.get('maquina') || '');
  const [min, setMin] = useState(params.get('min') || '');
  const [max, setMax] = useState(params.get('max') || '');
  const [error, setError] = useState('');
  const active = ['min', 'max', 'marca', 'maquina'].filter((key) => params.has(key));
  function submit(e: FormEvent) {
    e.preventDefault();
    const floor = readPrice(min),
      ceiling = readPrice(max);
    if (
      Number.isNaN(floor) ||
      Number.isNaN(ceiling) ||
      (floor !== null && ceiling !== null && floor > ceiling)
    ) {
      setError('Confira os valores. O mínimo deve ser menor ou igual ao máximo.');
      return;
    }
    if (machine.trim() && !modelKey(machine)) {
      setError('Informe um modelo com letras ou números.');
      return;
    }
    const next = new URLSearchParams(params);
    for (const [key, value] of [
      ['min', floor?.toString()],
      ['max', ceiling?.toString()],
      ['marca', brand.trim()],
      ['maquina', machine.trim()],
    ]) {
      if (value) next.set(key!, value);
      else next.delete(key!);
    }
    next.delete('pagina');
    setError('');
    apply(next);
  }
  const chips: Record<string, string> = {
    min: 'A partir de',
    max: 'Até',
    marca: 'Marca',
    maquina: 'Máquina',
  };
  function remove(key: string) {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete('pagina');
    apply(next);
  }
  return (
    <div className="md-filter-box">
      <details>
        <summary>
          <SlidersHorizontal size={16} /> Filtrar por preço, marca e máquina
        </summary>
        <form onSubmit={submit}>
          <label>
            Preço mínimo (R$)
            <input
              inputMode="decimal"
              value={min}
              placeholder="0,00"
              maxLength={15}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <label>
            Preço máximo (R$)
            <input
              inputMode="decimal"
              value={max}
              placeholder="Sem limite"
              maxLength={15}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
          <label>
            Marca
            <input value={brand} maxLength={80} onChange={(e) => setBrand(e.target.value)} />
          </label>
          <label>
            Modelo da máquina
            <input value={machine} maxLength={80} onChange={(e) => setMachine(e.target.value)} />
          </label>
          <button className="mk-secondary">Aplicar filtros</button>
        </form>
        {error && <p role="alert">{error}</p>}
      </details>
      {active.length > 0 && (
        <div className="md-chips">
          {active.map((k) => {
            const value = params.get(k) ?? '';
            const price = readPrice(value);
            const label =
              chips[k] +
              ' ' +
              (['min', 'max'].includes(k) && price !== null && Number.isFinite(price)
                ? formatCurrency(price)
                : value);
            return (
              <button key={k} aria-label={'Remover filtro ' + label} onClick={() => remove(k)}>
                {label} ×
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
