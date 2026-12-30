import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_NOTIFICATION_TIME, isValidNotificationTime,
  pushSubscriptionNeedsRenewal, resolveApiUrl,
} from "@bulklab/core";
import { supabase } from "./supabase";

// Tela própria de Notificações (30/12/2026), aberta pela entrada
// no Perfil, para todo usuário. Primeira notificação: o treino do
// dia, no horário escolhido (padrão 6h), com frase de motivação e
// o foco do dia. A permissão do navegador só é pedida aqui, ao
// ativar — nunca ao abrir o app. A assinatura é por aparelho;
// desativar cancela a deste aparelho e desliga o aviso da conta.

interface PreferenceRow {
  daily_training_enabled: boolean;
  daily_training_time: string;
  timezone: string;
}

function apiUrl(): string {
  return resolveApiUrl(
    import.meta.env.VITE_API_URL as string | undefined,
    window.location.hostname,
  );
}

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/")
    + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pushSupported(): boolean {
  return "serviceWorker" in navigator
    && "PushManager" in window
    && "Notification" in window;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

async function registerSubscription(
  subscription: PushSubscription,
): Promise<string | null> {
  if (!supabase) return "Ambiente ainda não configurado.";
  const json = subscription.toJSON();
  const { error } = await supabase.rpc("register_push_subscription", {
    p_endpoint: subscription.endpoint,
    p_p256dh: json.keys?.p256dh ?? "",
    p_auth: json.keys?.auth ?? "",
    p_user_agent: navigator.userAgent,
  });
  return error ? "Não consegui registrar este aparelho agora." : null;
}

export default function Notifications() {
  const [supported] = useState(pushSupported);
  const [permission, setPermission] = useState<NotificationPermission>(
    () => ("Notification" in window ? Notification.permission : "denied"));
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState(DEFAULT_NOTIFICATION_TIME);
  const [subscribedHere, setSubscribedHere] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    || "America/Sao_Paulo";

  const savePreferences = useCallback(async (
    nextEnabled: boolean, nextTime: string,
  ): Promise<string | null> => {
    if (!supabase) return "Ambiente ainda não configurado.";
    const { error: rpcError } = await supabase.rpc(
      "save_notification_preferences", {
        p_enabled: nextEnabled,
        p_time: nextTime,
        p_timezone: timezone,
      });
    return rpcError ? "Não consegui salvar a preferência agora." : null;
  }, [timezone]);

  // Garante assinatura válida deste aparelho registrada no
  // servidor: reaproveita a existente se ela foi feita com a
  // chave atual; chave trocada ou forceNew (assinatura expirada
  // no serviço de push) cancela e assina outra vez.
  const ensureSubscription = useCallback(async (
    forceNew: boolean,
  ): Promise<string | null> => {
    const registration = await navigator.serviceWorker.ready;
    const response = await fetch(`${apiUrl()}/push/public-key`);
    if (!response.ok) {
      return "As notificações ainda não estão configuradas no servidor.";
    }
    const { publicKey } = await response.json() as { publicKey: string };
    const keyBytes = urlBase64ToUint8Array(publicKey);
    const existing = await registration.pushManager.getSubscription();
    if (existing && !forceNew) {
      const current = existing.options?.applicationServerKey;
      const sameKey = !current
        || (current.byteLength === keyBytes.byteLength
          && new Uint8Array(current).every(
            (byte, index) => byte === keyBytes[index]));
      if (sameKey) {
        setSubscribedHere(true);
        return registerSubscription(existing);
      }
    }
    if (existing) await existing.unsubscribe();
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes as BufferSource,
    });
    setSubscribedHere(true);
    return registerSubscription(subscription);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from("notification_preferences")
        .select("daily_training_enabled,daily_training_time,timezone")
        .maybeSingle<PreferenceRow>();
      if (cancelled) return;
      if (data) {
        setEnabled(data.daily_training_enabled);
        setTime(data.daily_training_time.slice(0, 5));
      }
      if (supported) {
        const subscription = await currentSubscription().catch(() => null);
        if (cancelled) return;
        if (subscription && data?.daily_training_enabled) {
          // Conta ativada e aparelho assinado: confere se a
          // assinatura vale para a chave atual do servidor e
          // renova o registro no banco. Assinatura de chave antiga
          // ou apagada do servidor é refeita aqui, sem a pessoa
          // precisar desligar e ligar — "ativado neste aparelho"
          // só aparece com assinatura válida registrada.
          const repairError = await ensureSubscription(false)
            .catch(() => "erro");
          if (cancelled) return;
          setSubscribedHere(!repairError);
        } else {
          setSubscribedHere(Boolean(subscription));
        }
      }
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [supported, ensureSubscription]);


  const enable = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setError(
          "Permissão negada. Libere as notificações do BulkLab "
          + "nas configurações do aparelho para ativar.");
        return;
      }
      const subscribeError = await ensureSubscription(false);
      if (subscribeError) {
        setError(subscribeError);
        return;
      }
      const saveError = await savePreferences(true, time);
      if (saveError) {
        setError(saveError);
        return;
      }
      setEnabled(true);
      setNotice(
        `Treino do dia ativado: aviso às ${time}, no fuso deste aparelho.`);
    } catch {
      setError("Não consegui ativar as notificações neste aparelho.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const saveError = await savePreferences(false, time);
      if (saveError) {
        setError(saveError);
        return;
      }
      const subscription = await currentSubscription().catch(() => null);
      if (subscription && supabase) {
        await supabase.rpc("delete_push_subscription", {
          p_endpoint: subscription.endpoint,
        });
        await subscription.unsubscribe();
      }
      setSubscribedHere(false);
      setEnabled(false);
      setNotice("Notificações do treino do dia desativadas.");
    } catch {
      setError("Não consegui desativar agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  const changeTime = async (nextTime: string) => {
    setTime(nextTime);
    if (!isValidNotificationTime(nextTime)) return;
    setError(null);
    const saveError = await savePreferences(enabled, nextTime);
    if (saveError) {
      setError(saveError);
      return;
    }
    if (enabled) setNotice(`Horário do aviso: ${nextTime}.`);
  };

  const sendTest = async () => {
    if (!supabase) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      // Antes de testar, garante a assinatura deste aparelho
      // válida e registrada: é o que faltava quando a tela
      // mostrava ativado mas o servidor não tinha para onde mandar.
      const ensureError = await ensureSubscription(false);
      if (ensureError) {
        setError(ensureError);
        return;
      }
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      const attempt = async () => {
        const response = await fetch(`${apiUrl()}/push/test`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token ?? ""}` },
        });
        const result = await response.json().catch(() => ({})) as {
          sent?: number; total?: number; statuses?: number[];
          error?: string;
        };
        return { response, result };
      };
      let { response, result } = await attempt();
      if (!result.sent
          && pushSubscriptionNeedsRenewal(result.statuses ?? [])) {
        // Assinatura expirada (404/410) ou feita com chave VAPID
        // divergente da atual (401/403 do serviço de push):
        // assina outra vez neste aparelho, com a chave atual, e
        // repete o teste uma vez, sozinho.
        const renewError = await ensureSubscription(true);
        if (!renewError) ({ response, result } = await attempt());
      }
      if (!response.ok || !result.sent) {
        setError(result.error
          ?? "O servidor respondeu sem dizer o motivo "
            + `(código ${response.status}). Tente de novo; `
            + "se repetir, avise o dono do app.");
        return;
      }
      setNotice("Teste enviado. Olhe a barra de notificações do aparelho.");
    } catch {
      setError("Não consegui falar com o servidor para enviar o "
        + "teste. Confira a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  if (!supported) {
    return (
      <section className="notifications" aria-label="Notificações">
        <p className="hint">
          Este navegador não suporta notificação push. Instale o
          BulkLab na tela inicial e abra pelo ícone para ativar.
        </p>
      </section>
    );
  }

  return (
    <section className="notifications" aria-label="Notificações">
      <p className="hint">
        Todo dia, no horário que você escolher, chega o treino do
        dia com uma frase de motivação. Dia de descanso avisa que
        é descanso; sem planilha em uso, não manda nada.
      </p>
      <div className="switches">
        <label className="switch-row">
          <span>
            Treino do dia
            <span className="hint notifications-status">
              {!loaded
                ? "Carregando…"
                : enabled && subscribedHere
                  ? "Ativado neste aparelho"
                  : enabled
                    ? "Ativado na conta, falta este aparelho"
                    : permission === "denied"
                      ? "Permissão negada neste aparelho"
                      : "Desativado"}
            </span>
          </span>
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy || !loaded}
            onChange={(event) => {
              if (event.target.checked) void enable();
              else void disable();
            }}
          />
        </label>
      </div>
      <div className="form">
        <label>
          Horário do aviso
          <input
            type="time"
            value={time}
            disabled={busy || !loaded}
            onChange={(event) => void changeTime(event.target.value)}
          />
        </label>
        <p className="hint">Fuso deste aparelho: {timezone}</p>
      </div>
      {enabled && !subscribedHere && (
        <button type="button" disabled={busy} onClick={() => void enable()}>
          Ativar neste aparelho
        </button>
      )}
      {enabled && subscribedHere && (
        <button type="button" className="ghost" disabled={busy}
          onClick={() => void sendTest()}>
          Enviar notificação de teste
        </button>
      )}
      {error && <p className="invites-error" role="alert">{error}</p>}
      {notice && <p className="invites-notice" role="status">{notice}</p>}
    </section>
  );
}
