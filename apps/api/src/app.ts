import { Hono } from "hono";
import { decideAccess, ACCESS_MESSAGES, type Invite } from "@bulklab/core";

export interface AuthUser {
  id: string;
  email: string;
}

/** Verifica o token no provedor de autenticação e busca o convite. */
export interface AuthGateway {
  userFromToken(token: string): Promise<AuthUser | null>;
  inviteForEmail(email: string): Promise<Invite | null>;
}

export function createApp(gateway: AuthGateway) {
  const app = new Hono();

  app.get("/health", (c) => c.json({ status: "ok", service: "bulklab-api" }));

  app.get("/me", async (c) => {
    const header = c.req.header("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const user = token ? await gateway.userFromToken(token) : null;
    const invite = user ? await gateway.inviteForEmail(user.email) : null;
    const decision = decideAccess(user?.email, invite);
    if (!decision.allowed) {
      return c.json(
        { allowed: false, reason: decision.reason, message: ACCESS_MESSAGES[decision.reason] },
        user ? 403 : 401,
      );
    }
    return c.json({ allowed: true, user: { id: user!.id, email: user!.email } });
  });

  return app;
}
