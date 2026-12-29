export function normalizeEmail(email) {
    return email.trim().toLowerCase();
}
/**
 * Regra de acesso do BulkLab: entrar exige sessão válida E convite
 * aprovado para o e-mail da conta. Sem cadastro aberto.
 */
export function decideAccess(sessionEmail, invite) {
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
export const ACCESS_MESSAGES = {
    "no-session": "Entre com sua conta Google para continuar.",
    "no-invite": "O BulkLab é só por convite. Peça um convite ao dono do app.",
    "invite-pending": "Seu convite ainda está aguardando aprovação.",
    "invite-revoked": "Seu acesso foi revogado. Fale com o dono do app.",
};
function metadataText(sources, keys) {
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
export function profileIdentity(user) {
    const sources = [];
    if (user?.user_metadata)
        sources.push(user.user_metadata);
    for (const identity of user?.identities ?? []) {
        if (identity.identity_data)
            sources.push(identity.identity_data);
    }
    let name = metadataText(sources, ["full_name", "name"]);
    if (!name) {
        const given = metadataText(sources, ["given_name"]);
        const family = metadataText(sources, ["family_name"]);
        name = [given, family].filter(Boolean).join(" ") || null;
    }
    const avatar = metadataText(sources, ["avatar_url", "picture"]);
    let avatarUrl = null;
    if (avatar) {
        try {
            const url = new URL(avatar);
            if (url.protocol === "https:" || url.protocol === "http:") {
                avatarUrl = url.toString();
            }
        }
        catch { /* foto inválida: fica a reserva */ }
    }
    return { name, avatarUrl };
}
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Formato de e-mail aceito para convite, já normalizado. */
export function isValidEmail(email) {
    const normalized = normalizeEmail(email);
    return normalized.length <= 254 && EMAIL_PATTERN.test(normalized);
}
/**
 * Valida um convite novo contra os existentes: formato, caixa
 * normalizada e duplicado. Convite revogado não é duplicado —
 * convidar de novo reativa o acesso da pessoa.
 */
export function validateInviteEmail(input, existing) {
    const email = normalizeEmail(input);
    if (!isValidEmail(email))
        return { ok: false, error: "invalid" };
    const found = existing.find((invite) => normalizeEmail(invite.email) === email);
    if (found && found.status !== "revoked") {
        return { ok: false, error: "duplicate" };
    }
    return { ok: true, email, reactivate: found !== undefined };
}
/** Só o dono (admin) gerencia convites; convidado comum, não. */
export function canManageInvites(isAdmin) {
    return isAdmin;
}
/**
 * Revogar vale para convite ativo de outra pessoa. O dono não
 * revoga a si mesmo nem outro admin pela tela — isso travaria o
 * acesso de quem gerencia os convites.
 */
export function canRevokeInvite(invite, currentEmail) {
    return invite.status !== "revoked"
        && !invite.isAdmin
        && normalizeEmail(invite.email) !== normalizeEmail(currentEmail);
}
/** Rótulo do convite na lista do Perfil. */
export function inviteStatusLabel(invite) {
    if (invite.status === "revoked")
        return "revogado";
    if (invite.status === "pending")
        return "aguardando aprovação";
    return invite.hasEntered ? "já entrou" : "aguardando entrar";
}
