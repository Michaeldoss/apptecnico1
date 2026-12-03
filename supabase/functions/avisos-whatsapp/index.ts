import { makeHandler } from './handler.mjs';

const env = (name: string) => Deno.env.get(name) || '';
const config = {
  number: env('INST_AWA_NUMERO'), id: env('INST_AWA_PHONE_ID'), token: env('INST_AWA_TOKEN'),
  secret: env('INST_AWA_APP_SECRET'), verify: env('INST_AWA_VERIFY_TOKEN'),
  template: env('INST_AWA_TEMPLATE'), version: env('INST_AWA_GRAPH_VERSION') || 'v25.0',
};
const service = env('SUPABASE_SERVICE_ROLE_KEY');
const api = env('SUPABASE_URL') + '/rest/v1/rpc/';
const handler = makeHandler(config, async (name: string, args: Record<string,unknown>) => {
  const r = await fetch(api + name, {method:'POST',
    headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify(args)});
  if (!r.ok) throw new Error('Falha na operação de avisos');
  const text=await r.text();
  return text ? JSON.parse(text) : null;
});
Deno.serve(async (req) => {
  try { return await handler(req); }
  catch { return new Response(null,{status:503}); }
});
