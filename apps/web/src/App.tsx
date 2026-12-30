import { useEffect, useRef, useState } from "react";
import {
  decideAccess, parseNotificationBanner, profileIdentity,
  ACCESS_MESSAGES, THEME_LABELS, nextThemePreference,
  type Invite, type ThemePreference,
} from "@bulklab/core";
import { supabase } from "./supabase";
import GoogleSignIn from "./GoogleSignIn";
import Catalog from "./Catalog";
import HistoryArea from "./History";
import Audit from "./Audit";
import Invites from "./Invites";
import Notifications from "./Notifications";
import Plans from "./Plans";
import Training, { RestTimer, type ExerciseTimerContext } from "./Training";
import { BrandLockup, LogoMark } from "./Logo";
import { setSyncOwner } from "./sync";
import {
  applyTheme, loadThemePreference, saveThemePreference, watchSystemTheme,
} from "./theme";

// Abrir o app com execução ativa cai direto no Treino (dia de hoje).
// Quem confirma é o servidor, depois do login: o cache do aparelho
// já apontou para a planilha errada e não decide mais a abertura.

type State =
  | { kind: "loading" }
  | { kind: "signed-out"; message: string }
  | { kind: "denied"; message: string }
  | {
      kind: "signed-in"; email: string; ownerId: string;
      profileName: string | null; profileAvatarUrl: string | null;
    };

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function App() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [area, setArea] = useState<"catalog" | "plans" | "training" | "history" | "account" | "invites" | "audit" | "notifications">(
    // Toque na notificação do treino do dia abre direto no Treino.
    () => (new URLSearchParams(window.location.search).has("treino")
      ? "training" : "plans"));
  // Faixa da notificação (30/12/2026): só quando a abertura veio do
  // toque nela, com o resumo e a frase daquela notificação.
  // Abertura normal não mostra; tocar na faixa ou no ✕ dispensa.
  const [notificationBanner, setNotificationBanner] = useState(
    () => parseNotificationBanner(window.location.search));
  // Dono do app: só ele vê as entradas "Convites" e "Auditoria" no
  // Perfil. Quem decide de verdade é o banco (is_app_admin + RLS/RPCs).
  const [isAdmin, setIsAdmin] = useState(false);
  const navigatedRef = useRef(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Exercício aberto na folha de registro (relógio de descanso):
  // fora da tela do exercício o relógio some, inclusive em
  // "Perfil". Quem avisa é a tela de Treino.
  const [exerciseTimer, setExerciseTimer] =
    useState<ExerciseTimerContext | null>(null);
  // Último exercício aberto: é para ele que a bolha flutuante do
  // descanso volta ao ser tocada, mesmo depois de fechar a folha
  // ou trocar de área.
  const lastExerciseRef = useRef<ExerciseTimerContext | null>(null);

  // Folha de registro aberta: a barra inferior some no celular e o
  // cronômetro desce para a base. Quem avisa é a tela de Treino.
  useEffect(() => {
    const onSheet = (event: Event) =>
      setSheetOpen(Boolean((event as CustomEvent<boolean>).detail));
    const onExerciseTimer = (event: Event) => {
      const detail =
        (event as CustomEvent<ExerciseTimerContext | null>).detail;
      if (detail) lastExerciseRef.current = detail;
      setExerciseTimer(detail);
    };
    window.addEventListener("bulklab:sheet", onSheet);
    window.addEventListener("bulklab:exercise-timer", onExerciseTimer);
    return () => {
      window.removeEventListener("bulklab:sheet", onSheet);
      window.removeEventListener("bulklab:exercise-timer", onExerciseTimer);
    };
  }, []);
  // Os parâmetros da notificação valem só para esta abertura:
  // limpar da URL para recarregar não virar uma nova "chegada".
  useEffect(() => {
    const url = new URL(window.location.href);
    const keys = ["treino", "notificacao", "titulo", "frase", "abertura"];
    if (!keys.some((key) => url.searchParams.has(key))) return;
    for (const key of keys) url.searchParams.delete(key);
    window.history.replaceState(
      window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const [avatarFailed, setAvatarFailed] = useState(false);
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

  // Convite de instalação do PWA: só aparece no Perfil quando o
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
        setSyncOwner(null);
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
        // Foto e nome da conta Google para a tela de Perfil; sem
        // eles, a tela mantém ícone/nome BulkLab como reserva.
        const identity = profileIdentity(data.session?.user);
        const { data: admin } = await client.rpc("is_app_admin");
        setIsAdmin(admin === true);
        // Primeiro acesso auditado uma vez só, no banco. Sem travar
        // a abertura: se falhar agora, o próximo login tenta de novo
        // (nada é marcado antes de a gravação confirmar).
        void client.rpc("register_first_access");
        setSyncOwner(data.session!.user.id);
        setState({
          kind: "signed-in", email, ownerId: data.session!.user.id,
          profileName: identity.name,
          profileAvatarUrl: identity.avatarUrl,
        });
        if (!navigatedRef.current) {
          const { data: activeExec } = await client
            .from("executions").select("id").eq("status", "active").limit(1);
          if (!navigatedRef.current && activeExec && activeExec.length > 0) {
            setArea("training");
          }
        }
      }
      else {
        setSyncOwner(null);
        setState({ kind: "denied", message: ACCESS_MESSAGES[decision.reason] });
      }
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
    setSyncOwner(null);
    await supabase?.auth.signOut();
  };

  if (state.kind === "signed-in") {
    const go = (next: "catalog" | "plans" | "training" | "history" | "account" | "invites" | "audit" | "notifications") => {
      navigatedRef.current = true;
      // Tocar de novo no ícone da área atual volta ao início dela
      // (29/12/2026): a tela da área fecha sub-telas pelo evento e
      // a página rola ao topo. Convites e Auditoria são sub-telas
      // do Perfil.
      if (next === area
          || (next === "account"
            && (area === "invites" || area === "audit"
              || area === "notifications"))) {
        if (area === "invites" || area === "audit"
            || area === "notifications") setArea("account");
        window.dispatchEvent(new CustomEvent("bulklab:area-home", {
          detail: next,
        }));
        const reduced = window.matchMedia(
          "(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
        return;
      }
      setArea(next);
    };
    const areas = [
      { key: "training" as const, label: "Treino" },
      { key: "plans" as const, label: "Planilhas" },
      { key: "catalog" as const, label: "Catálogo" },
      { key: "history" as const, label: "Histórico" },
    ];
    return (
      <main className={sheetOpen ? "catalog app-shell sheet-open" : "catalog app-shell"}>
        <header className="app-header">
          <h1>{area === "plans" ? "Planilhas"
            : area === "training" ? "Treino"
            : area === "history" ? "Histórico"
            : area === "account" ? "Perfil"
            : area === "invites" ? "Convites"
            : area === "audit" ? "Auditoria"
            : area === "notifications" ? "Notificações" : "Catálogo"}</h1>
          <LogoMark size={36} className="logo-mini" />
        </header>
        {area === "training" && notificationBanner && (
          <section className="notification-banner" role="status"
            aria-label="Aviso da notificação"
            onClick={() => setNotificationBanner(null)}>
            <div className="notification-banner-text">
              <strong>{notificationBanner.title}</strong>
              {notificationBanner.body && <p>{notificationBanner.body}</p>}
            </div>
            <button type="button" className="notification-banner-close"
              aria-label="Fechar aviso da notificação"
              onClick={(event) => {
                event.stopPropagation();
                setNotificationBanner(null);
              }}>✕</button>
          </section>
        )}
        <div className="app-content">
          {area === "plans"
            ? <Plans ownerId={state.ownerId} onGoTraining={() => go("training")} />
            : area === "training" ? <Training ownerId={state.ownerId} onGoPlans={() => go("plans")} onGoHistory={() => go("history")} />
            : area === "history" ? <HistoryArea />
            : area === "invites" ? (
              <div className="card account-screen">
                <button type="button" className="ghost invites-back"
                  onClick={() => go("account")}>
                  ‹ Perfil
                </button>
                <Invites currentEmail={state.email} />
              </div>
            )
            : area === "audit" ? (
              <div className="card account-screen">
                <button type="button" className="ghost invites-back"
                  onClick={() => go("account")}>
                  ‹ Perfil
                </button>
                <Audit />
              </div>
            )
            : area === "notifications" ? (
              <div className="card account-screen">
                <button type="button" className="ghost invites-back"
                  onClick={() => go("account")}>
                  ‹ Perfil
                </button>
                <Notifications />
              </div>
            )
            : area === "account" ? (
              <section className="card account-screen" aria-label="Perfil">
                <div className="account-head">
                  {state.profileAvatarUrl && !avatarFailed ? (
                    <img className="profile-avatar"
                      src={state.profileAvatarUrl}
                      alt={state.profileName
                        ? `Foto de ${state.profileName}` : "Foto do perfil"}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)} />
                  ) : (
                    <LogoMark size={56} title="BulkLab" className="logo-small" />
                  )}
                  <div className="account-identity">
                    <p className="account-title">
                      {state.profileName ?? "BulkLab"}
                    </p>
                    <p className="hint">{state.email}</p>
                  </div>
                </div>
                <button type="button" className="account-item account-entry"
                  onClick={() => go("notifications")}>
                  <span>Notificações</span>
                  <span aria-hidden="true">›</span>
                </button>
                {isAdmin && (
                  <button type="button" className="account-item account-entry"
                    onClick={() => go("invites")}>
                    <span>Convites</span>
                    <span aria-hidden="true">›</span>
                  </button>
                )}
                {isAdmin && (
                  <button type="button" className="account-item account-entry"
                    onClick={() => go("audit")}>
                    <span>Auditoria</span>
                    <span aria-hidden="true">›</span>
                  </button>
                )}
                <div className="account-theme">
                  <span>Tema</span>
                  <ThemePicker value={theme} onChange={chooseTheme} />
                </div>
                <div className="account-foot">
                  {installPrompt && (
                    <button type="button" className="account-item"
                      onClick={() => void install()}>
                      ⬇ Instalar app
                    </button>
                  )}
                  <button type="button" className="account-item"
                    onClick={() => void signOut()}>Sair</button>
                </div>
              </section>
            ) : <Catalog embedded />}
        </div>
        {/* Barra inferior no celular; coluna fixa em tela larga.
            O relógio mora aqui, fora das telas: fechar a folha ou
            trocar de área esconde, mas não desmonta — contagem e
            apitos agendados sobrevivem. */}
        <nav className="area-nav" aria-label="Áreas do app">
          <div className="area-nav-brand">
            <BrandLockup size={44} />
          </div>
          {areas.map((item) => (
            <button key={item.key} type="button"
              className={area === item.key ? "area-nav-item active" : "area-nav-item"}
              aria-current={area === item.key ? "page" : undefined}
              onClick={() => go(item.key)}>
              <AreaIcon area={item.key} />
              <span>{item.label}</span>
            </button>
          ))}
          <button type="button"
            className={area === "account" || area === "invites" || area === "audit"
              || area === "notifications"
              ? "area-nav-item area-nav-account active"
              : "area-nav-item area-nav-account"}
            aria-current={area === "account" || area === "invites" || area === "audit"
              || area === "notifications" ? "page" : undefined}
            onClick={() => go("account")}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" />
            </svg>
            <span>Perfil</span>
          </button>
        </nav>
        <RestTimer
          suggestedSeconds={exerciseTimer?.suggestedSeconds ?? null}
          contextKey={exerciseTimer?.key ?? null}
          visible={area === "training" && exerciseTimer !== null}
          onBubbleTap={() => {
            const target = lastExerciseRef.current;
            if (!target) return;
            navigatedRef.current = true;
            if (area === "training") {
              window.dispatchEvent(new CustomEvent(
                "bulklab:reopen-exercise", { detail: target }));
            } else {
              // Treino desmontado: o pedido vai guardado na sessão
              // e a tela de Treino reabre o exercício ao montar.
              try {
                window.sessionStorage.setItem(
                  "bulklab-reopen-exercise", JSON.stringify(target));
              } catch { /* sem sessão: cai na lista do dia */ }
              setArea("training");
            }
          }} />
      </main>
    );
  }

  return (
    <main className="screen">
      <div className="login-brand"><BrandLockup size={120} title="BulkLab" /></div>
      {state.kind === "loading" && <p>Carregando…</p>}
      {state.kind === "signed-out" && (
        <>
          <p>{state.message}</p>
          <p className="hint">O acesso é só por convite aprovado.</p>
          <GoogleSignIn theme={theme} onFallback={() => void signIn()} />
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

/** Ícone monocromático de cada área da barra/coluna de navegação. */
function AreaIcon({ area }: { area: "catalog" | "plans" | "training" | "history" }) {
  const common = {
    width: 22, height: 22, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", strokeWidth: 1.8,
    strokeLinecap: "round" as const, strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (area === "training") {
    // Halter
    return (
      <svg {...common}>
        <path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11" />
      </svg>
    );
  }
  if (area === "plans") {
    // Folha com linhas
    return (
      <svg {...common}>
        <rect x="5" y="3.5" width="14" height="17" rx="2" />
        <path d="M9 8.5h6M9 12.5h6M9 16.5h4" />
      </svg>
    );
  }
  if (area === "history") {
    // Gráfico de evolução
    return (
      <svg {...common}>
        <path d="M4 4v16h16" />
        <path d="M7 15l4-5 3 3 5-7" />
      </svg>
    );
  }
  // Catálogo: grade de itens
  return (
    <svg {...common}>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
  );
}
