import FormAutofill from '@/components/address/FormAutofill';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import StoreCarton from "@/components/commerce/StoreCarton";
import { ArrowUpRight, Boxes, ExternalLink, MapPin, Ruler, Truck } from "lucide-react";
import StoreLayout from "@/components/layout/StoreLayout";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type Status = { configured: boolean; connected: boolean; reconnect: boolean };
async function account<T>(
  action: string,
  params: Record<string, string> = {},
): Promise<T> {
  const { data, error } = await supabase.functions.invoke("store-freight", {
    body: { action, ...params },
  });
  if (error) {
    let message = "Não foi possível acessar o Melhor Envio.";
    try {
      message = (await error.context.json()).error || message;
    } catch {}
    throw Error(message);
  }
  return data;
}
export default function StoreShipping() {
  const { user } = useAuth();
  const status = useQuery({
    queryKey: ["freight-connection", user?.id],
    enabled: !!user,
    queryFn: () => account<Status>("status"),
  });
  const profile = useQuery({
    queryKey: ["shipping-origin", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lojas")
        .select("cep,cep_postagem,caixa_padrao_frete,caixas_frete,usar_caixas_frete")
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      if (!data) throw new Error("Cadastro da loja indisponível.");
      return data;
    },
  });
  const [notice, setNotice] = useState(""),
    [saving, setSaving] = useState(false),
    [originNotice, setOriginNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current || !user) return;
    const p = new URLSearchParams(window.location.search);
    if (!p.has("code") && !p.has("error")) return;
    handled.current = true;
    history.replaceState(history.state, "", window.location.pathname);
    if (p.has("error")) {
      setNotice(
        "Autorização cancelada. Você pode conectar sua conta quando quiser.",
      );
      return;
    }
    setBusy(true);
    account("finish", {
      code: p.get("code") ?? "",
      state: p.get("state") ?? "",
    })
      .then(async () => {
        await status.refetch();
        setNotice("Conta da loja conectada ao Melhor Envio.");
      })
      .catch((e) => setNotice(e.message))
      .finally(() => setBusy(false));
  }, [user, status.refetch]);
  async function connect() {
    setBusy(true);
    setNotice("");
    try {
      const r = await account<{ url: string }>("connect");
      const to = new URL(r.url);
      if (
        to.origin !== "https://melhorenvio.com.br" ||
        to.pathname !== "/oauth/authorize"
      )
        throw Error("Endereço de autorização inválido.");
      window.location.assign(to.href);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Falha na conexão.");
      setBusy(false);
    }
  }
  async function disconnect() {
    if (
      !window.confirm(
        "Desconectar esta conta do Instalei? As cotações desta loja serão pausadas.",
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      await account("disconnect");
      await status.refetch();
      setNotice("Conta desconectada do Instalei.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Falha ao desconectar.");
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || saving) return;
    const cep = String(
      new FormData(e.currentTarget).get("origem") ?? "",
    ).replace(/[-\s]/g, "");
    if (cep && !/^\d{8}$/.test(cep)) {
      setOriginNotice("Confira os oito dígitos do CEP.");
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from("lojas")
        .update({ cep_postagem: cep || null })
        .eq("id", user.id)
        .select("id")
        .single();
      if (error) throw error;
      await profile.refetch();
      setOriginNotice("Origem de postagem salva.");
    } catch {
      setOriginNotice("Não foi possível salvar o CEP.");
    } finally {
      setSaving(false);
    }
  }
  const integration = status.data;
  const statusLabel = integration?.connected ? "Conectado" : integration?.reconnect
    ? "Renovar conexão" : integration?.configured ? "Não conectado" : "Aguardando ativação";
  return (
    <StoreLayout title="Frete e entrega"
      subtitle="Defina de onde saem os pedidos, como embalar as peças e quem calcula o frete."
      action={<nav aria-label="Nesta página" className="ship-jumps">
        <a href="#postagem"><MapPin size={16} aria-hidden="true" />Origem da postagem</a>
        <a href="#embalagens"><Boxes size={16} aria-hidden="true" />Embalagens</a>
      </nav>}>
      <div className="ship-layout">
        <div className="ship-main">
          <section id="postagem" className="ship-panel">
            <header className="ship-title">
              <span className="ship-icon ship-icon-blue"><MapPin aria-hidden="true" /></span>
              <div><h2>Origem da postagem</h2><p>Use o CEP de onde a transportadora retira seus pedidos.</p></div>
            </header>
            {profile.isPending ? <p role="status">Carregando endereço…</p> : profile.isError ? (
              <button className="ux-secondary" onClick={() => void profile.refetch()}>Tentar carregar endereço</button>
            ) : <form className="ship-origin" onSubmit={save}>
              <label htmlFor="ship-postcode">CEP de postagem</label>
              <div className="ship-origin-row">
                <input id="ship-postcode" name="origem" autoComplete="postal-code"
                  placeholder={profile.data.cep || "00000-000"} maxLength={9} pattern="[0-9]{5}-?[0-9]{3}"
                  inputMode="numeric" defaultValue={profile.data.cep_postagem ?? ""}/>
                <button className="ux-primary" disabled={saving}>{saving ? "Salvando…" : "Salvar CEP"}</button>
              </div>
              <FormAutofill cep="origem" address={false}/>
              {profile.data.cep && <p>CEP do cadastro usado quando o campo fica em branco: {profile.data.cep}.</p>}
              {originNotice && <p role="status">{originNotice}</p>}
            </form>}
          </section>
          <div id="embalagens">
            {user && profile.data ? <StoreCarton key={user.id} shop={user.id} initial={profile.data.caixas_frete}
              legacy={profile.data.caixa_padrao_frete} useCartons={profile.data.usar_caixas_frete}
              reload={profile.refetch}/>
              : <section className="ship-panel"><h2>Embalagens</h2>{profile.isError
                ? <button className="ux-secondary" onClick={() => void profile.refetch()}>Tentar carregar embalagens</button>
                : <p role="status">Carregando embalagens…</p>}</section>}
          </div>
        </div>
        <aside className="ship-side" aria-label="Serviços de frete">
          <section className="ship-panel ship-integration">
            <div className="ship-service-head">
              <span className="ship-icon ship-icon-amber"><Truck aria-hidden="true" /></span>
              {integration && <span className="ship-status" data-connected={integration.connected}>{statusLabel}</span>}
            </div>
            <h2>Melhor Envio</h2>
            {status.isPending ? <p role="status">Consultando conexão…</p> : status.isError ? (
              <button className="ux-secondary" onClick={() => void status.refetch()}>Tentar carregar conexão</button>
            ) : integration && <>
              <p>{integration.connected ? "Sua conta está conectada para consultar preços e prazos."
                : !integration.configured ? "A conexão estará disponível quando o aplicativo do Instalei for ativado no Melhor Envio."
                : integration.reconnect ? "Renove a autorização para voltar a consultar preços e prazos."
                : "Conecte a conta que sua loja usa para consultar preços e prazos."}</p>
              <button className="ux-secondary" disabled={busy || !integration.configured} onClick={connect}>
                {busy ? "Aguarde…" : integration.connected || integration.reconnect ? "Reconectar Melhor Envio" : "Conectar Melhor Envio"}
                <ExternalLink size={15} aria-hidden="true"/>
              </button>
              {(integration.connected || integration.reconnect) &&
                <button className="ux-link" disabled={busy} onClick={disconnect}>Desconectar conta</button>}
            </>}
            {notice && <p role="status">{notice}</p>}
          </section>
          <Link className="ship-catalog-link" to="/loja/products">
            <span className="ship-icon"><Ruler aria-hidden="true"/></span>
            <span><strong>Medidas das peças</strong><small>Editar no catálogo de produtos</small></span>
            <ArrowUpRight size={18} aria-hidden="true"/>
          </Link>
        </aside>
      </div>
    </StoreLayout>
  );
}
