import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';

export function useCarteira() {
  const { user } = useAuth();
  const id = user?.id;
  return useQuery({
    queryKey: ['carteira-cliente', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data: wallet, error } = await supabase
        .from('carteira_cliente')
        .select('id,saldo,saldo_bloqueado')
        .eq('cliente_id', id!)
        .maybeSingle();
      if (error) throw error;
      if (!wallet) return { total: 0, reserved: 0, entries: [] };
      const { data, error: historyError } = await supabase
        .from('carteira_movimentacoes')
        .select('id,tipo,descricao,valor,valor_creditado,referencia_tipo,status,created_at,checkout_url')
        .eq('carteira_id', wallet.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (historyError) throw historyError;
      return { total: Number(wallet.saldo), reserved: Number(wallet.saldo_bloqueado), entries: data ?? [] };
    },
  });
}

export function checkoutUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      ['www.mercadopago.com.br', 'www.mercadopago.com', 'sandbox.mercadopago.com.br'].includes(url.hostname)
    )
      return url.href;
  } catch {
    /* The provider did not return a usable checkout. */
  }
}
