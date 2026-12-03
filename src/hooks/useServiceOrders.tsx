import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useTrackedOrders } from './useTrackedOrders';

export const useServiceOrders = () => {
  const { user } = useAuth();
  const orders = useTrackedOrders('tecnico');
  const contacts = useQuery({
    queryKey: ['os-client-names', user?.id],
    enabled: !!user && !!orders.data?.length,
    queryFn: async () => {
      const { data, error } = await supabase.from('contatos_dos_atendimentos').select('cliente_id,nome');
      if (error) throw error;
      return new Map(data.map(row => [row.cliente_id, row.nome]));
    },
  });
  return { orders, contacts };
};
