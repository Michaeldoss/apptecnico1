import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import StoreCarton from "@/components/commerce/StoreCarton";
import { Truck } from "lucide-react";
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
  return (
    <StoreLayout
      title="Frete e entrega"
      subtitle="Conecte sua conta e escolha de onde saem os pedidos."
    >
      <div className="ux-help-grid">
        <section className="ux-catalog-card">
          <Truck aria-hidden="true" />
          <h2>Melhor Envio</h2>
          {status.isPending ? (
            <p>Consultando conexão…</p>
          ) : status.isError ? (
            <button className="ux-link" onClick={() => void status.refetch()}>
              Tentar carregar conexão
            </button>
          ) : (
            <>
              <p>
                {status.data.connected
                  ? "Sua conta está conectada para cotar fretes."
                  : status.data.reconnect
                    ? "Sua autorização precisa ser renovada."
                    : "Conecte a conta que sua loja usa para consultar preços e prazos."}
              </p>
              <button
                className="ux-primary"
                disabled={busy || !status.data.configured}
                onClick={connect}
              >
                {busy
                  ? "Aguarde…"
                  : status.data.connected || status.data.reconnect
                    ? "Reconectar Melhor Envio"
                    : "Conectar Melhor Envio"}
              </button>
              {!status.data.configured && (
                <p>
                  O Instalei está aguardando a ativação do aplicativo no Melhor
                  Envio.
                </p>
              )}
              {(status.data.connected || status.data.reconnect) && (
                <button
                  className="ux-link"
                  disabled={busy}
                  onClick={disconnect}
                >
                  Desconectar conta
                </button>
              )}
            </>
          )}
          {notice && <p role="status">{notice}</p>}
        </section>
        <section className="ux-catalog-card">
          <h2>Origem da postagem</h2>
          {profile.isPending ? (
            <p>Carregando endereço…</p>
          ) : profile.isError ? (
            <button className="ux-link" onClick={() => void profile.refetch()}>
              Tentar carregar endereço
            </button>
          ) : (
            <form className="ux-form" onSubmit={save}>
              <label>
                CEP de onde os pedidos saem
                <input
                  name="origem"
                  autoComplete="postal-code"
                  placeholder={profile.data.cep ?? "00000-000"}
                  maxLength={9}
                  pattern="[0-9]{5}-?[0-9]{3}"
                  inputMode="numeric"
                  defaultValue={profile.data.cep_postagem ?? ""}
                />
              </label>
              <p>
                {profile.data.cep
                  ? "Se deixar em branco, usaremos o CEP do cadastro da loja: " +
                    profile.data.cep +
                    "."
                  : "Preencha o CEP do local onde os pedidos são despachados."}
              </p>
              <button className="ux-primary" disabled={saving}>
                {saving ? "Salvando…" : "Salvar CEP"}
              </button>
              {originNotice && <p role="status">{originNotice}</p>}
            </form>
          )}
        </section>
        {user && profile.data && <StoreCarton
          key={user.id} shop={user.id} initial={profile.data.caixas_frete} legacy={profile.data.caixa_padrao_frete} useCartons={profile.data.usar_caixas_frete}
          doss={user.email?.toLowerCase().endsWith("@dossgroup.com.br") ?? false} reload={profile.refetch}
        />}
        <section className="ux-catalog-card">
          <h2>Medidas das peças</h2>
          <p>A cotação reúne as peças do mesmo pedido e da mesma loja.</p>
          <Link className="ux-link" to="/loja/products">Abrir meus produtos</Link>
        </section>
      </div>
    </StoreLayout>
  );
}
