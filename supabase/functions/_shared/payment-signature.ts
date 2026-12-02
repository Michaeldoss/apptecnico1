// Mercado Pago signs the query data.id, request ID and timestamp. The event body is checked separately.
export async function validPaymentSignature(req: Request, payment: string, secret: string): Promise<boolean> {
  const id = new URL(req.url).searchParams.get('data.id');
  const requestId = req.headers.get('x-request-id');
  const header = req.headers.get('x-signature') || '';
  const fields = new URLSearchParams(
    header
      .split(',')
      .map((s) => s.trim())
      .join('&'),
  );
  const timestamp = fields.get('ts') || '',
    signature = fields.get('v1') || '';
  if (
    id !== payment ||
    !/^\d{1,24}$/.test(payment) ||
    !requestId ||
    !/^\d{1,16}$/.test(timestamp) ||
    !/^[a-f0-9]{64}$/i.test(signature)
  )
    return false;
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encode.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const digest = Uint8Array.from(signature.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify(
    'HMAC',
    key,
    digest,
    encode.encode('id:' + id + ';request-id:' + requestId + ';ts:' + timestamp + ';'),
  );
}
