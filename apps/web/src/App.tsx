import { useEffect, useRef, useState } from "react";
import {
  decideAccess, ACCESS_MESSAGES, THEME_PREFERENCES,
  type Invite, type ThemePreference,
} from "@bulklab/core";
import { supabase } from "./supabase";
import Catalog from "./Catalog";
import Plans from "./Plans";
import Training from "./Training";
import { loadCache } from "./sync";
import {
  applyTheme, loadThemePreference, saveThemePreference, watchSystemTheme,
} from "./theme";

// Abrir o app com execução ativa cai direto no Treino (dia de hoje).
function initialArea(): "catalog" | "plans" | "training" {
  const cache = loadCache<{ executions?: { status: string }[] }>();
  return cache?.executions?.some((e) => e.status === "active") ? "training" : "plans";
}

type State =
  | { kind: "loading" }
  | { kind: "signed-out"; message: string }
  | { kind: "denied"; message: string }
  | { kind: "signed-in"; email: string };

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function App() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [area, setArea] = useState<"catalog" | "plans" | "training">(initialArea);
  const navigatedRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(loadThemePreference);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const chooseTheme = (preference: ThemePreference) => {
    setTheme(preference);
    saveThemePreference(preference);
    applyTheme(preference);
  };

  // Em Sistema, acompanha a troca de tema do aparelho na hora.
  useEffect(() => watchSystemTheme(() => themeRef.current), []);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);

  // Convite de instalação do PWA: só aparece no menu quando o
  // navegador oferece instalar (e some depois de instalado).
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallPrompt(null);
    setMenuOpen(false);
  };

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
      if (decision.allowed) {
        setState({ kind: "signed-in", email });
        if (!navigatedRef.current) {
          const { data: activeExec } = await client
            .from("executions").select("id").eq("status", "active").limit(1);
          if (!navigatedRef.current && activeExec && activeExec.length > 0) {
            setArea("training");
          }
        }
      }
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
    const go = (next: "catalog" | "plans" | "training") => { navigatedRef.current = true; setArea(next); setMenuOpen(false); };
    return (
      <main className="catalog">
        <header className="app-header">
          <button type="button" className="icon-button" aria-label="Abrir menu"
            aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button>
          <h1>{area === "plans" ? "Planilhas" : area === "training" ? "Treino" : "Catálogo"}</h1>
          <img className="logo-mini" src="/logo.png" alt="" />
        </header>
        {menuOpen && (
          <>
            <button type="button" className="drawer-overlay" aria-label="Fechar menu"
              onClick={() => setMenuOpen(false)} />
            <nav className="drawer" aria-label="Funções do app">
              <div className="drawer-head">
                <img className="logo-small" src="/logo.png" alt="BulkLab" />
                <div>
                  <p className="drawer-title">BulkLab</p>
                  <p className="hint">{state.email}</p>
                </div>
              </div>
              <button type="button" className={area === "plans" ? "drawer-item active" : "drawer-item"}
                onClick={() => go("plans")}>Planilhas</button>
              <button type="button" className={area === "catalog" ? "drawer-item active" : "drawer-item"}
                onClick={() => go("catalog")}>Catálogo</button>
              <button type="button" className={area === "training" ? "drawer-item active" : "drawer-item"}
                onClick={() => go("training")}>Treino</button>
              <button type="button" className="drawer-item" disabled>Histórico · em breve</button>
              <ThemePicker value={theme} onChange={chooseTheme} />
              <div className="drawer-foot">
                {installPrompt && (
                  <button type="button" className="drawer-item" onClick={() => void install()}>
                    ⬇ Instalar app
                  </button>
                )}
                <button type="button" className="drawer-item" onClick={() => void signOut()}>Sair</button>
              </div>
            </nav>
          </>
        )}
        {area === "plans" ? <Plans /> : area === "training" ? <Training /> : <Catalog embedded />}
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
      <ThemePicker value={theme} onChange={chooseTheme} />
      {state.kind === "denied" && (
        <>
          <p>{state.message}</p>
          <button onClick={signOut}>Sair</button>
        </>
      )}
    </main>
  );
}


/** Tema do app: Sistema, Claro ou Escuro, salvo no aparelho. */
function ThemePicker({ value, onChange }: {
  value: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}) {
  return (
    <div className="theme-picker">
      <span className="hint">Tema</span>
      <div className="theme-options" role="group" aria-label="Tema do app">
        {THEME_PREFERENCES.map((option) => (
          <button key={option.value} type="button"
            className={value === option.value ? "theme-option active" : "theme-option"}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
