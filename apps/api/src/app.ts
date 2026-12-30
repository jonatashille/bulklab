import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  decideAccess, ACCESS_MESSAGES, pushFailureMessage, type Invite,
} from "@bulklab/core";
import type { PushService } from "./push-server.js";

export interface AuthUser {
  id: string;
  email: string;
}

/** Verifica o token no provedor de autenticação e busca o convite. */
export interface AuthGateway {
  userFromToken(token: string): Promise<AuthUser | null>;
  // O token vai junto: a tabela de convites só é legível pelo
  // próprio usuário autenticado (grant + RLS pelo e-mail do JWT).
  // Consultar com a chave anon devolve vazio e nega todo mundo —
  // foi o 403 do botão de teste em 30/12/2026, antes de qualquer
  // envio ao serviço de push.
  inviteForEmail(email: string, token: string): Promise<Invite | null>;
}

export function createApp(
  gateway: AuthGateway,
  push: PushService | null = null,
) {
  const app = new Hono();

  // A tela de Notificações chama a API de outra origem (Pages ->
  // Workers): chave pública do push e botão de teste. O teste
  // exige o token do usuário aprovado, como o /me.
  app.use("/push/*", cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
  }));

  app.get("/health", (c) => c.json({ status: "ok", service: "bulklab-api" }));

  app.get("/me", async (c) => {
    const header = c.req.header("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const user = token ? await gateway.userFromToken(token) : null;
    const invite = user ? await gateway.inviteForEmail(user.email, token) : null;
    const decision = decideAccess(user?.email, invite);
    if (!decision.allowed) {
      return c.json(
        { allowed: false, reason: decision.reason, message: ACCESS_MESSAGES[decision.reason] },
        user ? 403 : 401,
      );
    }
    return c.json({ allowed: true, user: { id: user!.id, email: user!.email } });
  });

  app.get("/push/public-key", (c) => {
    if (!push) {
      return c.json({ error: "notificações não configuradas" }, 503);
    }
    return c.json({ publicKey: push.publicKey });
  });

  // Auto-checagem sem segredo: o segredo do Worker confere com
  // o banco e o par VAPID confere entre si? Só booleanos.
  app.get("/push/self-check", async (c) => {
    if (!push) {
      return c.json({ configured: false }, 503);
    }
    const check = await push.selfCheck();
    return c.json({ configured: check.secretOk && check.vapidPairOk,
      ...check });
  });

  app.post("/push/test", async (c) => {
    if (!push) {
      return c.json({ error: "notificações não configuradas" }, 503);
    }
    const header = c.req.header("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const user = token ? await gateway.userFromToken(token) : null;
    const invite = user ? await gateway.inviteForEmail(user.email, token) : null;
    const decision = decideAccess(user?.email, invite);
    if (!decision.allowed) {
      return c.json(
        { allowed: false, reason: decision.reason, message: ACCESS_MESSAGES[decision.reason] },
        user ? 403 : 401,
      );
    }
    let result;
    try {
      result = await push.sendTest(user!.id);
    } catch {
      // Banco/segredo do servidor: a tela recebe o motivo em vez
      // de um 500 sem corpo que virava "não consegui" genérico.
      return c.json({
        sent: 0, total: 0, statuses: [], details: [],
        error: "O servidor não conseguiu preparar o envio agora. "
          + "Tente de novo em instantes; se repetir, avise o dono do app.",
      }, 502);
    }
    if (result.total === 0) {
      return c.json(
        { ...result, error: pushFailureMessage([]) }, 409);
    }
    if (result.sent === 0) {
      const detail = result.details.find((text) => text);
      return c.json({
        ...result,
        error: pushFailureMessage(result.statuses)
          + (detail ? ` Detalhe do serviço: ${detail}` : ""),
      }, 502);
    }
    return c.json(result);
  });

  return app;
}
