import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { serve } from 'https://deno.land/std@0.190.0/http/server.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
const unavailable =
  'Os depósitos estão temporariamente indisponíveis. Seu saldo e extrato continuam disponíveis.';
const url = Deno.env.get('SUPABASE_URL')!;
const store = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const access = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
const walletPage = 'https://instalei-doss.vercel.app/cliente/carteira';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

let verification: { valid: boolean; until: number } | undefined;
async function depositsEnabled(): Promise<boolean> {
  if (!access) return false;
  if (verification && verification.until > Date.now()) return verification.valid;
  const response = await fetch('https://api.mercadopago.com/users/me', {
    headers: { Authorization: 'Bearer ' + access },
    signal: AbortSignal.timeout(6000),
  });
  const valid = response.ok;
  await response.body?.cancel();
  verification = { valid, until: Date.now() + (valid ? 120000 : 15000) };
  return valid;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply(405, { error: 'Método inválido.' });
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply(401, { error: 'Entre novamente.' });
    const {
      data: { user },
      error: authError,
    } = await store.auth.getUser(token);
    if (!user || authError) return reply(401, { error: 'Entre novamente.' });
    const { data: customer, error: lookupError } = await store
      .from('clientes')
      .select('id')
      .eq('id', user.id)
      .eq('ativo', true)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!customer) return reply(403, { error: 'Esta carteira é exclusiva do cliente.' });

    const body = await req.json().catch(() => null);
    if (body?.action === 'availability') return reply(200, { available: await depositsEnabled() });
    if (!(await depositsEnabled())) return reply(503, { error: unavailable });
    const value = body?.valor;
    const requestId = body?.request_id ?? crypto.randomUUID();
    if (
      !uuid.test(requestId) ||
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 10 ||
      value > 999999 ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.000001
    )
      return reply(400, { error: 'Informe um valor entre R$ 10,00 e R$ 999.999,00, com até dois decimais.' });

    const { error: createWalletError } = await store
      .from('carteira_cliente')
      .upsert({ cliente_id: user.id }, { onConflict: 'cliente_id', ignoreDuplicates: true });
    if (createWalletError) throw createWalletError;
    const { data: wallet, error: walletError } = await store
      .from('carteira_cliente')
      .select('id,saldo')
      .eq('cliente_id', user.id)
      .single();
    if (walletError) throw walletError;
    const { error: entryError } = await store.from('carteira_movimentacoes').upsert(
      {
        id: requestId,
        carteira_id: wallet.id,
        tipo: 'deposito',
        valor: value,
        saldo_anterior: wallet.saldo,
        saldo_posterior: wallet.saldo,
        descricao: 'Depósito pelo Mercado Pago',
        referencia_tipo: 'checkout_instalei',
      },
      { onConflict: 'id', ignoreDuplicates: true },
    );
    if (entryError) throw entryError;
    const { data: entry, error: readError } = await store
      .from('carteira_movimentacoes')
      .select('valor,checkout_url,status')
      .eq('id', requestId)
      .eq('carteira_id', wallet.id)
      .eq('referencia_tipo', 'checkout_instalei')
      .maybeSingle();
    if (readError) throw readError;
    if (!entry || Number(entry.valor) !== value || entry.status !== 'pendente')
      return reply(409, { error: 'Atualize o extrato antes de iniciar outro depósito.' });
    if (entry.checkout_url) return reply(200, { init_point: entry.checkout_url });

    const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + access,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': requestId,
      },
      body: JSON.stringify({
        items: [
          {
            id: requestId,
            title: 'Crédito na carteira Instalei',
            quantity: 1,
            currency_id: 'BRL',
            unit_price: value,
          },
        ],
        external_reference: 'instalei-wallet:' + requestId,
        back_urls: {
          success: walletPage + '?retorno=recebido',
          pending: walletPage + '?retorno=pendente',
          failure: walletPage + '?retorno=erro',
        },
        auto_return: 'approved',
        notification_url: url + '/functions/v1/carteira-notificacao',
      }),
    });
    if (!response.ok) {
      console.error('Mercado Pago checkout', response.status);
      if ([400, 401, 403, 422].includes(response.status)) {
        const { error } = await store
          .from('carteira_movimentacoes')
          .update({ status: 'rejeitado' })
          .eq('id', requestId)
          .eq('carteira_id', wallet.id)
          .eq('status', 'pendente')
          .is('checkout_url', null);
        if (error) throw error;
        return reply(422, { error: 'O Mercado Pago não abriu este pagamento. Tente novamente mais tarde.' });
      }
      return reply(503, { error: unavailable });
    }
    const preference = await response.json();
    if (!preference.init_point) throw new Error('checkout indisponível');
    const { error: saveError } = await store
      .from('carteira_movimentacoes')
      .update({ checkout_url: preference.init_point })
      .eq('id', requestId)
      .eq('carteira_id', wallet.id);
    if (saveError) throw saveError;
    return reply(200, { init_point: preference.init_point });
  } catch {
    return reply(503, { error: 'Não foi possível iniciar o depósito. Tente novamente.' });
  }
});
