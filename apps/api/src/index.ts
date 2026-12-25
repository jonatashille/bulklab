import { createApp, type AuthGateway } from "./app.js";
import type { Invite } from "@bulklab/core";

interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

function supabaseGateway(env: Env): AuthGateway {
  const headers = (token?: string) => ({
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token ?? env.SUPABASE_ANON_KEY}`,
  });
  return {
    async userFromToken(token) {
      const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: headers(token) });
      if (!res.ok) return null;
      const data = (await res.json()) as { id: string; email?: string };
      return data.email ? { id: data.id, email: data.email } : null;
    },
    async inviteForEmail(email) {
      const url = `${env.SUPABASE_URL}/rest/v1/invites?select=email,status&email=eq.${encodeURIComponent(email.toLowerCase())}`;
      const res = await fetch(url, { headers: headers() });
      if (!res.ok) return null;
      const rows = (await res.json()) as Invite[];
      return rows[0] ?? null;
    },
  };
}

export default {
  fetch(request: Request, env: Env) {
    return createApp(supabaseGateway(env)).fetch(request);
  },
};
