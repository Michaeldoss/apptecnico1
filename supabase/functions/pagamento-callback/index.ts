Deno.serve((req) => {
  if (req.method !== 'GET') return new Response(null, { status: 405 });
  const tipo = new URL(req.url).searchParams.get('tipo');
  const page =
    tipo === 'assinatura'
      ? '/tecnico/planos'
      : tipo === 'carteira'
        ? '/cliente/carteira'
        : '/cliente/pagamentos';
  return Response.redirect(
    new URL(page, Deno.env.get('FRONTEND_URL') || 'https://instalei-doss.vercel.app').href,
    302,
  );
});
