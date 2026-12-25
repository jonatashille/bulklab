export type InviteStatus = "pending" | "approved" | "revoked";

export interface Invite {
  email: string;
  status: InviteStatus;
}

export type AccessDecision =
  | { allowed: true }
  | { allowed: false; reason: "no-session" | "no-invite" | "invite-pending" | "invite-revoked" };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Regra de acesso do BulkLab: entrar exige sessão válida E convite
 * aprovado para o e-mail da conta. Sem cadastro aberto.
 */
export function decideAccess(
  sessionEmail: string | null | undefined,
  invite: Invite | null | undefined,
): AccessDecision {
  if (!sessionEmail || normalizeEmail(sessionEmail) === "") {
    return { allowed: false, reason: "no-session" };
  }
  if (!invite || normalizeEmail(invite.email) !== normalizeEmail(sessionEmail)) {
    return { allowed: false, reason: "no-invite" };
  }
  if (invite.status === "pending") {
    return { allowed: false, reason: "invite-pending" };
  }
  if (invite.status === "revoked") {
    return { allowed: false, reason: "invite-revoked" };
  }
  return { allowed: true };
}

export const ACCESS_MESSAGES: Record<string, string> = {
  "no-session": "Entre com sua conta Google para continuar.",
  "no-invite": "O BulkLab é só por convite. Peça um convite ao dono do app.",
  "invite-pending": "Seu convite ainda está aguardando aprovação.",
  "invite-revoked": "Seu acesso foi revogado. Fale com o dono do app.",
};
