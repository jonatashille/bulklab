import { useEffect, useRef, useState } from "react";
import {
  decideAccess, ACCESS_MESSAGES, THEME_LABELS, nextThemePreference,
  type Invite, type ThemePreference,
} from "@bulklab/core";
import { supabase } from "./supabase";
import Catalog from "./Catalog";
import { BrandLockup, LogoMark } from "./Logo";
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
    const areas = [
      { id: "training" as const, label: "Treino" },
      { id: "plans" as const, label: "Planilhas" },
      { id: "catalog" as const, label: "Catálogo" },
    ];
    return (
      <div className="app-shell">
        <nav className="side-nav" aria-label="Áreas do app">
          <BrandLockup size={34} />
          {areas.map((item) => (
            <button key={item.id} type="button"
              className={area === item.id ? "side-link active" : "side-link"}
              aria-current={area === item.id ? "page" : undefined}
              onClick={() => go(item.id)}>{item.label}</button>
          ))}
          <div className="side-foot">
            <button type="button" className="side-link" onClick={() => setMenuOpen(true)}>Conta e tema</button>
          </div>
        </nav>
        <main className="catalog">
          <header className="app-header">
            <BrandLockup size={30} />
            <h1>{area === "plans" ? "Planilhas" : area === "training" ? "Treino" : "Catálogo"}</h1>
            <button type="button" className="icon-button" aria-label="Abrir menu"
              aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>⋯</button>
          </header>
          {menuOpen && (
            <>
              <button type="button" className="drawer-overlay" aria-label="Fechar menu"
                onClick={() => setMenuOpen(false)} />
              <nav className="drawer" aria-label="Conta e tema">
                <div className="drawer-head">
                  <LogoMark size={36} title="BulkLab" />
                  <div>
                    <p className="drawer-title">BulkLab</p>
                    <p className="hint">{state.email}</p>
                  </div>
                </div>
                <p className="hint">Conta e tema</p>
                <ThemePicker value={theme} onChange={chooseTheme} />
                <button type="button" className="drawer-item" disabled>Histórico · em breve</button>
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
          {area === "plans" ? <Plans onOpenTraining={() => go("training")} /> : area === "training" ? <Training /> : <Catalog embedded />}
        </main>
        <nav className="bottom-nav" aria-label="Áreas do app">
          {areas.map((item) => (
            <button key={item.id} type="button"
              className={area === item.id ? "bottom-link active" : "bottom-link"}
              aria-current={area === item.id ? "page" : undefined}
              onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>
      </div>
    );
  }

  return (
    <main className="screen">
      <div className="login-brand">
        <BrandLockup size={56} title="BulkLab" />
      </div>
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


/**
 * Tema do app num ícone só, que muda a cada toque (pedido de Jonatas
 * em 27/12/2026): claro = sol, escuro = lua, sistema = sol e lua com
 * barra no meio. Ciclo claro → escuro → sistema. Sem texto na tela;
 * o rótulo acessível diz o modo atual e o próximo.
 */
function ThemePicker({ value, onChange }: {
  value: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}) {
  const next = nextThemePreference(value);
  return (
    <button type="button" className="theme-toggle" data-theme-preference={value}
      aria-label={`Tema atual: ${THEME_LABELS[value]}. Toque para tema ${THEME_LABELS[next]}.`}
      title={`Tema: ${THEME_LABELS[value]}`}
      onClick={() => onChange(next)}>
      <ThemeIcon preference={value} />
    </button>
  );
}

function ThemeIcon({ preference }: { preference: ThemePreference }) {
  const common = {
    width: 26, height: 26, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", strokeWidth: 1.8,
    strokeLinecap: "round" as const, strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (preference === "light") {
    // Sol
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (preference === "dark") {
    // Lua
    return (
      <svg {...common}>
        <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" />
      </svg>
    );
  }
  // Sistema: sol à esquerda, lua à direita, barra no meio.
  return (
    <svg {...common}>
      <path d="M12 3v18" />
      <path d="M9.5 8.5a3.5 3.5 0 0 0 0 7" />
      <path d="M6 5.5 7.2 6.7M3.5 12h1.8M6 18.5l1.2-1.2" />
      <path d="M18.6 15.8A5.4 5.4 0 0 1 14.6 6.2a4.4 4.4 0 0 0 4 9.6Z" />
    </svg>
  );
}
