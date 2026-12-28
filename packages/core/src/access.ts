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

/** Nome e foto para a tela de Perfil, vindos da conta Google. */
export interface ProfileIdentity {
  name: string | null;
  avatarUrl: string | null;
}

function metadataText(
  sources: Record<string, unknown>[], keys: string[],
): string | null {
  for (const source of sources) {
    for (const key of keys) {
      const value = source[key];
      if (typeof value === "string" && value.trim() !== "") {
        return value.trim();
      }
    }
  }
  return null;
}

/**
 * Identidade da tela de Perfil a partir do usuário do Supabase Auth
 * (login Google): nome e sobrenome de `full_name`/`name` (ou
 * `given_name` + `family_name`) e foto de `avatar_url`/`picture`,
 * primeiro dos metadados do usuário e depois dos dados da
 * identidade. Sem foto/nome utilizável, null — a tela mantém o
 * ícone e o nome BulkLab como reserva.
 */
export function profileIdentity(user: {
  user_metadata?: Record<string, unknown> | null;
  identities?: { identity_data?: Record<string, unknown> | null }[] | null;
} | null | undefined): ProfileIdentity {
  const sources: Record<string, unknown>[] = [];
  if (user?.user_metadata) sources.push(user.user_metadata);
  for (const identity of user?.identities ?? []) {
    if (identity.identity_data) sources.push(identity.identity_data);
  }
  let name = metadataText(sources, ["full_name", "name"]);
  if (!name) {
    const given = metadataText(sources, ["given_name"]);
    const family = metadataText(sources, ["family_name"]);
    name = [given, family].filter(Boolean).join(" ") || null;
  }
  const avatar = metadataText(sources, ["avatar_url", "picture"]);
  let avatarUrl: string | null = null;
  if (avatar) {
    try {
      const url = new URL(avatar);
      if (url.protocol === "https:" || url.protocol === "http:") {
        avatarUrl = url.toString();
      }
    } catch { /* foto inválida: fica a reserva */ }
  }
  return { name, avatarUrl };
}
