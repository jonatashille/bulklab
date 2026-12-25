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
