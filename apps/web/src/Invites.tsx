import { useCallback, useEffect, useState } from "react";
import {
  canManageInvites, canRevokeInvite, inviteStatusLabel,
  validateInviteEmail, type ManagedInvite,
} from "@bulklab/core";
import { supabase } from "./supabase";

// Tela própria de Convites (28/12/2026), aberta pela entrada no
// Perfil, visível só para o dono. Quem decide é o banco
// (is_app_admin + RPCs security definer); aqui a tela nem aparece
// para convidado comum. Sem e-mail automático: o dono avisa a
// pessoa e manda o endereço do app.

interface InviteRow {
  email: string;
  status: ManagedInvite["status"];
  created_at: string;
  has_entered: boolean;
  is_admin: boolean;
}

function toManaged(row: InviteRow): ManagedInvite {
  return {
    email: row.email,
    status: row.status,
    createdAt: row.created_at,
    hasEntered: row.has_entered,
    isAdmin: row.is_admin,
  };
}

export default function Invites({ currentEmail }: { currentEmail: string }) {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [invites, setInvites] = useState<ManagedInvite[]>([]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("list_invites");
    if (loadError) {
      setError("Não consegui carregar os convites agora.");
      return;
    }
    setInvites(((data ?? []) as InviteRow[]).map(toManaged));
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.rpc("is_app_admin");
      if (cancelled) return;
      const admin = data === true;
      setIsAdmin(admin);
      if (canManageInvites(admin)) await load();
    })();
    return () => { cancelled = true; };
  }, [load]);

  if (!canManageInvites(isAdmin === true)) return null;

  const invite = async () => {
    if (!supabase || busy) return;
    setError(null);
    setNotice(null);
    const validation = validateInviteEmail(email, invites);
    if (!validation.ok) {
      setError(validation.error === "duplicate"
        ? "Este e-mail já tem convite."
        : "Digite um e-mail válido para convidar.");
      return;
    }
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("invite_user", {
      p_email: validation.email,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message || "Não consegui criar o convite agora.");
      return;
    }
    setEmail("");
    setNotice(
      `Convite criado para ${validation.email}. Avise a pessoa e mande `
      + "o endereço do app; ela entra com o Google desse e-mail.",
    );
    await load();
  };

  const revoke = async (target: ManagedInvite) => {
    if (!supabase || busy) return;
    const warning = target.hasEntered
      ? `Revogar o acesso de ${target.email}? Ela não entra mais no app; `
        + "os dados dela ficam guardados e voltam se for reconvidada."
      : `Revogar o convite de ${target.email}? Ela não vai conseguir entrar.`;
    if (!window.confirm(warning)) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("revoke_invite", {
      p_email: target.email,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message || "Não consegui revogar agora.");
      return;
    }
    setNotice(`Acesso de ${target.email} revogado.`);
    await load();
  };

  return (
    <section className="invites" aria-label="Convites">
      <p className="hint">
        Quem você convidar entra com o Google daquele e-mail.
        Não vai e-mail automático: avise a pessoa e mande o
        endereço do app.
      </p>
      <div className="invites-form">
        <label>
          E-mail de quem vai entrar
          <input
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="pessoa@exemplo.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void invite();
            }}
          />
        </label>
        <button type="button" disabled={busy} onClick={() => void invite()}>
          Convidar
        </button>
      </div>
      {error && <p className="invites-error" role="alert">{error}</p>}
      {notice && <p className="invites-notice" role="status">{notice}</p>}
      <ul className="invites-list">
        {invites.map((item) => (
          <li key={item.email} className="invites-item">
            <div className="invites-who">
              <span className="invites-email">{item.email}</span>
              <span className="hint">
                {inviteStatusLabel(item)}
                {item.isAdmin ? " · dono" : ""}
                {" · convite de "}
                {new Date(item.createdAt).toLocaleDateString("pt-BR")}
              </span>
            </div>
            {canRevokeInvite(item, currentEmail) && (
              <button type="button" className="ghost" disabled={busy}
                onClick={() => void revoke(item)}>
                Revogar
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
