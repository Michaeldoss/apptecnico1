// Only the server knows these credentials. Never accept a URL, key or wallet from a client.
const isKey = (key) => typeof key === 'string' && /^\$aact_hmlg_\S+$/.test(key);
const isCustomer = (id) => typeof id === 'string' && /^cus_[A-Za-z0-9_-]{1,100}$/.test(id);
const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const validId = (id) => typeof id === 'string' && idPattern.test(id);
const distinctKeys = (key, mainKey) => isKey(key) && isKey(mainKey) && key !== mainKey;

export function sandboxConfigured(key, customer) {
  return isKey(key) && isCustomer(customer);
}

export function configurationIssues({ key, mainKey, customer, account }) {
  const missing = [];
  if (!isKey(key)) missing.push('Chave de teste da subconta do técnico');
  if (!isKey(mainKey) || mainKey === key) missing.push('Chave de teste própria da conta principal');
  if (!validId(account)) missing.push('Identificador da subconta do técnico');
  if (!isCustomer(customer)) missing.push('Identificador do cliente fictício');
  return missing;
}

async function request(key, path, body, send) {
  const response = await send('https://api-sandbox.asaas.com/v3' + path, {
    method: body === undefined ? 'GET' : 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(9000),
    headers: {
      accept: 'application/json',
      'User-Agent': 'Instalei-Piloto/1.0',
      access_token: key,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const err = new Error(
      response.status === 401 || response.status === 403
        ? 'O Asaas recusou as credenciais ou permissões de teste.'
        : response.status === 400
          ? 'O Asaas recusou a operação. Confira a divisão, a garantia e o saldo para estorno.'
          : 'O Asaas não confirmou a operação. Consulte novamente.',
    );
    err.httpStatus = response.status;
    throw err;
  }
  return response.status === 204 ? {} : response.json();
}

export function asaasClient(key, customer, send = fetch) {
  if (!sandboxConfigured(key, customer)) throw Error('Configure a subconta e o cliente de teste.');
  return async (path, body) => {
    if (!/^\/(payments|sandbox\/payment|checkouts)(?:[/?]|$)/.test(path) || /\.\.|[\\#]/.test(path))
      throw Error('Operação fora do escopo da subconta.');
    return request(key, path, body, send);
  };
}

// Neither caller can supply an arbitrary path or payload to the main account.
export function sandboxRelease(key, mainKey, send = fetch) {
  if (!distinctKeys(key, mainKey)) return null;
  return async (escrowId) => {
    if (!validId(escrowId)) throw Error('Garantia de teste inválida.');
    return request(mainKey, '/escrow/' + escrowId + '/finish', {}, send);
  };
}

async function wallet(key, send) {
  const result = await request(key, '/wallets/', undefined, send);
  if (
    !Array.isArray(result.data) ||
    result.data.length !== 1 ||
    result.hasMore ||
    !validId(result.data[0]?.id)
  )
    throw Error('O Asaas não confirmou uma carteira única de teste.');
  return result.data[0].id;
}

// For reconciliation we still need to read old payments if Escrow gets disabled.
export async function verifySandbox(config, preflight, send = fetch) {
  const { key, mainKey, customer, account } = config;
  if (configurationIssues(config).length) throw Error('Configuração de teste incompleta.');
  const mainWallet = wallet(mainKey, send);
  if (!preflight) return { walletId: await mainWallet };
  const path = '/accounts/' + account;
  const [walletId, issuerWallet, issuer, escrow, payer] = await Promise.all([
    mainWallet,
    wallet(key, send),
    request(mainKey, path, undefined, send),
    request(mainKey, path + '/escrow', undefined, send),
    request(key, '/customers/' + customer, undefined, send),
  ]);
  if (issuer.id !== account || issuer.walletId !== issuerWallet || walletId === issuerWallet)
    throw Error('O Asaas não confirmou o vínculo entre a conta principal e a subconta.');
  if (payer.id !== customer || payer.deleted !== false)
    throw Error('O Asaas não confirmou o cliente fictício da subconta.');
  if (
    escrow.enabled !== true ||
    !Number.isInteger(escrow.daysToExpire) ||
    escrow.daysToExpire < 1 ||
    escrow.daysToExpire > 45
  )
    throw Error('O Asaas não confirmou a garantia ativa com prazo de 1 a 45 dias.');
  return { walletId, days: escrow.daysToExpire };
}
