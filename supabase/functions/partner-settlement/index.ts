import { validPaymentSignature } from '../_shared/payment-signature.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const url = Deno.env.get('SUPABASE_URL')!;
const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const token = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info,x-instalei-key',
  'Content-Type': 'application/json',
};
const reply = (status: number, value: unknown) => new Response(JSON.stringify(value), { status, headers });
const ok = () => new Response(null, { status: 204, headers });
const uuid = (v: unknown) =>
  typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return ok();
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  const action = new URL(req.url).searchParams.get('action');
  try {
    const data = await req.json();
    if (action === 'receipt') {
      const key = req.headers.get('x-instalei-key') ?? '';
      if (!/^ist_[0-9a-f]{64}$/.test(key)) return reply(401, { error: 'Chave da loja inválida.' });
      if (!uuid(data.cotacao_id) && (!uuid(data.produto_id) || typeof data.email_comprador !== 'string'))
        return reply(400, { error: 'Informe cotacao_id ou produto_id e email_comprador.' });
      const { error } = await service.rpc('integration_receipt', {
        p_key: key,
        p_quote: data.cotacao_id ?? null,
        p_product: data.produto_id ?? null,
        p_email: data.email_comprador ?? null,
        p_order: data.pedido,
        p_amount: data.valor_produto,
        p_reference: data.referencia_pagamento,
        p_refunded: data.total_estornado ?? 0,
      });
      return error ? reply(422, { error: 'Confira a chave, a cotação e os valores do recebimento.' }) : ok();
    }
    if (action === 'notification') {
      const id = String(data?.data?.id ?? '');
      if (data?.type !== 'payment' || !/^\d{1,24}$/.test(id)) return ok();
      const signingSecret = Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET');
      if (signingSecret && !await validPaymentSignature(req,id,signingSecret)) return reply(401,{error:'Assinatura inválida.'});
      if (!token) return reply(503, { error: 'Gateway indisponível.' });
      const res = await fetch('https://api.mercadopago.com/v1/payments/' + id, {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return res.status === 404 ? ok() : reply(503, { error: 'Tente novamente.' });
      const payment = await res.json(),
        ref = String(payment.external_reference ?? '').split(':');
      if (
        ref.length !== 2 ||
        ref[0] !== 'instalei-partners' ||
        !uuid(ref[1]) ||
        String(payment.id) !== id ||
        payment.currency_id !== 'BRL' ||
        !['approved', 'refunded', 'charged_back'].includes(payment.status)
      )
        return ok();
      let net = 0;
      if (payment.status === 'approved') {
        const received = payment.transaction_details?.net_received_amount;
        if (typeof received !== 'number' || !Number.isFinite(received))
          return reply(503, { error: 'Valor líquido ainda não informado.' });
        const netFees = (payment.charges_details ?? [])
          .filter((c: { accounts?: { from?: string } }) => c.accounts?.from === 'collector')
          .reduce(
            (sum: number, c: { amounts?: { original?: number; refunded?: number } }) =>
              sum + Math.max(0, (c.amounts?.original ?? 0) - (c.amounts?.refunded ?? 0)),
            0,
          );
        net = Math.max(
          0,
          Math.round(
            100 *
              Math.min(
                received,
                payment.transaction_amount - (payment.transaction_amount_refunded ?? 0) - netFees,
              ),
          ) / 100,
        );
      }
      const { error } = await service.rpc('fund_event', {
        p_id: ref[1],
        p_payment: id,
        p_amount: payment.transaction_amount,
        p_net: net,
        p_updated: payment.date_last_updated,
      });
      return error ? reply(503, { error: 'Conciliação pendente.' }) : ok();
    }
    if (action && action !== 'topup') return reply(404, { error: 'Operação desconhecida.' });
    const auth = req.headers.get('Authorization') ?? '';
    if (!auth.startsWith('Bearer ')) return reply(401, { error: 'Entre como lojista.' });
    if (!uuid(data.id) || typeof data.amount !== 'number' || !Number.isFinite(data.amount))
      return reply(400, { error: 'Valor inválido.' });
    if (!token) return reply(503, { error: 'Depósito indisponível.' });
    const client = createClient(url, anon, {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false },
    });
    const open = await client.rpc('partner_topup', { p_id: data.id, p_amount: data.amount });
    if (open.error) return reply(400, { error: 'Confira o valor e a conta da loja.' });
    if (open.data?.checkout) return reply(200, { checkout: open.data.checkout });
    const page = 'https://instalei-doss.vercel.app/loja/afiliados?aba=vender';
    const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': data.id,
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        items: [
          {
            id: data.id,
            title: 'Saldo da loja para comissões Instalei',
            quantity: 1,
            currency_id: 'BRL',
            unit_price: data.amount,
          },
        ],
        external_reference: 'instalei-partners:' + data.id,
        back_urls: { success: page, pending: page, failure: page },
        auto_return: 'approved',
        notification_url: url + '/functions/v1/partner-settlement?action=notification',
      }),
    });
    if (!res.ok) return reply(503, { error: 'O Mercado Pago não abriu a cobrança.' });
    const pref = await res.json(),
      checkout = new URL(pref.init_point);
    if (
      checkout.protocol !== 'https:' ||
      !['www.mercadopago.com.br', 'www.mercadopago.com'].includes(checkout.hostname)
    )
      return reply(503, { error: 'Checkout indisponível.' });
    const saved = await service.rpc('save_checkout', { p_id: data.id, p_url: checkout.href });
    return saved.error || !saved.data
      ? reply(503, { error: 'Tente novamente.' })
      : reply(200, { checkout: saved.data });
  } catch {
    return reply(503, { error: 'Não foi possível concluir agora.' });
  }
});
