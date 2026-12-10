import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Boxes, ClipboardCheck, PackageOpen, Wallet, ChevronRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useStoreOrders } from '@/hooks/useStoreOrders';
import { matchesQueue } from '@/lib/seller';
import './seller.css';

export default function SellerOverview() {
  const { user } = useAuth();
  const orders = useStoreOrders(false);
  const counts = useQuery({
    queryKey: ['seller-counts', user?.id], enabled: !!user, refetchInterval: 30000,
    queryFn: async () => Promise.all([
      supabase.from('marketplace_requests').select('id',{count:'exact',head:true})
        .eq('shop_id',user!.id).eq('status','requested'),
      supabase.from('produtos').select('id',{count:'exact',head:true})
        .eq('loja_id',user!.id).eq('ativo',true).or('estoque.lte.0,estoque.is.null'),
    ].map(async q => {
      const {count,error} = await q;
      return error ? null : count;
    })),
  });
  const count = (key:string) => orders.isError ? null : orders.data?.filter(o=>matchesQueue(o,key)).length;
  const cards = [
    {label:'Pré-pedidos solicitados', n:counts.data?.[0], to:'orders?fila=conferir', Icon:ClipboardCheck},
    {label:'Para separar', n:count('separar'), to:'orders?fila=separar', Icon:PackageOpen},
    {label:'Ativos sem estoque', n:counts.data?.[1], to:'estoque?saldo=zerado', Icon:Boxes},
    {label:'Aguardando pagamento', n:count('pagamento'), to:'orders?fila=pagamento', Icon:Wallet},
  ];
  return <section aria-label="Operação da loja" className="seller-kpis">
    {cards.map(({label,n,to,Icon})=><Link key={to} to={'/loja/'+to}>
      <Icon size={21}/><ChevronRight size={16}/>
      <strong>{n ?? (counts.isPending || orders.isPending ? '…' : 'Indisponível')}</strong>
      <span>{label}</span>
    </Link>)}
  </section>;
}
