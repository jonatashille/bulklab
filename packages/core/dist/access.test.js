import { describe, expect, it } from "vitest";
import { decideAccess, normalizeEmail, profileIdentity, ACCESS_MESSAGES, } from "./access.js";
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
describe("profileIdentity", () => {
    it("pega nome e foto dos metadados da conta Google", () => {
        expect(profileIdentity({
            user_metadata: {
                full_name: "  Jonatas Alexandre Hille ",
                avatar_url: "https://lh3.googleusercontent.com/foto.jpg",
            },
        })).toEqual({
            name: "Jonatas Alexandre Hille",
            avatarUrl: "https://lh3.googleusercontent.com/foto.jpg",
        });
    });
    it("aceita name/picture e monta nome de given + family", () => {
        expect(profileIdentity({
            user_metadata: { name: "Jonatas Hille", picture: "https://exemplo.com/f.png" },
        })).toEqual({ name: "Jonatas Hille", avatarUrl: "https://exemplo.com/f.png" });
        expect(profileIdentity({
            user_metadata: { given_name: "Jonatas", family_name: "Hille" },
        })).toEqual({ name: "Jonatas Hille", avatarUrl: null });
        expect(profileIdentity({
            user_metadata: { given_name: "Jonatas" },
        })).toEqual({ name: "Jonatas", avatarUrl: null });
    });
    it("cai para os dados da identidade quando os metadados não têm", () => {
        expect(profileIdentity({
            user_metadata: {},
            identities: [{ identity_data: null }, {
                    identity_data: {
                        full_name: "Jonatas Hille",
                        avatar_url: "https://lh3.googleusercontent.com/foto.jpg",
                    },
                }],
        })).toEqual({
            name: "Jonatas Hille",
            avatarUrl: "https://lh3.googleusercontent.com/foto.jpg",
        });
    });
    it("sem nome/foto utilizável, reserva (null)", () => {
        expect(profileIdentity(null)).toEqual({ name: null, avatarUrl: null });
        expect(profileIdentity(undefined)).toEqual({ name: null, avatarUrl: null });
        expect(profileIdentity({})).toEqual({ name: null, avatarUrl: null });
        expect(profileIdentity({
            user_metadata: { full_name: "   ", avatar_url: "não é url" },
            identities: null,
        })).toEqual({ name: null, avatarUrl: null });
        expect(profileIdentity({
            user_metadata: { avatar_url: "javascript:alert(1)" },
        })).toEqual({ name: null, avatarUrl: null });
        expect(profileIdentity({
            user_metadata: { full_name: 42, avatar_url: 42 },
        })).toEqual({ name: null, avatarUrl: null });
    });
});
