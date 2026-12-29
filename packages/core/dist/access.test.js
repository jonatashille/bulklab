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
import { canManageInvites, canRevokeInvite, inviteStatusLabel, isValidEmail, validateInviteEmail, } from "./access.js";
describe("isValidEmail", () => {
    it("aceita e-mail comum, ignorando caixa e espaços", () => {
        expect(isValidEmail(" Pessoa@Example.com ")).toBe(true);
    });
    it("recusa formato inválido", () => {
        for (const email of ["", "sem-arroba", "a@b", "a b@c.com", "@c.com", "a@.com"]) {
            expect(isValidEmail(email)).toBe(false);
        }
        expect(isValidEmail(`${"a".repeat(250)}@b.com`)).toBe(false);
    });
});
describe("validateInviteEmail", () => {
    const existing = [
        { email: "dentro@example.com", status: "approved" },
        { email: "pendente@example.com", status: "pending" },
        { email: "fora@example.com", status: "revoked" },
    ];
    it("normaliza e aceita e-mail novo", () => {
        expect(validateInviteEmail(" Novo@Example.com ", existing))
            .toEqual({ ok: true, email: "novo@example.com", reactivate: false });
    });
    it("barra duplicado aprovado ou pendente, em qualquer caixa", () => {
        expect(validateInviteEmail("DENTRO@example.com", existing))
            .toEqual({ ok: false, error: "duplicate" });
        expect(validateInviteEmail("pendente@example.com", existing))
            .toEqual({ ok: false, error: "duplicate" });
    });
    it("convidar revogado de novo reativa", () => {
        expect(validateInviteEmail("fora@example.com", existing))
            .toEqual({ ok: true, email: "fora@example.com", reactivate: true });
    });
    it("barra formato inválido", () => {
        expect(validateInviteEmail("não é e-mail", existing))
            .toEqual({ ok: false, error: "invalid" });
    });
});
describe("convites no Perfil: quem pode e rótulos", () => {
    const base = {
        email: "pessoa@example.com", status: "approved",
        createdAt: "2026-12-28T12:00:00Z", hasEntered: false, isAdmin: false,
    };
    it("só admin gerencia convites", () => {
        expect(canManageInvites(true)).toBe(true);
        expect(canManageInvites(false)).toBe(false);
    });
    it("revoga convite ativo de outra pessoa", () => {
        expect(canRevokeInvite(base, "dono@example.com")).toBe(true);
    });
    it("não revoga a si mesmo, outro admin nem já revogado", () => {
        expect(canRevokeInvite(base, " Pessoa@Example.com ")).toBe(false);
        expect(canRevokeInvite({ ...base, isAdmin: true }, "dono@example.com")).toBe(false);
        expect(canRevokeInvite({ ...base, status: "revoked" }, "dono@example.com")).toBe(false);
    });
    it("rótulo por status e uso", () => {
        expect(inviteStatusLabel(base)).toBe("aguardando entrar");
        expect(inviteStatusLabel({ ...base, hasEntered: true })).toBe("já entrou");
        expect(inviteStatusLabel({ ...base, status: "pending" })).toBe("aguardando aprovação");
        expect(inviteStatusLabel({ ...base, status: "revoked", hasEntered: true })).toBe("revogado");
    });
});
import { HOMOLOG_GOOGLE_CLIENT_ID, resolveGoogleClientId, } from "./access.js";
describe("resolveGoogleClientId (botão oficial do Google)", () => {
    it("configurado no build vence, em qualquer endereço", () => {
        expect(resolveGoogleClientId(" prod.apps.googleusercontent.com ", "bulklab.pages.dev"))
            .toBe("prod.apps.googleusercontent.com");
        expect(resolveGoogleClientId("outro", "bulklab-homolog.pages.dev"))
            .toBe("outro");
    });
    it("sem configuração, homologação e local usam o padrão", () => {
        for (const host of ["bulklab-homolog.pages.dev", "localhost", "127.0.0.1", "LOCALHOST"]) {
            expect(resolveGoogleClientId(undefined, host)).toBe(HOMOLOG_GOOGLE_CLIENT_ID);
            expect(resolveGoogleClientId("  ", host)).toBe(HOMOLOG_GOOGLE_CLIENT_ID);
        }
    });
    it("produção sem configuração fica sem botão (só redirect)", () => {
        expect(resolveGoogleClientId(undefined, "bulklab.pages.dev")).toBeNull();
        expect(resolveGoogleClientId(null, "app.exemplo.com")).toBeNull();
        expect(resolveGoogleClientId("", "")).toBeNull();
    });
});
