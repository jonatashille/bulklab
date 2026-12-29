export type InviteStatus = "pending" | "approved" | "revoked";
export interface Invite {
    email: string;
    status: InviteStatus;
}
export type AccessDecision = {
    allowed: true;
} | {
    allowed: false;
    reason: "no-session" | "no-invite" | "invite-pending" | "invite-revoked";
};
export declare function normalizeEmail(email: string): string;
/**
 * Regra de acesso do BulkLab: entrar exige sessão válida E convite
 * aprovado para o e-mail da conta. Sem cadastro aberto.
 */
export declare function decideAccess(sessionEmail: string | null | undefined, invite: Invite | null | undefined): AccessDecision;
export declare const ACCESS_MESSAGES: Record<string, string>;
/** Nome e foto para a tela de Perfil, vindos da conta Google. */
export interface ProfileIdentity {
    name: string | null;
    avatarUrl: string | null;
}
/**
 * Identidade da tela de Perfil a partir do usuário do Supabase Auth
 * (login Google): nome e sobrenome de `full_name`/`name` (ou
 * `given_name` + `family_name`) e foto de `avatar_url`/`picture`,
 * primeiro dos metadados do usuário e depois dos dados da
 * identidade. Sem foto/nome utilizável, null — a tela mantém o
 * ícone e o nome BulkLab como reserva.
 */
export declare function profileIdentity(user: {
    user_metadata?: Record<string, unknown> | null;
    identities?: {
        identity_data?: Record<string, unknown> | null;
    }[] | null;
} | null | undefined): ProfileIdentity;
/** Convite gerido pelo dono na tela de Perfil (28/12/2026). */
export interface ManagedInvite extends Invite {
    createdAt: string;
    hasEntered: boolean;
    isAdmin: boolean;
}
/** Formato de e-mail aceito para convite, já normalizado. */
export declare function isValidEmail(email: string): boolean;
export type InviteValidation = {
    ok: true;
    email: string;
    reactivate: boolean;
} | {
    ok: false;
    error: "invalid" | "duplicate";
};
/**
 * Valida um convite novo contra os existentes: formato, caixa
 * normalizada e duplicado. Convite revogado não é duplicado —
 * convidar de novo reativa o acesso da pessoa.
 */
export declare function validateInviteEmail(input: string, existing: readonly Invite[]): InviteValidation;
/** Só o dono (admin) gerencia convites; convidado comum, não. */
export declare function canManageInvites(isAdmin: boolean): boolean;
/**
 * Revogar vale para convite ativo de outra pessoa. O dono não
 * revoga a si mesmo nem outro admin pela tela — isso travaria o
 * acesso de quem gerencia os convites.
 */
export declare function canRevokeInvite(invite: ManagedInvite, currentEmail: string): boolean;
/** Rótulo do convite na lista do Perfil. */
export declare function inviteStatusLabel(invite: ManagedInvite): string;
/**
 * Client ID público do cliente Web do Google da homologação
 * (28/12/2026). Client ID não é segredo: ele vai no código do
 * front. Serve de padrão só na homologação e no desenvolvimento
 * local; produção usa o cliente dela, vindo da variável de build
 * VITE_GOOGLE_CLIENT_ID — sem ela, produção fica só com o login
 * por redirect, nunca com o cliente da homologação.
 */
export declare const HOMOLOG_GOOGLE_CLIENT_ID = "803188139947-tr1rka38qc5hjsavnus0teg024pghl2r.apps.googleusercontent.com";
/**
 * Qual Client ID o botão oficial do Google usa neste endereço:
 * o configurado no build (VITE_GOOGLE_CLIENT_ID) sempre vence;
 * sem configuração, só homologação/local caem no padrão acima.
 * Null = sem botão, login segue pelo redirect de reserva.
 */
export declare function resolveGoogleClientId(configured: string | null | undefined, hostname: string): string | null;
