import { configured, sellerAction, quoteWithAccount } from "./oauth.ts";
import type { Pack } from "./packing.ts";
import { orderPacking, carrierPayload, type Carton } from "./order-packing.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const project = Deno.env.get("SUPABASE_URL")!;
const db = createClient(project, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fields =
  "id,nome,loja_id,preco,retirada_local,peso_kg,largura_cm,altura_cm,comprimento_cm,caixas_por_quantidade,lojas!produtos_loja_id_fkey!inner(id,nome_empresa,cep,cep_postagem,caixa_padrao_frete,caixas_frete,usar_caixas_frete)";
type Group = { id: string; shop: string; pickup: boolean; origin: string; box: Carton | Partial<Carton>[] | null; useCartons: boolean; products: Pack[] };
type Rate = {
  id: number;
  name: string;
  company: { name: string };
  custom_price: string | number;
  custom_delivery_time: number;
  packages?: unknown[];
  error?: string;
};
function numberValue(v: unknown) {
  if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return NaN;
  return Number(v);
}
async function estimate(group: Group, destination: string) {
  const result = { shop: group.shop, shopId: group.id };
  let parcels: ReturnType<typeof orderPacking> = null;
  let packing: { parcels?: ReturnType<typeof orderPacking> } = {};
  try {
    parcels = orderPacking(group.products, group.box, group.useCartons);
    if (parcels) packing = { parcels };
    if (!/^\d{8}$/.test(group.origin))
      return { ...result, ...packing, message: "A loja precisa completar o CEP de postagem." };
    const packages = carrierPayload(group.products, parcels);
    const response = await quoteWithAccount(db, group.id, (token) =>
      fetch("https://melhorenvio.com.br/api/v2/me/shipment/calculate", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "Instalei (comercial@dossgroup.com.br)",
        },
        body: JSON.stringify({
          from: { postal_code: group.origin },
          to: { postal_code: destination },
          ...packages,
        }),
        signal: AbortSignal.timeout(10000),
      }),
    );
    if (!response.ok)
      return {
        ...result, ...packing,
        message:
          response.status === 422
            ? "O Melhor Envio não aceitou os dados desta cotação. Confira o CEP e a embalagem."
            : "O Melhor Envio está indisponível para esta loja. Tente novamente em alguns minutos.",
      };
    const rates = await response.json();
    if (!Array.isArray(rates)) throw Error();
    const options = rates
      .filter(
        (r: Rate) =>
          r && !r.error &&
          (!parcels || !Array.isArray(r.packages) || !r.packages.length || r.packages.length === parcels.length) &&
          typeof r.name === "string" &&
          typeof r.company?.name === "string" &&
          Number.isFinite(numberValue(r.custom_price)) &&
          numberValue(r.custom_price) >= 0 &&
          Number.isInteger(numberValue(r.custom_delivery_time)) &&
          numberValue(r.custom_delivery_time) >= 0,
      )
      .map((r: Rate) => ({
        service: r.company.name + " · " + r.name,
        price: numberValue(r.custom_price),
        days: numberValue(r.custom_delivery_time),
        volumeCount: Array.isArray(r.packages) && r.packages.length ? r.packages.length : parcels?.length,
      }))
      .sort((a, b) => a.price - b.price);
    return options.length
      ? { ...result, ...packing, options, estimated: !parcels }
      : {
          ...result, ...packing,
          message: "Nenhum serviço disponível para este CEP e esta embalagem.",
        };
  } catch (error) {
    const message =
      error instanceof Error &&
      /^(Esta loja|A loja|A conexão|O Melhor Envio|A ativação)/.test(
        error.message,
      )
        ? error.message
        : "Não foi possível consultar as transportadoras. Tente novamente.";
    return { ...result, ...packing, message };
  }
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method === "GET" && new URL(req.url).pathname.endsWith("/status"))
    return reply({ configured });
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  const token = (req.headers.get("Authorization") ?? "").match(
    /^Bearer (\S+)$/i,
  )?.[1];
  if (!token) return reply({ error: "Entre para consultar o frete." }, 401);
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user)
    return reply({ error: "Entre novamente na sua conta." }, 401);
  let input;
  try {
    input = await req.json();
  } catch {
    return reply({ error: "Solicitação inválida." }, 400);
  }
  if (typeof input?.action === "string") {
    try {
      return reply(await sellerAction(db, auth.user.id, input.action, input));
    } catch (e) {
      return reply(
        {
          error:
            e instanceof Error
              ? e.message
              : "Não foi possível concluir a autorização.",
        },
        400,
      );
    }
  }
  const destination = input?.cep,
    items = input?.items;
  if (
    typeof destination !== "string" ||
    !/^\d{8}$/.test(destination) ||
    !Array.isArray(items) ||
    !items.length ||
    items.length > 50
  )
    return reply({ error: "Confira o CEP e os produtos." }, 400);
  const quantities = new Map<string, number>();
  for (const item of items) {
    if (
      typeof item?.id !== "string" ||
      !uuid.test(item.id) ||
      quantities.has(item.id.toLowerCase()) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 999
    )
      return reply({ error: "Confira os produtos e quantidades." }, 400);
    quantities.set(item.id.toLowerCase(), item.quantity);
  }
  const { data, error } = await db
    .from("produtos")
    .select(fields)
    .eq("ativo", true)
    .eq("lojas.ativo", true)
    .in("id", [...quantities.keys()]);
  if (error)
    return reply({ error: "Não foi possível consultar os produtos." }, 503);
  if (data.length !== quantities.size)
    return reply(
      {
        error:
          "Um item deixou de estar disponível. Atualize a lista de produtos.",
      },
      409,
    );
  const groups = new Map<string, Group>();
  for (const p of data) {
    const shop = p.lojas as unknown as {
      id: string;
      nome_empresa: string;
      cep: string | null;
      cep_postagem: string | null;
      caixa_padrao_frete: Carton | null;
      caixas_frete: Partial<Carton>[] | null;
      usar_caixas_frete: boolean;
    };
    let group = groups.get(shop.id);
    if (!group) {
      group = {
        id: shop.id,
        shop: shop.nome_empresa,
        pickup: true,
        origin: (shop.cep_postagem || shop.cep || "").replace(/[-\s]/g, ""),
        useCartons: shop.usar_caixas_frete !== false,
        box: shop.caixas_frete ?? shop.caixa_padrao_frete,
        products: [],
      };
      groups.set(shop.id, group);
    }
    group.pickup = group.pickup && p.retirada_local === true;
    group.products.push({
      id: p.id,
      name: p.nome,
      boxes: p.caixas_por_quantidade ?? [],
      width: p.largura_cm,
      height: p.altura_cm,
      length: p.comprimento_cm,
      weight: p.peso_kg,
      insurance_value: p.preco,
      quantity: quantities.get(p.id)!,
    });
  }
  const list = Array.from(groups.values());
  const quotes = [];
  for (let i = 0; i < list.length; i += 4)
    quotes.push(
      ...(await Promise.all(
        list.slice(i, i + 4).map(async group => {
          const quote = await estimate(group, destination);
          if (!group.pickup) return quote;
          const options = 'options' in quote ? quote.options ?? [] : [];
          return {...quote, options: [...options, {service: 'Retirada na loja', price: 0, days: null}]};
        }),
      )),
    );
  return reply({ quotes });
});
