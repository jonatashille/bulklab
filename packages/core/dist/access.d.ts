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
