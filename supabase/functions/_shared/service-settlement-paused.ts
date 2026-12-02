export function serviceSettlementPaused(req: Request) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
  };
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  return Response.json(
    {
      code: 'SERVICE_SETTLEMENT_UNAVAILABLE',
      error: 'Cobrança e repasse de serviços aguardam a integração de pagamento protegido.',
    },
    { status: req.method === 'POST' ? 409 : 405, headers },
  );
}
