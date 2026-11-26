import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Equipment, EquipmentStatus, EquipmentType } from '@/types/equipment';
import { useEquipmentFilter } from './useEquipmentFilter';

export function useEquipment() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const key = ['portal-equipment', user?.id];
  const list = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('portal_equipamentos')
        .select('*')
        .eq('owner_id', user!.id)
        .order('nome');
      if (error) throw error;
      return data.map((row) => ({
        id: row.id,
        name: row.nome,
        type: row.tipo as EquipmentType,
        model: row.modelo,
        brand: row.marca,
        serialNumber: row.serie,
        purchaseDate: row.compra ?? '',
        lastMaintenanceDate: row.ultima_manutencao ?? undefined,
        status: row.situacao as EquipmentStatus,
        notes: row.notas,
      }));
    },
  });
  const filters = useEquipmentFilter(list.data ?? []);
  async function save(item: Omit<Equipment, 'id'>, id?: number) {
    if (!user) return false;
    const record = {
      nome: item.name.trim(),
      tipo: item.type,
      marca: item.brand,
      modelo: item.model,
      serie: item.serialNumber,
      compra: item.purchaseDate || null,
      ultima_manutencao: item.lastMaintenanceDate || null,
      situacao: item.status,
      notas: item.notes ?? '',
    };
    try {
      const table = supabase.from('portal_equipamentos');
      const operation =
        id === undefined
          ? table.insert({ ...record, owner_id: user.id })
          : table.update(record).eq('owner_id', user.id).eq('id', id);
      const { error } = await operation.select('id').single();
      if (error) throw error;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['request-machines', user.id] }),
      ]);
      toast.success('Equipamento salvo.');
      return true;
    } catch {
      toast.error('Não foi possível salvar. Confira os dados e tente novamente.');
      return false;
    }
  }
  async function remove(id: number) {
    if (!user) return false;
    try {
      const { error } = await supabase
        .from('portal_equipamentos')
        .delete()
        .eq('owner_id', user.id)
        .eq('id', id)
        .select('id')
        .single();
      if (error) throw error;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['request-machines', user.id] }),
      ]);
      toast.success('Equipamento excluído.');
      return true;
    } catch {
      toast.error('Não foi possível excluir o equipamento.');
      return false;
    }
  }
  return {
    ...filters,
    equipment: filters.filteredEquipment,
    isLoading: list.isLoading,
    error: list.error,
    addEquipment: (item: Omit<Equipment, 'id'>) => save(item),
    updateEquipment: (id: number, item: Omit<Equipment, 'id'>) => save(item, id),
    deleteEquipment: remove,
  };
}
