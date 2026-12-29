import { useEffect, useRef, useState } from "react";
import { resolveGoogleClientId, type ThemePreference } from "@bulklab/core";
import { supabase } from "./supabase";

// Botão oficial do Google (Google Identity Services) + signInWithIdToken
// (28/12/2026): a escolha de conta acontece numa janelinha do Google
// dentro da página do app, sem a tela de permissão com o domínio do
// projeto Supabase que o fluxo por redirect mostra. O redirect atual
// continua como reserva: se o script do Google não carregar (rede,
// bloqueador) ou a pessoa preferir, o botão de reserva entra pelo
// caminho antigo. Convite/aprovação/revogação não mudam — quem decide
// continua sendo o banco, depois da sessão criada.
//
// Nonce conforme a recomendação do Supabase: um nonce novo por
// tentativa; o Google recebe o hash SHA-256 (hex minúsculo) e o
// signInWithIdToken recebe o nonce cru — o Supabase hasheia e compara
// com o que veio dentro do ID token.

const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const GIS_LOAD_TIMEOUT_MS = 8_000;

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    nonce: string;
    ux_mode: "popup";
    auto_select: boolean;
    cancel_on_tap_outside: boolean;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: Record<string, string | number>,
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

let gisScriptPromise: Promise<GoogleAccountsId> | null = null;

function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  if (window.google?.accounts.id) {
    return Promise.resolve(window.google.accounts.id);
  }
  gisScriptPromise ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    const timer = window.setTimeout(() => {
      gisScriptPromise = null;
      reject(new Error("tempo esgotado carregando o botão do Google"));
    }, GIS_LOAD_TIMEOUT_MS);
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.google?.accounts.id) resolve(window.google.accounts.id);
      else {
        gisScriptPromise = null;
        reject(new Error("botão do Google não inicializou"));
      }
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      gisScriptPromise = null;
      reject(new Error("não carregou o botão do Google"));
    };
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

async function generateNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = btoa(String.fromCharCode(...bytes));
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(raw),
  );
  const hashed = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return { raw, hashed };
}

type ButtonState = "loading" | "ready" | "failed" | "signing-in";

export default function GoogleSignIn({ theme, onFallback }: {
  theme: ThemePreference;
  onFallback: () => void;
}) {
  const [state, setState] = useState<ButtonState>("loading");
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const setupRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const client = supabase;
    const clientId = resolveGoogleClientId(
      import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined,
      window.location.hostname,
    );
    if (!client || !clientId) {
      setState("failed");
      return;
    }
    let cancelled = false;

    const setup = async () => {
      const googleId = await loadGoogleIdentity();
      const { raw, hashed } = await generateNonce();
      if (cancelled || !buttonRef.current) return;
      googleId.initialize({
        client_id: clientId,
        nonce: hashed,
        ux_mode: "popup",
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: (response) => {
          if (!response.credential) {
            setError("O Google não devolveu a conta. Tente de novo "
              + "ou use a entrada alternativa abaixo.");
            setState("ready");
            void setupRef.current?.();
            return;
          }
          setState("signing-in");
          setError(null);
          void client.auth.signInWithIdToken({
            provider: "google",
            token: response.credential,
            nonce: raw,
          }).then(({ error: signInError }) => {
            if (cancelled) return;
            if (signInError) {
              // Origem recém-cadastrada no Google pode levar de 5
              // minutos a algumas horas para valer; a reserva por
              // redirect entra enquanto isso.
              setError("Não consegui entrar pelo botão do Google. "
                + "Tente de novo em alguns minutos ou use a entrada "
                + "alternativa abaixo.");
              setState("ready");
              void setupRef.current?.();
            }
            // Sucesso: o App ouve onAuthStateChange e troca a tela.
          });
        },
      });
      const dark = theme === "dark"
        || (theme === "system"
          && window.matchMedia("(prefers-color-scheme: dark)").matches);
      buttonRef.current.replaceChildren();
      googleId.renderButton(buttonRef.current, {
        type: "standard",
        theme: dark ? "filled_black" : "outline",
        size: "large",
        text: "continue_with",
        shape: "pill",
        logo_alignment: "left",
        locale: "pt-BR",
        width: 280,
      });
      if (!cancelled) setState("ready");
    };
    setupRef.current = setup;
    setup().catch(() => {
      if (!cancelled) setState("failed");
    });
    return () => { cancelled = true; };
    // Tema muda a cara do botão: remonta com o tema novo.
  }, [theme]);

  return (
    <div className="google-signin">
      {state !== "failed" && (
        <div ref={buttonRef} className="google-signin-button"
          data-testid="google-signin-button"
          aria-label="Entrar com o botão do Google" />
      )}
      {state === "loading" && <p className="hint">Carregando o botão do Google…</p>}
      {state === "signing-in" && <p className="hint">Entrando…</p>}
      {error && <p className="hint" role="alert">{error}</p>}
      {state === "failed" ? (
        <button type="button" onClick={onFallback} disabled={!supabase}>
          Entrar com Google
        </button>
      ) : (
        <button type="button" className="ghost google-signin-fallback"
          onClick={onFallback} disabled={!supabase}>
          Problemas com o botão? Entrar de outro jeito
        </button>
      )}
    </div>
  );
}
