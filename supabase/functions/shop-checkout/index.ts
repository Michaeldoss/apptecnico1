import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers });
const project = Deno.env.get("SUPABASE_URL")!;
const service = createClient(
  project,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);
const events = new Set([
  "created",
  "pending",
  "released",
  "generated",
  "received",
  "posted",
  "delivered",
  "cancelled",
  "undelivered",
  "paused",
  "suspended",
]);
const labelId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const secret = Deno.env.get("MELHOR_ENVIO_CLIENT_SECRET");
Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.split("/").pop();
  if (path === "status" && req.method === "GET")
    return reply(200, {
      checkout_enabled: false,
      payment_mode: "custody_required",
      tracking_configured: Boolean(secret),
    });
  if (path !== "shipping" || req.method !== "POST")
    return reply(404, { error: "Operação indisponível." });
  if (!secret)
    return reply(503, { error: "Rastreamento ainda não configurado." });
  const sig = req.headers.get("X-ME-Signature") ?? "";
  if (!/^[A-Za-z0-9+/]{43}=$/.test(sig))
    return reply(401, { error: "Assinatura inválida." });
  if (Number(req.headers.get("content-length") ?? 0) > 65536)
    return reply(413, {});
  const raw = await req.arrayBuffer();
  if (raw.byteLength > 65536) return reply(413, {});
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(atob(sig), (c) => c.charCodeAt(0)),
    raw,
  );
  if (!valid) return reply(401, { error: "Assinatura inválida." });
  let message;
  try {
    message = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return reply(400, {});
  }
  const event =
    typeof message?.event === "string" && message.event.startsWith("order.")
      ? message.event.slice(6)
      : "";
  if (!events.has(event)) return reply(200, {});
  const d = message.data;
  if (
    !labelId.test(d?.id ?? "") ||
    (d.tracking != null &&
      (typeof d.tracking !== "string" || d.tracking.length > 100))
  )
    return reply(400, {});
  const time = d.delivered_at;
  if (
    event === "delivered" &&
    (typeof time !== "string" || !Number.isFinite(Date.parse(time)))
  )
    return reply(422, {});
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", raw)),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
  const { data, error } = await service.rpc("store_tracking", {
    p_label: d.id,
    p_event: event,
    p_hash: digest,
    p_code: d.tracking ?? null,
    p_delivered: event === "delivered" ? time : null,
  });
  if (error || !data)
    return reply(503, { error: "Etiqueta ainda não conciliada." });
  return reply(200, { received: true });
});
