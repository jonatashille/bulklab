import { describe, expect, it } from "vitest";
import { createApp, type AuthGateway } from "./app.js";

const gateway: AuthGateway = {
  async userFromToken(token) {
    if (token === "token-aprovado") return { id: "1", email: "dono@example.com" };
    if (token === "token-sem-convite") return { id: "2", email: "visita@example.com" };
    if (token === "token-pendente") return { id: "3", email: "pendente@example.com" };
    return null;
  },
  async inviteForEmail(email, token) {
    // Como no banco: sem o token do usuário a consulta de
    // convites volta vazia (grant só para authenticated + RLS).
    if (!token) return null;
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
    selfCheck: async () => ({ secretOk: true, vapidPairOk: true }),
    sendTest: async (userId: string) =>
      userId === "1"
        ? { sent: 1, total: 1, statuses: [201], details: [""] }
        : { sent: 0, total: 0, statuses: [], details: [] },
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
    expect(await res.json())
      .toEqual({ sent: 1, total: 1, statuses: [201], details: [""] });
  });
});

describe("push: falha do teste explica o motivo", () => {
  const headers = { Authorization: "Bearer token-aprovado" };

  it("assinatura expirada devolve 502 com motivo e códigos", async () => {
    const appExpired = createApp(gateway, {
      publicKey: "chave-publica",
      runDailyNotifications: async () => ({ sent: 0, skipped: 0 }),
    selfCheck: async () => ({ secretOk: true, vapidPairOk: true }),
      sendTest: async () => ({ sent: 0, total: 1, statuses: [410], details: [""] }),
    });
    const res = await appExpired.request("/push/test", {
      method: "POST", headers,
    });
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.statuses).toEqual([410]);
    expect(body.error).toContain("expirou");
  });

  it("chave divergente devolve 502 com detalhe do serviço", async () => {
    const appMismatch = createApp(gateway, {
      publicKey: "chave-publica",
      runDailyNotifications: async () => ({ sent: 0, skipped: 0 }),
      selfCheck: async () => ({ secretOk: true, vapidPairOk: true }),
      sendTest: async () => ({
        sent: 0, total: 1, statuses: [403],
        details: ["VAPID credentials do not correspond"],
      }),
    });
    const res = await appMismatch.request("/push/test", {
      method: "POST", headers,
    });
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.statuses).toEqual([403]);
    expect(body.error).toContain("chave do servidor");
    expect(body.error).toContain("do not correspond");
  });

  it("sem aparelho assinado devolve 409 com motivo", async () => {
    const appEmpty = createApp(gateway, {
      publicKey: "chave-publica",
      runDailyNotifications: async () => ({ sent: 0, skipped: 0 }),
    selfCheck: async () => ({ secretOk: true, vapidPairOk: true }),
      sendTest: async () => ({ sent: 0, total: 0, statuses: [], details: [] }),
    });
    const res = await appEmpty.request("/push/test", {
      method: "POST", headers,
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Nenhum aparelho assinado");
  });

  it("erro interno vira 502 com motivo, não 500 sem corpo", async () => {
    const appBroken = createApp(gateway, {
      publicKey: "chave-publica",
      runDailyNotifications: async () => ({ sent: 0, skipped: 0 }),
    selfCheck: async () => ({ secretOk: true, vapidPairOk: true }),
      sendTest: async () => {
        throw new Error("RPC respondeu 400");
      },
    });
    const res = await appBroken.request("/push/test", {
      method: "POST", headers,
    });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("preparar o envio");
  });
});

describe("push: auto-checagem", () => {
  it("sem configuração responde 503", async () => {
    expect((await app.request("/push/self-check")).status).toBe(503);
  });

  it("segredo e par VAPID conferindo", async () => {
    const appOk = createApp(gateway, {
      publicKey: "chave-publica",
      runDailyNotifications: async () => ({ sent: 0, skipped: 0 }),
      selfCheck: async () => ({ secretOk: true, vapidPairOk: true }),
      sendTest: async () => ({ sent: 0, total: 0, statuses: [], details: [] }),
    });
    const res = await appOk.request("/push/self-check");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      configured: true, secretOk: true, vapidPairOk: true,
    });
  });
});
