import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  addressOf,
  cardBody,
  linesOf,
  paymentState,
  receiveOrder,
  refFor,
  sandboxUrl,
  shopSummary,
  uuid,
} from './checkout.mjs';
import { asaasClient, sandboxConfigured, sandboxRelease } from '../asaas-pix-teste/sandbox.mjs';

const env = (k: string) => Deno.env.get(k) || '';
const project = env('SUPABASE_URL');
const db = createClient(project, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const key = env('ASAAS_SANDBOX_API_KEY'),
  customer = env('ASAAS_SANDBOX_CUSTOMER_ID');
const release = sandboxRelease(key, env('ASAAS_SANDBOX_MAIN_API_KEY'));
const shop = env('ASAAS_MARKET_SANDBOX_SHOP_ID'),
  buyer = env('ASAAS_MARKET_SANDBOX_BUYER_ID');
const hook = env('ASAAS_MARKET_SANDBOX_WEBHOOK_TOKEN');
const cap = [1, 3, 12].includes(Number(env('ASAAS_MARKET_SANDBOX_MAX_INSTALLMENTS')))
  ? Number(env('ASAAS_MARKET_SANDBOX_MAX_INSTALLMENTS'))
  : 1;
const eligible = (b: string, s: string) =>
  uuid(shop) &&
  uuid(buyer) &&
  s === shop &&
  b === buyer &&
  sandboxConfigured(key, customer) &&
  hook.length >= 32;
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
  'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { headers, status });
const table = 'market_checkout_details';
const fields =
  'request_id,buyer_id,shop_id,state,method,total,provider_id,pay_url,max_installments,delivery_state,release_escrows,escrow_until';
async function reconcile(row: any, external = false) {
  if (!row.provider_id || row.state === 'refunded' || (row.state === 'expired' && !external))
    return row.state;
  const escrows = new Map<string, string>();
  const observed = await paymentState(asaasClient(key, customer), row, customer, escrows);
  const until = observed === 'held' ? [...escrows.values()].sort()[0] : row.escrow_until;
  const state =
    row.state === 'expired'
      ? observed === 'pending'
        ? 'expired'
        : observed === 'refunded'
          ? 'refunded'
          : 'review'
      : observed;
  if (state === row.state && until === row.escrow_until) return state;
  // Concurrent events re-read the provider. A slower response must not overwrite a newer result.
  const change = await db
    .from(table)
    .update({ state, escrow_until: until, updated_at: new Date().toISOString() })
    .eq('request_id', row.request_id)
    .eq('state', row.state)
    .select('state')
    .maybeSingle();
  if (change.error) throw Error();
  if (change.data) {
    row.escrow_until = until;
    return change.data.state;
  }
  const latest = await db
    .from(table)
    .select('state,escrow_until,delivery_state')
    .eq('request_id', row.request_id)
    .single();
  if (latest.error) throw Error();
  Object.assign(row, latest.data);
  return latest.data.state;
}
async function webhook(req: Request, input: any) {
  if (hook.length < 32 || req.headers.get('asaas-access-token') !== hook) return reply({}, 401);
  const provider = input?.payment?.checkoutSession || input?.checkout?.id || input?.payment?.id;
  if (typeof provider !== 'string' || provider.length > 100) return reply({});
  const q = await db.from(table).select(fields).eq('provider_id', provider).maybeSingle();
  if (q.error) throw Error();
  if (!q.data) {
    // Provider notification may precede persistence of its session ID.
    const ref = input?.checkout?.externalReference || input?.payment?.externalReference;
    if (typeof ref === 'string' && ref.startsWith('instalei-market-')) {
      const id = ref.slice('instalei-market-'.length);
      if (!uuid(id)) return reply({});
      const match = await db
        .from(table)
        .select(fields)
        .eq('request_id', id)
        .eq('state', 'creating')
        .maybeSingle();
      if (match.error) throw Error();
      if (
        match.data?.method === 'CREDIT_CARD' &&
        eligible(match.data.buyer_id, match.data.shop_id) &&
        uuid(input.checkout?.id) &&
        input.checkout.id === provider
      ) {
        const link = sandboxUrl('https://sandbox.asaas.com/checkoutSession/show?id=' + provider, provider);
        const saved = await db
          .from(table)
          .update({ provider_id: provider, pay_url: link, state: 'pending' })
          .eq('request_id', id)
          .eq('state', 'creating');
        if (saved.error) throw Error();
      }
      return reply({}, 503);
    }
    return reply({});
  }
  if (!eligible(q.data.buyer_id, q.data.shop_id)) return reply({}, 503);
  const state = await reconcile(q.data, true);
  if (
    state === 'pending' &&
    q.data.method === 'CREDIT_CARD' &&
    input.checkout?.id === provider &&
    ['CHECKOUT_CANCELED', 'CHECKOUT_EXPIRED'].includes(input.event)
  ) {
    const result = await db
      .from(table)
      .update({ state: 'expired', updated_at: new Date().toISOString() })
      .eq('request_id', q.data.request_id)
      .eq('state', 'pending');
    if (result.error) throw Error();
  }
  return reply({ received: true });
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply({}, 405);
  if (Number(req.headers.get('content-length')) > 32000) return reply({}, 413);
  try {
    const raw = await req.text();
    if (raw.length > 32000) return reply({}, 413);
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply({}, 400);
    }
    if (new URL(req.url).pathname.endsWith('/webhook')) return await webhook(req, input);
    const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return reply({ error: 'Entre na sua conta.' }, 401);
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (error || !user) return reply({ error: 'Entre novamente.' }, 401);
    const me = user.id;
    if (input.action === 'options')
      return reply({ sandboxShop: release && eligible(me, shop) ? shop : null, maxInstallments: cap });
    if (input.action === 'prepare') {
      const address = addressOf(input.address),
        lines = linesOf(input.lines);
      if (!uuid(input.id)) return reply({ error: 'Revisão inválida.' }, 400);
      const old = await db
        .from('market_checkout_quotes')
        .select('id,buyer_id,lines,address,shops,created_at,confirmed_at')
        .eq('id', input.id)
        .maybeSingle();
      if (old.error) throw Error();
      if (old.data)
        return old.data.buyer_id === me
          ? reply({
              id: old.data.id,
              shops: old.data.shops,
              expires: new Date(Date.parse(old.data.created_at) + 600000).toISOString(),
            })
          : reply({}, 409);
      const count = await db
        .from('market_checkout_quotes')
        .select('id', { count: 'exact', head: true })
        .eq('buyer_id', me)
        .gte('created_at', new Date(Date.now() - 3600000).toISOString());
      if (count.error) throw Error();
      if ((count.count ?? 0) >= 40)
        return reply({ error: 'Limite de revisões atingido. Tente mais tarde.' }, 429);
      const offers = await db
        .from('marketplace_offers')
        .select('id,loja_id,estoque,preco')
        .in(
          'id',
          lines.map((i: any) => i.id),
        );
      if (offers.error) throw Error();
      if (offers.data.some((o) => o.loja_id === me))
        return reply({ error: 'Escolha anúncios de outra loja.' }, 400);
      let rates = [];
      if (Object.values(input.choices || {}).some((v: any) => v?.service != null)) {
        const response = await fetch(project + '/functions/v1/store-freight', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            apikey: env('SUPABASE_ANON_KEY'),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            cep: address.cep,
            items: lines.map((l: any) => ({ id: l.id, quantity: l.quantity })),
          }),
          signal: AbortSignal.timeout(45000),
        });
        if (!response.ok)
          return reply({ error: 'Não foi possível validar o frete. Consulte a entrega novamente.' }, 409);
        rates = (await response.json()).quotes || [];
      }
      const shops = shopSummary(
        lines,
        offers.data,
        input.choices,
        rates,
        (s: string) => !!release && eligible(me, s),
      );
      for (const s of Object.values(shops) as any[]) s.maxInstallments = s.method === 'CREDIT_CARD' ? cap : 1;
      const save = await db
        .from('market_checkout_quotes')
        .insert({ id: input.id, buyer_id: me, lines, address, shops });
      if (save.error) return reply({ error: 'Revisão não confirmada. Tente novamente.' }, 409);
      return reply({ id: input.id, shops, expires: new Date(Date.now() + 600000).toISOString() });
    }
    if (!['pay', 'status', 'delivery'].includes(input.action) || !uuid(input.id)) return reply({}, 400);
    const lookup = await db
      .from(table)
      .select(fields)
      .eq('request_id', input.id)
      .eq('buyer_id', me)
      .maybeSingle();
    if (lookup.error) throw Error();
    const row = lookup.data;
    if (!row || !eligible(me, row.shop_id) || row.method === 'NONE')
      return reply({ error: 'Cobrança indisponível para este pedido.' }, 409);
    const api = asaasClient(key, customer);
    if (input.action === 'pay' && row.state === 'ready') {
      if (!release)
        return reply({ error: 'Configure a conta principal de teste para liberar a garantia.' }, 409);
      const claim = await db.rpc('market_checkout_claim', { p_request: row.request_id, p_buyer: me });
      if (claim.error?.code === 'PST01')
        return reply({ error: 'Estoque insuficiente. Revise a quantidade ou escolha outro anúncio.' }, 409);
      if (claim.error || !claim.data)
        return reply({ error: 'Consulte a situação do pedido antes de continuar.' }, 409);
      // On an ambiguous POST the claim stays in reconciliation. Never repeat a charge automatically.
      let providerId,
        link = null;
      if (row.method === 'PIX') {
        const p = await api('/payments', {
          customer,
          billingType: 'PIX',
          value: row.total,
          externalReference: refFor(row.request_id),
          description: 'Pedido de teste Instalei',
          dueDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        });
        if (!/^pay_[a-zA-Z0-9_-]+$/.test(p.id) || p.externalReference !== refFor(row.request_id))
          throw Error();
        providerId = p.id;
      } else {
        const p = await api('/checkouts', cardBody(row, 'https://instalei-doss.vercel.app'));
        if (!uuid(p.id)) throw Error();
        link = sandboxUrl(p.link || 'https://sandbox.asaas.com/checkoutSession/show?id=' + p.id, p.id);
        if (!link) throw Error();
        providerId = p.id;
      }
      const save = await db
        .from(table)
        .update({
          state: 'pending',
          provider_id: providerId,
          pay_url: link,
          updated_at: new Date().toISOString(),
        })
        .eq('request_id', row.request_id)
        .eq('state', 'creating')
        .select(fields)
        .single();
      if (save.error) throw Error();
      Object.assign(row, save.data);
    }
    if (row.state === 'creating' && row.method === 'PIX') {
      const list = await api(
        '/payments?externalReference=' + encodeURIComponent(refFor(row.request_id)) + '&limit=2',
      );
      const p = list.data?.[0];
      if (
        list.data?.length === 1 &&
        !list.hasMore &&
        /^pay_[a-zA-Z0-9_-]+$/.test(p.id) &&
        p.customer === customer &&
        p.billingType === 'PIX' &&
        p.value === row.total
      ) {
        const save = await db
          .from(table)
          .update({ provider_id: p.id, state: 'pending' })
          .eq('request_id', row.request_id)
          .eq('state', 'creating')
          .select(fields)
          .maybeSingle();
        if (save.error) throw Error();
        if (save.data) Object.assign(row, save.data);
      }
    }
    if (input.action === 'delivery') {
      if (input.result === 'complete' && !release)
        return reply({ error: 'Configure a conta principal de teste antes de confirmar a entrega.' }, 409);
      await receiveOrder(
        api,
        row,
        customer,
        input.result,
        async (result: string, escrows: string[]) => {
          const claim = await db.rpc('market_checkout_delivery', {
            p_request: row.request_id,
            p_buyer: me,
            p_result: result,
            p_escrows: escrows,
          });
          if (claim.error) throw Error();
          return claim.data === true;
        },
        release,
      );
      const latest = await db.from(table).select(fields).eq('request_id', row.request_id).single();
      if (latest.error) throw Error();
      Object.assign(row, latest.data);
      if (row.delivery_state !== input.result)
        return reply({ error: 'Confira a situação atual da entrega.' }, 409);
    }
    const state = await reconcile(row);
    let pix = null;
    if (state === 'pending' && row.method === 'PIX') {
      const qr = await api('/payments/' + row.provider_id + '/pixQrCode');
      if (
        typeof qr.payload === 'string' &&
        qr.payload.length <= 4000 &&
        typeof qr.encodedImage === 'string' &&
        qr.encodedImage.length <= 500000 &&
        /^[a-zA-Z0-9+/=]+$/.test(qr.encodedImage)
      )
        pix = { code: qr.payload, image: qr.encodedImage };
    }
    return reply({
      state,
      delivery: row.delivery_state,
      escrowUntil: row.escrow_until,
      pix,
      link: state === 'pending' && row.pay_url ? sandboxUrl(row.pay_url, row.provider_id) : null,
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    return reply(
      {
        error: /^(Confira |Selecione |Preço ou estoque |O frete mudou|Pagamento indisponível)/.test(m)
          ? m
          : 'Não foi possível confirmar a operação. Consulte o pedido antes de tentar novamente.',
      },
      409,
    );
  }
});
