import { createApp, type AuthGateway } from "./app.js";
import {
  createPushService, type DueNotificationRow, type PushDatabase,
  type TestTargetRow,
} from "./push-server.js";
import type { Invite } from "@bulklab/core";

// Tipos mínimos do runtime do Worker (sem depender do pacote de
// tipos da Cloudflare só para o cron).
interface ScheduledEvent { scheduledTime: number; cron: string }
interface ExecutionContext { waitUntil(promise: Promise<unknown>): void }

interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  // Secrets do Worker, gravados pelo pipeline (nunca no repo):
  // par VAPID do ambiente e segredo que as RPCs push_* conferem.
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  PUSH_CRON_SECRET?: string;
}

function supabaseGateway(env: Env): AuthGateway {
  const headers = (token?: string) => ({
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token ?? env.SUPABASE_ANON_KEY}`,
  });
  return {
    async userFromToken(token) {
      const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: headers(token) });
      if (!res.ok) return null;
      const data = (await res.json()) as { id: string; email?: string };
      return data.email ? { id: data.id, email: data.email } : null;
    },
    async inviteForEmail(email, token) {
      // Com o token do usuário, não com a chave anon: invites só
      // tem grant para authenticated e a RLS lê o e-mail do JWT.
      // Sem o token a consulta volta vazia e o acesso é negado
      // para todo mundo (403 do teste em 30/12/2026).
      const url = `${env.SUPABASE_URL}/rest/v1/invites?select=email,status&email=eq.${encodeURIComponent(email.toLowerCase())}`;
      const res = await fetch(url, { headers: headers(token) });
      if (!res.ok) return null;
      const rows = (await res.json()) as Invite[];
      return rows[0] ?? null;
    },
  };
}

function pushDatabase(env: Env): PushDatabase {
  // trim defensivo: secret gravado via stdin pode vir com quebra
  // de linha no fim, e o banco confere o hash do valor exato.
  const secret = (env.PUSH_CRON_SECRET ?? "").trim();
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      // Mensagem do PostgREST no log do Worker (sem os argumentos,
      // que levam o segredo): foi o que faltou para diagnosticar
      // a falha do teste em 30/12/2026 sem chute.
      const detail = (await res.text()).slice(0, 300);
      console.error(`RPC ${name} respondeu ${res.status}: ${detail}`);
      throw new Error(`RPC ${name} respondeu ${res.status}`);
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }
  return {
    dueNotifications: (nowIso) =>
      rpc<DueNotificationRow[]>("push_due_notifications", {
        p_secret: secret, p_now: nowIso,
      }),
    claimDelivery: (input) =>
      rpc<string | null>("push_claim_delivery", {
        p_secret: secret,
        p_user_id: input.userId,
        p_occurrence_date: input.occurrenceDate,
        p_kind: input.kind,
        p_phrase_id: input.phraseId,
        p_remaining_ids: input.remainingIds,
      }),
    finishDelivery: async (deliveryId, results) => {
      await rpc("push_finish_delivery", {
        p_secret: secret, p_delivery_id: deliveryId, p_results: results,
      });
    },
    testTarget: async (userId) => {
      const rows = await rpc<TestTargetRow[]>("push_test_target", {
        p_secret: secret, p_user_id: userId,
      });
      return rows[0] ?? null;
    },
    advancePhrase: async (userId, kind, remainingIds) => {
      await rpc("push_advance_phrase", {
        p_secret: secret, p_user_id: userId, p_kind: kind,
        p_remaining_ids: remainingIds,
      });
    },
    pruneSubscriptions: async (endpoints) => {
      await rpc("push_prune_subscriptions", {
        p_secret: secret, p_endpoints: endpoints,
      });
    },
    secretOk: () =>
      rpc<boolean>("push_server_configured", { p_secret: secret }),
  };
}

function pushService(env: Env) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY
      || !env.PUSH_CRON_SECRET || !env.SUPABASE_URL) {
    return null;
  }
  return createPushService(pushDatabase(env), {
    publicKey: env.VAPID_PUBLIC_KEY.trim(),
    privateKey: env.VAPID_PRIVATE_KEY.trim(),
    subject: "mailto:bulklabapp@gmail.com",
  });
}

export default {
  fetch(request: Request, env: Env) {
    return createApp(supabaseGateway(env), pushService(env)).fetch(request);
  },

  // Cron de minuto em minuto: quem está na janela do horário dele
  // recebe o treino do dia. Sem segredos configurados, não faz
  // nada (produção antes do primeiro deploy completo).
  async scheduled(
    _event: ScheduledEvent, env: Env, ctx: ExecutionContext,
  ) {
    const push = pushService(env);
    if (!push) return;
    ctx.waitUntil(push.runDailyNotifications());
  },
};
