import FormAutofill from '@/components/address/FormAutofill';
import { useState, type FormEvent } from 'react';
import { parseCityRegion } from '@/lib/service-location';
import { ChevronDown, Search } from 'lucide-react';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';

const familyNames:Record<string,string> = {
  printers:'Impressão', finishing:'Recorte e acabamento', cnc:'CNC e laser', others:'Costura',
};

export default function AssistanceFinder({initialParams,onSearch}:{
  initialParams:URLSearchParams; onSearch:(params:URLSearchParams, expand?:boolean,list?:boolean)=>void;
}) {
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
      <div className="sh-fields">
        <label className="sh-field">
          <span>Tipo de máquina</span>
          <span className="sh-control">
            <select value={family?.id ?? ''} onChange={event=>chooseFamily(event.target.value)}>
              <option value="">Todos os tipos</option>
              {equipmentCategories.map(group=><option key={group.id} value={group.id}>{familyNames[group.id] ?? group.label}</option>)}
            </select>
            <ChevronDown className="sh-chevron" size={16} aria-hidden="true"/>
          </span>
        </label>
        <label className="sh-field">
          <span>Equipamento</span>
          <span className="sh-control">
            <select value={equipment} onChange={event => chooseEquipment(event.target.value as EquipmentType | '')}>
              <option value="">{family ? 'Todos deste tipo' : 'Qualquer equipamento'}</option>
              {groups.map((group) => (
                <optgroup key={group.id} label={familyNames[group.id] ?? group.label}>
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
            <input name="cidade" defaultValue={[initialParams.get('cidade'), initialParams.get('estado')].filter(Boolean).join(' / ')} maxLength={100} autoComplete="address-level2" placeholder="Digite a cidade ou o CEP" />
          </span>
        </label>
        <button className="sh-button sh-search" type="submit"><Search size={19} aria-hidden="true" />Buscar no mapa</button>
        <FormAutofill cep="cidade" citySearch includeCityState address={false}/>
      </div>
    </form>
  );
}
