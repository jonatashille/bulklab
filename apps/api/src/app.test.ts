import { describe, expect, it } from "vitest";
import { createApp, type AuthGateway } from "./app.js";

const gateway: AuthGateway = {
  async userFromToken(token) {
    if (token === "token-aprovado") return { id: "1", email: "dono@example.com" };
    if (token === "token-sem-convite") return { id: "2", email: "visita@example.com" };
    if (token === "token-pendente") return { id: "3", email: "pendente@example.com" };
    return null;
  },
  async inviteForEmail(email) {
    if (email === "dono@example.com") return { email, status: "approved" };
    if (email === "pendente@example.com") return { email, status: "pending" };
    return null;
  },
};

const app = createApp(gateway);

describe("GET /health", () => {
  it("responde ok", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", service: "bulklab-api" });
  });
});

describe("GET /me", () => {
  it("sem token retorna 401", async () => {
    const res = await app.request("/me");
    expect(res.status).toBe(401);
    expect((await res.json()).reason).toBe("no-session");
  });
  it("token inválido retorna 401", async () => {
    const res = await app.request("/me", { headers: { Authorization: "Bearer x" } });
    expect(res.status).toBe(401);
  });
  it("usuário sem convite retorna 403", async () => {
    const res = await app.request("/me", { headers: { Authorization: "Bearer token-sem-convite" } });
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("no-invite");
  });
  it("convite pendente retorna 403", async () => {
    const res = await app.request("/me", { headers: { Authorization: "Bearer token-pendente" } });
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("invite-pending");
  });
  it("convite aprovado retorna o usuário", async () => {
    const res = await app.request("/me", { headers: { Authorization: "Bearer token-aprovado" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ allowed: true, user: { id: "1", email: "dono@example.com" } });
  });
});

describe("push", () => {
  const push = {
    publicKey: "chave-publica",
    runDailyNotifications: async () => ({ sent: 0, skipped: 0 }),
    sendTest: async (userId: string) =>
      userId === "1" ? { sent: 1, total: 1 } : { sent: 0, total: 0 },
  };
  const appWithPush = createApp(gateway, push);

  it("sem configuração responde 503", async () => {
    expect((await app.request("/push/public-key")).status).toBe(503);
    expect((await app.request("/push/test", { method: "POST" })).status)
      .toBe(503);
  });

  it("entrega a chave pública", async () => {
    const res = await appWithPush.request("/push/public-key");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ publicKey: "chave-publica" });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("teste exige usuário aprovado", async () => {
    const anonymous = await appWithPush.request("/push/test", {
      method: "POST",
    });
    expect(anonymous.status).toBe(401);
    const denied = await appWithPush.request("/push/test", {
      method: "POST",
      headers: { Authorization: "Bearer token-sem-convite" },
    });
    expect(denied.status).toBe(403);
  });

  it("teste do aprovado envia para os aparelhos dele", async () => {
    const res = await appWithPush.request("/push/test", {
      method: "POST",
      headers: { Authorization: "Bearer token-aprovado" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 1, total: 1 });
  });
});
