import FormAutofill from '@/components/address/FormAutofill';
import { useRef, useState, type FormEvent } from 'react';
import { parseCityRegion } from '@/lib/service-location';
import { Check, ChevronDown, MapPin, Search, Settings2 } from 'lucide-react';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';

const photos: Record<string, { title: string; image: string }> = {
  printers: { title: 'Impressão', image: 'impressora' },
  finishing: { title: 'Recorte e acabamento', image: 'recorte-720' },
  cnc: { title: 'CNC e laser', image: 'laser-720' },
  others: { title: 'Costura', image: 'costura' },
};

export default function AssistanceFinder({initialParams,onSearch}:{
  initialParams:URLSearchParams; onSearch:(params:URLSearchParams, expand?:boolean, list?:boolean)=>void;
}) {
  const selectedButton = useRef<HTMLButtonElement>(null);
  const model = initialParams.get('equipamento') as EquipmentType;
  const initialGroup = equipmentCategories.find(group => group.types.includes(model));
  const [familyId, setFamilyId] = useState(initialGroup?.id ?? initialParams.get('categoria') ?? '');
  const [equipment, setEquipment] = useState<EquipmentType | ''>(initialGroup ? model : '');
  const family = equipmentCategories.find(group => group.id === familyId);
  const groups = family ? [family] : equipmentCategories;

  function chooseFamily(id: string) {
    const next = equipmentCategories.find(group => group.id === id);
    setFamilyId(id);
    if (!next || (equipment && !next.types.includes(equipment))) setEquipment('');
  }

  function chooseEquipment(value: EquipmentType | '') {
    setEquipment(value);
    if (value && !family) setFamilyId(equipmentCategories.find(group => group.types.includes(value))?.id ?? '');
  }

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const {city,state} = parseCityRegion(String(new FormData(event.currentTarget).get('cidade') ?? ''));
    const params = new URLSearchParams(initialParams);
    for (const name of ['categoria','equipamento','cidade','estado']) params.delete(name);
    if (family && !equipment) params.set('categoria', family.id);
    if (equipment) params.set('equipamento', equipment);
    if (city) params.set('cidade', city);
    if (state) params.set('estado',state);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const target = submitter instanceof HTMLButtonElement ? submitter.value : '';
    onSearch(params, target === 'ampliar', target === 'lista');
  }

  return (
    <form id="busca-assistencia-form" className="sh-finder" onSubmit={find} aria-label="Buscar assistência técnica">
      <div className="sh-picker">
        <fieldset className="sh-families">
          <legend>Tipo de máquina</legend>
          <div className="sh-family-options">
            {equipmentCategories.map(({ id, label }) => (
              <button key={id} type="button" className="sh-family" aria-pressed={familyId === id}
                ref={familyId === id ? selectedButton : undefined}
                onClick={() => chooseFamily(familyId === id ? '' : id)}>
                {photos[id] && <img src={'/fotografia/' + photos[id].image + '.webp'} alt="" />}
                <span className="sh-family-indicator" aria-hidden="true">{familyId === id && <Check size={16} strokeWidth={3} />}</span>
                <span className="sh-family-name">{photos[id]?.title ?? label}</span>
              </button>
            ))}
          </div>
          {family && <button type="button" className="sh-reset" onClick={() => {
            selectedButton.current?.focus();
            chooseFamily('');
          }}>Limpar seleção</button>}
        </fieldset>
      </div>
      <div className="sh-fields">
        <label className="sh-field">
          <span>Equipamento</span>
          <span className="sh-control">
            <Settings2 size={18} aria-hidden="true" />
            <select value={equipment} onChange={event => chooseEquipment(event.target.value as EquipmentType | '')}>
              <option value="">{family ? 'Todos deste tipo' : 'Qualquer equipamento'}</option>
              {groups.map((group) => (
                <optgroup key={group.id} label={photos[group.id]?.title ?? group.label}>
                  {group.types.map(type => <option key={type} value={type}>{equipmentTypeLabels[type]}</option>)}
                </optgroup>
              ))}
            </select>
            <ChevronDown className="sh-chevron" size={15} aria-hidden="true" />
          </span>
        </label>
        <label className="sh-field">
          <span>Cidade ou CEP</span>
          <span className="sh-control">
            <MapPin size={18} aria-hidden="true" />
            <input name="cidade" defaultValue={[initialParams.get('cidade'), initialParams.get('estado')].filter(Boolean).join(' / ')} maxLength={100} autoComplete="address-level2" placeholder="Cidade ou CEP" />
          </span>
        </label>
        <button className="sh-button sh-search" type="submit"><Search size={19} aria-hidden="true" />Buscar técnicos no mapa</button>
        <FormAutofill cep="cidade" citySearch includeCityState address={false}/>
      </div>
    </form>
  );
}
