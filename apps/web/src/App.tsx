import { useEffect, useState } from "react";
import { decideAccess, ACCESS_MESSAGES, type Invite } from "@bulklab/core";
import { supabase } from "./supabase";
import Catalog from "./Catalog";
import Plans from "./Plans";

type State =
  | { kind: "loading" }
  | { kind: "signed-out"; message: string }
  | { kind: "denied"; message: string }
  | { kind: "signed-in"; email: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [area, setArea] = useState<"catalog" | "plans">("plans");

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setState({ kind: "signed-out", message: "Ambiente ainda não configurado." });
      return;
    }
    const check = async () => {
      const { data } = await client.auth.getSession();
      const email = data.session?.user.email ?? null;
      if (!email) {
        setState({ kind: "signed-out", message: ACCESS_MESSAGES["no-session"] });
        return;
      }
      const { data: invite } = await client
        .from("invites")
        .select("email,status")
        .eq("email", email.toLowerCase())
        .maybeSingle<Invite>();
      const decision = decideAccess(email, invite);
      if (decision.allowed) setState({ kind: "signed-in", email });
      else setState({ kind: "denied", message: ACCESS_MESSAGES[decision.reason] });
    };
    void check();
    // Não chamar o Supabase dentro do callback de auth: pode travar o
    // lock de sessão e congelar as consultas seguintes.
    const { data: sub } = client.auth.onAuthStateChange(() => {
      setTimeout(() => void check(), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn = async () => {
    await supabase?.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
  };
  const signOut = async () => {
    await supabase?.auth.signOut();
  };

  if (state.kind === "signed-in") {
    return (
      <main className="catalog">
        <header className="catalog-header">
          <img className="logo-small" src="/logo.png" alt="BulkLab" />
          <div>
            <h1>BulkLab</h1>
            <p className="hint">{state.email}</p>
          </div>
          <button className="ghost" onClick={signOut}>Sair</button>
        </header>
        <div className="tabs" role="tablist" aria-label="Áreas do app">
          <button role="tab" aria-selected={area === "plans"}
            className={area === "plans" ? "tab active" : "tab"} onClick={() => setArea("plans")}>
            Planilhas
          </button>
          <button role="tab" aria-selected={area === "catalog"}
            className={area === "catalog" ? "tab active" : "tab"} onClick={() => setArea("catalog")}>
            Catálogo
          </button>
        </div>
        {area === "plans" ? <Plans /> : <Catalog email={state.email} onSignOut={signOut} embedded />}
      </main>
    );
  }

  return (
    <main className="screen">
      <img className="logo" src="/logo.png" alt="BulkLab" />
      {state.kind === "loading" && <p>Carregando…</p>}
      {state.kind === "signed-out" && (
        <>
          <p>{state.message}</p>
          <p className="hint">O acesso é só por convite aprovado.</p>
          <button onClick={signIn} disabled={!supabase}>Entrar com Google</button>
        </>
      )}
      {state.kind === "denied" && (
        <>
          <p>{state.message}</p>
          <button onClick={signOut}>Sair</button>
        </>
      )}
    </main>
  );
}
