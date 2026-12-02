import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const clientId = Deno.env.get("MELHOR_ENVIO_CLIENT_ID");
const secret = Deno.env.get("MELHOR_ENVIO_CLIENT_SECRET");
const origin = "https://melhorenvio.com.br";
const callback = "https://instalei-doss.vercel.app/loja/frete";
const agent = "Instalei (comercial@dossgroup.com.br)";
export const configured = Boolean(clientId && secret);
type DB = SupabaseClient;
const legacy = (shop: string) =>
  Deno.env.get("MELHOR_ENVIO_COTACAO_" + shop.replace(/-/g, "").toUpperCase());
async function auth(
  db: DB,
  shop: string,
  action: string,
  data: Record<string, unknown> = {},
) {
  const r = await db.rpc("store_freight_auth", {
    p_shop: shop,
    p_action: action,
    p_data: data,
  });
  if (r.error) throw Error("Não foi possível acessar a conexão da loja.");
  return r.data;
}
async function hash(s: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(s),
  );
  return Array.from(new Uint8Array(bytes), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
class ProviderError extends Error {
  constructor(public invalid: boolean) {
    super("O Melhor Envio não confirmou a autorização.");
  }
}
async function exchange(grant: Record<string, string>) {
  if (!configured)
    throw Error(
      "A ativação do aplicativo do Instalei no Melhor Envio está pendente.",
    );
  const res = await fetch(origin + "/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": agent,
    },
    body: JSON.stringify({
      ...grant,
      client_id: clientId,
      client_secret: secret,
      redirect_uri: callback,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new ProviderError(error?.error === "invalid_grant");
  }
  const t = await res.json();
  if (
    typeof t.access_token !== "string" ||
    typeof t.refresh_token !== "string" ||
    !(Number(t.expires_in) > 0)
  )
    throw Error("Autorização incompleta.");
  return {
    tokens: { access: t.access_token, refresh: t.refresh_token },
    expires: new Date(Date.now() + Number(t.expires_in) * 1000).toISOString(),
  };
}
export async function sellerAction(
  db: DB,
  shop: string,
  action: string,
  input: { state?: string; code?: string },
) {
  const { data, error } = await db
    .from("lojas")
    .select("id")
    .eq("id", shop)
    .eq("ativo", true)
    .maybeSingle();
  if (error || !data)
    throw Error("Entre como lojista para gerenciar esta conexão.");
  if (action === "status") {
    const s = await auth(db, shop, "status");
    return {
      ...s,
      configured,
      connected: s.connected || (!s.disabled && !s.reconnect && !!legacy(shop)),
    };
  }
  if (action === "disconnect") {
    await auth(db, shop, "disconnect");
    return { ok: true };
  }
  if (!configured)
    throw Error(
      "A ativação do aplicativo do Instalei no Melhor Envio está pendente.",
    );
  if (action === "connect") {
    const state = crypto.randomUUID();
    await auth(db, shop, "start", { hash: await hash(state) });
    const params = new URLSearchParams({
      client_id: clientId!,
      redirect_uri: callback,
      response_type: "code",
      scope: "shipping-calculate",
      state,
    });
    return { url: origin + "/oauth/authorize?" + params };
  }
  if (action === "finish") {
    if (
      typeof input.state !== "string" ||
      input.state.length !== 36 ||
      typeof input.code !== "string" ||
      !input.code ||
      input.code.length > 8000
    )
      throw Error("Autorização inválida.");
    const { version } = await auth(db, shop, "consume", {
      hash: await hash(input.state),
    });
    const t = await exchange({
      grant_type: "authorization_code",
      code: input.code,
    });
    const saved = await auth(db, shop, "save", { ...t, version });
    if (saved.conflict)
      throw Error("Outra conexão foi iniciada. Conecte a conta novamente.");
    return { ok: true };
  }
  throw Error("Operação desconhecida.");
}

export async function quoteWithAccount(
  db: DB,
  shop: string,
  request: (token: string) => Promise<Response>,
) {
  const current = await auth(db, shop, "read");
  if (!current?.access) {
    const token = !current?.disabled && !current?.reconnect && legacy(shop);
    if (!token)
      throw Error("Esta loja precisa conectar sua conta do Melhor Envio.");
    return request(token);
  }
  if (Date.parse(current.expires) > Date.now() + 60000) {
    const res = await request(current.access);
    if (res.status !== 401) return res;
  }
  const claim = await auth(db, shop, "claim", { version: current.version });
  if (!claim.refresh) {
    const newer = await auth(db, shop, "read");
    if (newer?.access && newer.version !== current.version)
      return request(newer.access);
    throw Error(
      "A conexão de frete está sendo atualizada. Tente novamente em instantes.",
    );
  }
  try {
    const updated = await exchange({
      grant_type: "refresh_token",
      refresh_token: claim.refresh,
    });
    const saved = await auth(db, shop, "save", {
      ...updated,
      version: current.version,
    });
    if (saved.conflict)
      throw Error("A conexão da loja mudou. Atualize a cotação.");
    return request(updated.tokens.access);
  } catch (err) {
    if (err instanceof ProviderError && err.invalid)
      await auth(db, shop, "invalid", { version: current.version });
    throw err;
  }
}
