import { describe, expect, it } from "vitest";
import { decideAccess, normalizeEmail, ACCESS_MESSAGES } from "./access.js";
describe("normalizeEmail", () => {
    it("remove espaços e baixa a caixa", () => {
        expect(normalizeEmail("  Jonatas@Example.COM ")).toBe("jonatas@example.com");
    });
});
describe("decideAccess", () => {
    it("sem sessão não entra", () => {
        expect(decideAccess(null, null)).toEqual({ allowed: false, reason: "no-session" });
        expect(decideAccess(undefined, { email: "a@b.com", status: "approved" })).toEqual({ allowed: false, reason: "no-session" });
        expect(decideAccess("   ", null)).toEqual({ allowed: false, reason: "no-session" });
    });
    it("com sessão mas sem convite não entra", () => {
        expect(decideAccess("a@b.com", null)).toEqual({ allowed: false, reason: "no-invite" });
        expect(decideAccess("a@b.com", undefined)).toEqual({ allowed: false, reason: "no-invite" });
    });
    it("convite de outro e-mail não vale", () => {
        expect(decideAccess("a@b.com", { email: "outro@b.com", status: "approved" })).toEqual({ allowed: false, reason: "no-invite" });
    });
    it("convite pendente não entra", () => {
        expect(decideAccess("a@b.com", { email: "a@b.com", status: "pending" })).toEqual({ allowed: false, reason: "invite-pending" });
    });
    it("convite revogado não entra", () => {
        expect(decideAccess("a@b.com", { email: "a@b.com", status: "revoked" })).toEqual({ allowed: false, reason: "invite-revoked" });
    });
    it("convite aprovado entra, ignorando caixa e espaços", () => {
        expect(decideAccess(" A@B.com ", { email: "a@b.com", status: "approved" })).toEqual({ allowed: true });
    });
    it("toda recusa tem mensagem para o usuário", () => {
        for (const reason of ["no-session", "no-invite", "invite-pending", "invite-revoked"]) {
            expect(ACCESS_MESSAGES[reason]).toBeTruthy();
        }
    });
});
