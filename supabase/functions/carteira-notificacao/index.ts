import { validPaymentSignature } from '../_shared/payment-signature.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { serve } from 'https://deno.land/std@0.190.0/http/server.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.data?.id ?? '');
    if (body?.type !== 'payment' || !/^\d{1,24}$/.test(id)) return new Response(null, { status: 204 });
    const signingSecret = Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET');
    if (signingSecret && !await validPaymentSignature(req,id,signingSecret)) return new Response(null,{status:401});
    const access = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
    if (!access) return new Response(null, { status: 503 });
    // The notification is only a hint; the merchant API is the authority for every credit.
    const res = await fetch('https://api.mercadopago.com/v1/payments/' + id, {
      headers: { Authorization: 'Bearer ' + access },
    });
    if (!res.ok) return new Response(null, { status: res.status === 404 ? 204 : 503 });
    const p = await res.json();
    const ref = /^instalei-wallet:([a-f0-9-]{36})$/i.exec(p.external_reference ?? '');
    if (
      !ref ||
      String(p.id) !== id ||
      p.currency_id !== 'BRL' ||
      !['approved', 'refunded', 'charged_back'].includes(p.status)
    )
      return new Response(null, { status: 204 });
    const net =
      p.status === 'approved'
        ? Math.round((p.transaction_amount - (p.transaction_amount_refunded || 0)) * 100) / 100
        : 0;
    const { error } = await db.rpc('conciliar_deposito_instalei', {
      movimento: ref[1],
      pagamento: id,
      bruto: p.transaction_amount,
      liquido: net,
      atualizado: p.date_last_updated,
    });
    return new Response(null, { status: error ? 503 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
});
