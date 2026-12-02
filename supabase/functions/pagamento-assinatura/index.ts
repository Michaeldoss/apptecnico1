import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (body: object, status = 200) => Response.json(body, { status, headers });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method === 'GET')
    return reply({
      disponivel: Boolean(
        Deno.env.get('MERCADOPAGO_ACCESS_TOKEN') && Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET'),
      ),
    });
  if (req.method !== 'POST') return reply({ error: 'Método inválido.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const session = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
    });
    const {
      data: { user },
    } = await session.auth.getUser();
    if (!user) return reply({ error: 'Entre novamente.' }, 401);
    const { data: role, error: roleError } = await session.rpc('instalei_account_role');
    if (roleError) return reply({ error: 'Não foi possível consultar a conta.' }, 503);
    if (role !== 'tecnico') return reply({ error: 'Disponível para contas de técnico.' }, 403);
    const body = await req.json().catch(() => null);
    if (!uuid.test(body?.plano_id) || !uuid.test(body?.pedido_id))
      return reply({ error: 'Selecione o plano novamente.' }, 400);
    const token = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
    if (!token || !Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET'))
      return reply({ error: 'Pagamento temporariamente indisponível.' }, 503);
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: plan, error: planErr } = await db
      .from('planos')
      .select('id,nome,preco_mensal')
      .eq('id', body.plano_id)
      .eq('ativo', true)
      .maybeSingle();
    if (planErr) throw planErr;
    if (!plan || !(Number(plan.preco_mensal) > 0)) return reply({ error: 'Plano indisponível.' }, 400);
    const id = body.pedido_id;
    const { error: insertErr } = await db.from('pagamentos_assinatura').insert({
      id,
      usuario_id: user.id,
      plano_ofertado_id: plan.id,
      valor: plan.preco_mensal,
      meio_pagamento: 'checkout',
      status: 'pendente',
    });
    if (insertErr && insertErr.code !== '23505') throw insertErr;
    const load = () =>
      db
        .from('pagamentos_assinatura')
        .select('status,valor,checkout_url,created_at')
        .eq('id', id)
        .eq('usuario_id', user.id)
        .eq('plano_ofertado_id', plan.id)
        .maybeSingle();
    const { data: order, error } = await load();
    if (error) throw error;
    if (!order || order.status !== 'pendente') return reply({ error: 'Solicitação indisponível.' }, 409);
    const expires = new Date(Date.parse(order.created_at) + 24 * 3600000);
    if (expires.getTime() <= Date.now())
      return reply({ error: 'A solicitação expirou. Selecione o plano novamente.' }, 409);
    if (order.checkout_url) return reply({ init_point: order.checkout_url });
    const callback = url + '/functions/v1/pagamento-callback?tipo=assinatura';
    const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': id,
      },
      body: JSON.stringify({
        items: [
          {
            id: plan.id,
            title: 'Instalei · ' + plan.nome,
            quantity: 1,
            unit_price: Number(order.valor),
            currency_id: 'BRL',
          },
        ],
        external_reference: 'instalei-plan:' + id,
        notification_url: url + '/functions/v1/mercadopago-webhook?source_news=webhooks',
        back_urls: { success: callback, failure: callback, pending: callback },
        auto_return: 'approved',
        expires: true,
        expiration_date_from: new Date(order.created_at).toISOString(),
        expiration_date_to: expires.toISOString(),
      }),
    });
    if (!response.ok) return reply({ error: 'O provedor não abriu o pagamento. Tente novamente.' }, 503);
    const preference = await response.json();
    const checkout = new URL(preference.init_point);
    if (
      checkout.protocol !== 'https:' ||
      !['www.mercadopago.com.br', 'www.mercadopago.com', 'sandbox.mercadopago.com.br'].includes(
        checkout.hostname,
      )
    )
      throw Error('checkout');
    const save = await db
      .from('pagamentos_assinatura')
      .update({ checkout_url: checkout.href, mercadopago_preference_id: String(preference.id) })
      .eq('id', id)
      .eq('status', 'pendente')
      .is('checkout_url', null);
    if (save.error) throw save.error;
    const saved = await load();
    if (saved.error || !saved.data?.checkout_url) throw Error('preference');
    return reply({ init_point: saved.data.checkout_url });
  } catch {
    return reply({ error: 'Não foi possível iniciar o pagamento.' }, 503);
  }
});
