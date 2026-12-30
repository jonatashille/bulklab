import { expect, test, type Page } from "@playwright/test";

// Auditoria (29/12/2026) com Supabase mockado: dono abre pelo
// Perfil (ao lado de Convites), vê os eventos das ações — inclusive
// convidar/revogar feitos na tela de Convites, que o mock grava
// como o trigger do banco gravaria —, filtra por funcionalidade,
// criticidade, data, pessoa e busca, e carrega mais páginas.
// Convidado comum não vê nem a entrada. A trava de verdade é a
// RLS/RPC da migração.

interface FakeEvent {
  id: string;
  actor_id: string;
  actor_email: string;
  actor_name: string;
  action: string;
  feature: string;
  severity: string;
  item_type: string;
  item_id: string;
  item_name: string;
  details: Record<string, unknown>;
  created_at: string;
}

const DAY = 24 * 60 * 60 * 1000;

function daysAgo(days: number): string {
  const date = new Date(Date.now() - days * DAY);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
}

function isoDate(daysAgoCount: number): string {
  const date = new Date(Date.now() - daysAgoCount * DAY);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

async function signIn(
  page: Page, email: string, isAdmin: boolean, events: FakeEvent[],
) {
  const invites = [
    {
      email: "dono@example.com", status: "approved",
      created_at: daysAgo(4), has_entered: true, is_admin: true,
    },
    {
      email: "amigo@example.com", status: "approved",
      created_at: daysAgo(2), has_entered: true, is_admin: false,
    },
  ];
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: {
          id: "00000000-0000-0000-0000-000000000001", email,
          aud: "authenticated", role: "authenticated",
          user_metadata: { full_name: "Dono Teste" },
        },
      }),
    ] as const,
  );
  await page.route("**/rest/v1/*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/register_first_access", (route) =>
    route.fulfill({ json: true }));
  await page.route("**/rest/v1/rpc/is_app_admin", (route) =>
    route.fulfill({ json: isAdmin }));
  await page.route("**/rest/v1/rpc/list_invites", (route) =>
    route.fulfill({ json: invites }));
  await page.route("**/rest/v1/rpc/invite_user", async (route) => {
    const body = route.request().postDataJSON() as { p_email: string };
    invites.push({
      email: body.p_email, status: "approved",
      created_at: new Date().toISOString(), has_entered: false,
      is_admin: false,
    });
    events.push({
      id: `evt-invite-${body.p_email}`, actor_id: "dono",
      actor_email: "dono@example.com", actor_name: "Dono Teste",
      action: "invite_created", feature: "acessos", severity: "atencao",
      item_type: "invite", item_id: body.p_email, item_name: body.p_email,
      details: {}, created_at: new Date().toISOString(),
    });
    await route.fulfill({ json: body.p_email });
  });
  await page.route("**/rest/v1/rpc/revoke_invite", async (route) => {
    const body = route.request().postDataJSON() as { p_email: string };
    const target = invites.find((invite) => invite.email === body.p_email);
    if (target) target.status = "revoked";
    events.push({
      id: `evt-revoke-${body.p_email}`, actor_id: "dono",
      actor_email: "dono@example.com", actor_name: "Dono Teste",
      action: "invite_revoked", feature: "acessos", severity: "atencao",
      item_type: "invite", item_id: body.p_email, item_name: body.p_email,
      details: {}, created_at: new Date().toISOString(),
    });
    await route.fulfill({ json: body.p_email });
  });
  await page.route("**/rest/v1/rpc/audit_actors", (route) => {
    const byEmail = new Map<string, { actor_email: string;
      actor_name: string; event_count: number }>();
    for (const event of events) {
      const current = byEmail.get(event.actor_email);
      if (current) current.event_count += 1;
      else {
        byEmail.set(event.actor_email, {
          actor_email: event.actor_email, actor_name: event.actor_name,
          event_count: 1,
        });
      }
    }
    return route.fulfill({ json: [...byEmail.values()] });
  });
  await page.route("**/rest/v1/rpc/list_audit_events", async (route) => {
    const body = route.request().postDataJSON() as {
      p_feature: string | null; p_severity: string | null;
      p_from: string | null; p_to: string | null;
      p_actor_email: string | null; p_search: string | null;
      p_limit: number; p_offset: number;
    };
    const filtered = [...events]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .filter((event) =>
        (!body.p_feature || event.feature === body.p_feature)
        && (!body.p_severity
          || (body.p_severity === "critical"
            ? event.severity === "critico"
            : event.severity !== "normal"))
        && (!body.p_from || event.created_at >= body.p_from)
        && (!body.p_to || event.created_at < body.p_to)
        && (!body.p_actor_email
          || event.actor_email === body.p_actor_email)
        && (!body.p_search || normalize(
          `${event.actor_name} ${event.actor_email} ${event.item_name} `
          + `${event.action} ${JSON.stringify(event.details)}`,
        ).includes(normalize(body.p_search))));
    const pageRows = filtered
      .slice(body.p_offset, body.p_offset + body.p_limit)
      .map((event) => ({ ...event, total_count: filtered.length }));
    await route.fulfill({ json: pageRows });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".area-nav")
    .getByRole("button", { name: "Perfil" }).click();
}

function seedEvents(): FakeEvent[] {
  const friend = {
    actor_id: "amigo", actor_email: "amigo@example.com",
    actor_name: "Amigo Teste",
  };
  const owner = {
    actor_id: "dono", actor_email: "dono@example.com",
    actor_name: "Dono Teste",
  };
  return [
    {
      ...friend, id: "e1", action: "record_deleted",
      feature: "exclusoes", severity: "critico", item_type: "record",
      item_id: "r1", item_name: "Supino Reto",
      details: { recorded_on: isoDate(1), plan_name: "Protocol Black" },
      created_at: daysAgo(0),
    },
    {
      ...owner, id: "e2", action: "model_global_on",
      feature: "modelos", severity: "atencao", item_type: "model",
      item_id: "m1", item_name: "Protocol Black", details: {},
      created_at: daysAgo(0),
    },
    {
      ...friend, id: "e3", action: "plan_cloned",
      feature: "planilhas", severity: "normal", item_type: "plan",
      item_id: "p1", item_name: "Protocol Black (minha)",
      details: { source_name: "Protocol Black", source_kind: "model" },
      created_at: daysAgo(1),
    },
    {
      ...friend, id: "e4", action: "model_edited",
      feature: "modelos", severity: "normal", item_type: "model",
      item_id: "m2", item_name: "Modelo do Amigo",
      details: { changes: 3, last_change: "exercício alterado" },
      created_at: daysAgo(3),
    },
    {
      ...friend, id: "e5", action: "first_access",
      feature: "acessos", severity: "atencao", item_type: "user",
      item_id: "amigo", item_name: "amigo@example.com", details: {},
      created_at: daysAgo(20),
    },
    {
      ...owner, id: "e6", action: "execution_started",
      feature: "planilhas", severity: "normal", item_type: "execution",
      item_id: "x1", item_name: "Protocol Black", details: {},
      created_at: daysAgo(20),
    },
  ];
}

test("dono vê auditoria das ações e filtra de todo jeito", async ({ page }) => {
  const events = seedEvents();
  await signIn(page, "dono@example.com", true, events);

  // Ações reais na tela de Convites geram evento (mock = trigger).
  await page.getByRole("button", { name: "Convites" }).click();
  const invites = page.getByRole("region", { name: "Convites" });
  await invites.getByLabel("E-mail de quem vai entrar")
    .fill("novo@example.com");
  await invites.getByRole("button", { name: "Convidar" }).click();
  await expect(invites.getByText(/Convite criado/)).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await invites.locator(".invites-item", { hasText: "amigo@example.com" })
    .getByRole("button", { name: "Revogar" }).click();
  await expect(invites.getByText(/Acesso de amigo@example.com revogado/))
    .toBeVisible();
  await page.getByRole("button", { name: "‹ Perfil" }).click();

  await page.getByRole("button", { name: "Auditoria" }).click();
  await expect(page.getByRole("heading", { name: "Auditoria" })).toBeVisible();
  const audit = page.getByRole("region", { name: "Auditoria" });
  await expect(audit.getByText("8 evento(s)")).toBeVisible();
  await expect(audit.getByRole("heading", { name: "Hoje" })).toBeVisible();
  await expect(audit.getByRole("heading", { name: "Ontem" })).toBeVisible();
  await expect(audit.getByText(
    "Dono Teste convidou novo@example.com")).toBeVisible();
  await expect(audit.getByText(
    "Dono Teste revogou o acesso de amigo@example.com")).toBeVisible();
  await expect(audit.getByText(/Amigo Teste apagou o registro de Supino Reto/))
    .toBeVisible();
  await expect(audit.getByText(
    "Dono Teste ligou o global do modelo Protocol Black")).toBeVisible();
  await expect(audit.getByText(
    "Amigo Teste clonou o modelo Protocol Black como Protocol Black (minha)"))
    .toBeVisible();
  await expect(audit.getByText(/3 alterações agrupadas/)).toBeVisible();
  await expect(audit.getByText("Amigo Teste entrou pela primeira vez"))
    .toBeVisible();
  await expect(audit.locator(".audit-badge-critico")).toHaveCount(1);
  await expect(audit.locator(".audit-badge-atencao")).toHaveCount(4);

  // Funcionalidade: Exclusões só mostra o crítico de apagar.
  await audit.getByRole("group", { name: "Funcionalidade" })
    .getByRole("button", { name: "Exclusões" }).click();
  await expect(audit.getByText("1 evento(s) com esses filtros")).toBeVisible();
  await expect(audit.locator(".audit-item")).toHaveCount(1);
  await audit.getByRole("group", { name: "Funcionalidade" })
    .getByRole("button", { name: "Tudo" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(8);

  // Criticidade: só crítico, depois atenção e crítico.
  await audit.getByRole("group", { name: "Criticidade" })
    .getByRole("button", { name: "Só crítico" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(1);
  await audit.getByRole("group", { name: "Criticidade" })
    .getByRole("button", { name: "Atenção e crítico" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(5);
  await audit.getByRole("group", { name: "Criticidade" })
    .getByRole("button", { name: "Todas" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(8);

  // Data: Hoje, 7 dias e período personalizado.
  const period = audit.getByRole("group", { name: "Período da auditoria" });
  await period.getByRole("button", { name: "Hoje" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(4);
  await period.getByRole("button", { name: "7 dias" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(6);
  await period.getByRole("button", { name: "30 dias" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(8);
  await period.getByRole("button", { name: "Personalizado" }).click();
  await audit.getByLabel("Período da auditoria: data inicial")
    .fill(isoDate(21));
  await audit.getByLabel("Período da auditoria: data final")
    .fill(isoDate(19));
  await expect(audit.locator(".audit-item")).toHaveCount(2);
  await period.getByRole("button", { name: "Tudo" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(8);

  // Pessoa + busca combinando.
  await audit.getByLabel("Pessoa").selectOption("amigo@example.com");
  await expect(audit.locator(".audit-item")).toHaveCount(4);
  await audit.getByLabel("Buscar na auditoria").fill("supino");
  await expect(audit.locator(".audit-item")).toHaveCount(1);
  await audit.getByLabel("Buscar na auditoria").fill("nada aqui");
  await expect(audit.getByText("Nenhum evento com esses filtros."))
    .toBeVisible();
  await audit.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(8);

  // Voltar cai no Perfil, com as duas entradas do dono.
  await page.getByRole("button", { name: "‹ Perfil" }).click();
  await expect(page.getByRole("button", { name: "Convites" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Auditoria" })).toBeVisible();
});

test("auditoria vazia explica que começa daqui para frente", async ({ page }) => {
  await signIn(page, "dono@example.com", true, []);
  await page.getByRole("button", { name: "Auditoria" }).click();
  const audit = page.getByRole("region", { name: "Auditoria" });
  await expect(audit.getByText(/Nenhum evento ainda/)).toBeVisible();
  await expect(audit.getByText(/não é inventado/)).toBeVisible();
});

test("auditoria pagina com Carregar mais", async ({ page }) => {
  const events: FakeEvent[] = Array.from({ length: 55 }, (_, i) => ({
    id: `bulk-${i}`, actor_id: "amigo",
    actor_email: "amigo@example.com", actor_name: "Amigo Teste",
    action: "plan_created", feature: "planilhas", severity: "normal",
    item_type: "plan", item_id: `p${i}`, item_name: `Planilha ${i}`,
    details: {}, created_at: daysAgo(i % 10),
  }));
  await signIn(page, "dono@example.com", true, events);
  await page.getByRole("button", { name: "Auditoria" }).click();
  const audit = page.getByRole("region", { name: "Auditoria" });
  await expect(audit.getByText("55 evento(s)")).toBeVisible();
  await expect(audit.locator(".audit-item")).toHaveCount(50);
  await audit.getByRole("button", { name: "Carregar mais" }).click();
  await expect(audit.locator(".audit-item")).toHaveCount(55);
  await expect(audit.getByRole("button", { name: "Carregar mais" }))
    .toHaveCount(0);
});

test("convidado comum não vê nem a entrada da auditoria", async ({ page }) => {
  await signIn(page, "amigo@example.com", false, seedEvents());
  await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Auditoria" }))
    .toHaveCount(0);
  await expect(page.getByRole("region", { name: "Auditoria" }))
    .toHaveCount(0);
  await expect(page.getByRole("button", { name: "Convites" }))
    .toHaveCount(0);
});
