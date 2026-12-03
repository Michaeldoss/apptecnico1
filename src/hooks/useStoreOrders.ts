import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';

export function useStoreOrders(buyer: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['store-orders', user?.id, buyer],
    enabled: !!user,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('store_orders', { p_seller: !buyer });
      if (error) throw error;
      return data ?? [];
    },
  });
}
