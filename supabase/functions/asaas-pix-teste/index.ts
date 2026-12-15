import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { runPilot, scenarios, demoPercent } from './pilot.mjs';
import { asaasClient, configurationIssues, sandboxRelease, verifySandbox } from './sandbox.mjs';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  const token = req.headers.get('Authorization');
  if (!token?.startsWith('Bearer ')) return reply(401, { error: 'Entre com a conta administrativa.' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const client = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: token } },
    auth: { persistSession: false },
  });
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser(token.slice(7));
  if (authError || !user) return reply(401, { error: 'Sessão expirada.' });
  const role = await client.rpc('instalei_account_role');
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  if (role.data !== 'admin') {
    const operator = await db
      .from('pix_asaas_operadores')
      .select('usuario_id')
      .eq('usuario_id', user.id)
      .maybeSingle();
    if (operator.error || !operator.data)
      return reply(403, { error: 'Teste restrito aos operadores do piloto.' });
  }
  let input;
  try {
    input = await req.json();
  } catch {
    return reply(400, { error: 'Requisição inválida.' });
  }
  const config = {
    key: Deno.env.get('ASAAS_SANDBOX_API_KEY'),
    mainKey: Deno.env.get('ASAAS_SANDBOX_MAIN_API_KEY'),
    account: Deno.env.get('ASAAS_SANDBOX_ACCOUNT_ID'),
    customer: Deno.env.get('ASAAS_SANDBOX_CUSTOMER_ID'),
  };
  const { key, mainKey, customer } = config;
  const missing = configurationIssues(config);
  const configured = missing.length === 0;
  if (input?.action === 'status')
    return reply(200, { environment: 'sandbox', configured, missing, demoPercent });
  if (!configured) return reply(409, { error: 'Complete a configuração de teste do Asaas.' });
  if (input?.action === 'verificar') {
    try {
      const { days } = await verifySandbox(config, true);
      return reply(200, { days, demoPercent });
    } catch (e) {
      return reply(409, {
        error:
          e instanceof Error && e.message.startsWith('O Asaas ')
            ? e.message
            : 'Não foi possível verificar as contas de teste. Confira as permissões e tente novamente.',
      });
    }
  }
  const action = input?.action,
    scenario = input?.scenario;
  if (
    typeof scenario !== 'string' ||
    !Object.hasOwn(scenarios, scenario) ||
    !['consultar', 'criar', 'pagar', 'estornar', 'confirmar_estorno', 'liberar'].includes(action)
  )
    return reply(400, { error: 'Teste inválido.' });
  try {
    const { walletId } = await verifySandbox(config, action === 'criar' || action === 'pagar');
    if (action === 'criar') {
      const init = await db
        .from('pix_asaas_testes')
        .upsert(
          { admin_id: user.id, cenario: scenario },
          { onConflict: 'admin_id,cenario', ignoreDuplicates: true },
        );
      if (init.error) throw Error('Não foi possível reservar o teste.');
    }
    const row = await db
      .from('pix_asaas_testes')
      .select('id')
      .eq('admin_id', user.id)
      .eq('cenario', scenario)
      .maybeSingle();
    if (row.error) throw Error('Não foi possível consultar o teste.');
    if (!row.data)
      return reply(200, {
        stage: 'novo',
        next: 'criar',
        message: 'Pronto para gerar a cobrança de R$ 620 no sandbox.',
      });
    const id = row.data.id;
    const ops = await db.from('pix_asaas_operacoes').select('operacao').eq('teste_id', id);
    if (ops.error) throw Error('Não foi possível consultar as operações do teste.');
    const result = await runPilot(
      {
        api: asaasClient(key, customer),
        release: sandboxRelease(key, mainKey),
        walletId,
        customer,
        id,
        scenario,
        issued: new Set(ops.data.map((r) => r.operacao)),
        today: new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()),
        claim: async (op: string) => {
          const r = await db.from('pix_asaas_operacoes').insert({ teste_id: id, operacao: op });
          if (r.error?.code === '23505') return false;
          if (r.error) throw Error('Não foi possível registrar a operação de teste.');
          return true;
        },
        reject: async (op: string) => {
          const r = await db.from('pix_asaas_operacoes').delete().eq('teste_id', id).eq('operacao', op);
          if (r.error) throw Error('A recusa do provedor exige conciliação.');
        },
      },
      action === 'consultar' ? undefined : action,
    );
    const output = { ...result };
    for (const field of ['splitId', 'escrowId', 'payment']) Reflect.deleteProperty(output, field);
    return reply(200, output);
  } catch (e) {
    // Never relay raw response bodies, customer data, request headers or HTTP client errors.
    const message =
      e instanceof Error && /^(O Asaas |Não foi possível |A recusa )/.test(e.message)
        ? e.message
        : 'Resposta não confirmada. Consulte a situação do teste antes de repetir.';
    return reply(503, { error: message });
  }
});
