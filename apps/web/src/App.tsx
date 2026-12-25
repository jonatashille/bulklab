import { useEffect, useState } from "react";
import { decideAccess, ACCESS_MESSAGES, type Invite } from "@bulklab/core";
import { supabase } from "./supabase";

type State =
  | { kind: "loading" }
  | { kind: "signed-out"; message: string }
  | { kind: "denied"; message: string }
  | { kind: "signed-in"; email: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: "loading" });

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
    const { data: sub } = client.auth.onAuthStateChange(() => void check());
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
      {state.kind === "signed-in" && (
        <>
          <h1>Olá!</h1>
          <p>Você entrou como {state.email}.</p>
          <p className="hint">O catálogo e as planilhas chegam nos próximos blocos.</p>
          <button onClick={signOut}>Sair</button>
        </>
      )}
    </main>
  );
}
