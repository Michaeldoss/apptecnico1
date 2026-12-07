import FormAutofill from '@/components/address/FormAutofill';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, MapPin, Search, Settings2 } from 'lucide-react';
import { equipmentCategories, equipmentTypeLabels, type EquipmentType } from '@/types/equipment';

const photos: Record<string, { title: string; image: string }> = {
  printers: { title: 'Impressão', image: 'impressora' },
  finishing: { title: 'Recorte e acabamento', image: 'recorte-720' },
  cnc: { title: 'CNC e laser', image: 'laser-720' },
  others: { title: 'Costura', image: 'costura' },
};

export default function AssistanceFinder() {
  const navigate = useNavigate();
  const selectedButton = useRef<HTMLButtonElement>(null);
  const [familyId, setFamilyId] = useState('');
  const [equipment, setEquipment] = useState<EquipmentType | ''>('');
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
    const city = String(new FormData(event.currentTarget).get('cidade') ?? '').trim();
    const params = new URLSearchParams();
    if (family && !equipment) params.set('categoria', family.id);
    if (equipment) params.set('equipamento', equipment);
    if (city) params.set('cidade', city);
    navigate({ pathname: '/encontrar-tecnico', search: params.toString() });
  }

  return (
    <form className="sh-finder" onSubmit={find} aria-label="Buscar assistência técnica">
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
            <input name="cidade" maxLength={100} autoComplete="address-level2" placeholder="Cidade ou CEP" />
          </span>
        </label>
        <button className="sh-button sh-search" type="submit"><Search size={19} aria-hidden="true" />Buscar técnicos</button>
        <FormAutofill cep="cidade" citySearch address={false}/>
      </div>
    </form>
  );
}
