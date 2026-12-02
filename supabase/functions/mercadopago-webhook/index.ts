import { validPaymentSignature } from '../_shared/payment-signature.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const end = (status: number) => new Response(null, { status });
Deno.serve(async (req) => {
  if (req.method !== 'POST') return end(405);
  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.data?.id ?? '');
    if (body?.type !== 'payment' || !/^\d{1,24}$/.test(id)) return end(204);
    const signingSecret = Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET');
    if (signingSecret && !(await validPaymentSignature(req, id, signingSecret))) return end(401);
    const token = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
    if (!token) return end(503);
    const res = await fetch('https://api.mercadopago.com/v1/payments/' + id, {
      headers: { Authorization: 'Bearer ' + token },
    });
    if (!res.ok) return end(res.status === 404 ? 204 : 503);
    const p = await res.json(),
      ref = String(p.external_reference ?? '');
    if (String(p.id) !== id || p.currency_id !== 'BRL') return end(204);
    const match = /^instalei-plan:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(ref);
    if (match && !signingSecret) return end(503);
    if (!match && !/^(assinatura_|carteira_|servico_)/.test(ref)) return end(204);
    if (!['approved', 'refunded', 'charged_back'].includes(p.status)) return end(204);
    if (!match || (p.status === 'approved' && Number(p.transaction_amount_refunded) > 0)) {
      const { error } = await db
        .from('revisao_pagamento_instalei')
        .upsert(
          {
            pagamento_id: id,
            motivo: match ? 'Estorno parcial' : 'Referência anterior à conciliação por pedido',
          },
          { onConflict: 'pagamento_id', ignoreDuplicates: true },
        );
      return end(error ? 503 : 204);
    }
    const { error } = await db.rpc('conciliar_plano_instalei', {
      p_compra: match[1],
      p_pagamento: id,
      p_valor: p.transaction_amount,
      p_situacao: p.status === 'approved' ? 'aprovado' : 'reembolsado',
      p_evento: p.date_last_updated,
      p_aprovado: p.date_approved,
    });
    return end(error ? 503 : 204);
  } catch {
    return end(503);
  }
});
