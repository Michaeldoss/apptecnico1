import { useState } from 'react';
import { Link } from 'react-router-dom';
import Workspace from '@/components/layout/Workspace';
import EquipmentForm from '@/components/equipment/EquipmentForm';
import { useEquipment } from '@/hooks/useEquipment';
import { equipmentTypeLabels, type Equipment } from '@/types/equipment';
const status = {
  operational: 'Operacional',
  maintenance: 'Em manutenção',
  inactive: 'Inativo',
  broken: 'Com defeito',
};
export default function EquipmentCenter({ area }: { area: 'cliente' | 'tecnico' }) {
  const list = useEquipment();
  const [edit, setEdit] = useState<Equipment | 'new'>();
  async function save(value: Omit<Equipment, 'id'>) {
    const ok =
      edit && edit !== 'new' ? await list.updateEquipment(edit.id, value) : await list.addEquipment(value);
    if (ok) setEdit(undefined);
  }
  return (
    <Workspace
      area={area}
      title="Meus equipamentos"
      subtitle="Identifique cada máquina da sua oficina pelo nome, modelo ou número de série."
      action={
        <button className="ux-primary" onClick={() => setEdit('new')}>
          Adicionar equipamento
        </button>
      }
    >
      <label className="ux-list-filter">
        Pesquisar equipamentos
        <input
          value={list.searchQuery}
          onChange={(e) => list.setSearchQuery(e.target.value)}
          placeholder="Nome, marca, modelo ou série"
        />
      </label>
      {list.isLoading ? (
        <p role="status">Consultando equipamentos…</p>
      ) : list.error ? (
        <p role="alert" className="ux-empty">
          Não foi possível consultar as máquinas.
        </p>
      ) : (
        <div className="ux-records">
          {list.equipment.map((item) => (
            <article key={item.id}>
              <div>
                <span className="ux-status">{status[item.status]}</span>
                <h2>{item.name}</h2>
                <p>
                  {[equipmentTypeLabels[item.type], item.brand, item.model].filter(Boolean).join(' · ')}
                </p>
                <details>
                  <summary>Dados da máquina</summary>
                  <p>
                    Série {item.serialNumber || 'não informada'} · Aquisição{' '}
                    {item.purchaseDate ? item.purchaseDate.split('-').reverse().join('/') : 'não informada'}
                  </p>
                  {item.lastMaintenanceDate && (
                    <p>Última manutenção {item.lastMaintenanceDate.split('-').reverse().join('/')}</p>
                  )}
                  <p>{item.notes}</p>
                  <button
                    className="ux-link"
                    onClick={() => {
                      if (confirm('Excluir este equipamento da sua conta?'))
                        void list.deleteEquipment(item.id);
                    }}
                  >
                    Excluir equipamento
                  </button>
                </details>
              </div>
              <button className="ux-secondary" onClick={() => setEdit(item)}>
                Editar
              </button>
              {area === 'cliente' && (
                <div className="ux-inline">
                  <Link className="ux-primary" to={'/cliente/solicitar-servico?equipment=' + item.id}>
                    Solicitar atendimento
                  </Link>
                  <Link className="ux-link" to={'/cliente/servicos?busca=' + encodeURIComponent(item.name)}>
                    Ver serviços desta máquina
                  </Link>
                </div>
              )}
            </article>
          ))}
          {!list.equipment.length && (
            <p className="ux-empty">
              {list.searchQuery
                ? 'Nenhuma máquina corresponde à busca.'
                : 'Nenhuma máquina cadastrada. Use “Adicionar equipamento” para começar.'}
            </p>
          )}
        </div>
      )}
      <EquipmentForm
        isOpen={!!edit}
        equipment={edit === 'new' ? undefined : edit}
        onClose={() => setEdit(undefined)}
        onSave={save}
      />
    </Workspace>
  );
}
