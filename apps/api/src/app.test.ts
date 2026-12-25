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
