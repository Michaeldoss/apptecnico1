import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { TrackingRole } from '@/lib/tracking-state';
export function useTrackedOrders(role: TrackingRole) {
  const {user}=useAuth();
  return useQuery({
    queryKey:[role==='cliente'?'customer-orders':'technician-assigned-orders',user?.id],
    enabled:!!user,refetchInterval:15000,
    queryFn:async()=>{
      const {data,error}=await supabase.from('rastreio_os').select('*')
        .eq(role==='cliente'?'cliente_id':'tecnico_id',user!.id).order('created_at',{ascending:false});
      if(error) throw error;
      return data;
    },
  });
}
