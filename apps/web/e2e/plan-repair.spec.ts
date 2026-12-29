import { expect, test } from "@playwright/test";

// Reparo de 28/12/2026: planilha com semanas registradas marcada
// como modelo/arquivada sumia de "Minhas planilhas" e a zerada
// aparecia sozinha; no Histórico, o dia da semana exibido era o da
// planilha, não o da data real. E excluir planilha própria mantém
// o histórico de cargas.
test("reparo: registro visível, dia da semana real e excluir mantendo histórico", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "teste",
        refresh_token: "teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: owner, email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );

  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      // Com registro, mas marcada modelo e arquivada (dado antigo).
      { id: "own-1", name: "Protocol Black Adaptada", readonly: false,
        draft: false, availability: "available", record_display: {},
        kind: "own", archived_at: "2026-12-28T00:00:00Z", deleted_at: null },
      // Modelo de seed com execução pausada zerada: NÃO pode cair em
      // Minhas como planilha em branco que não apaga.
      { id: "model-1", name: "Protocol Black", readonly: true,
        draft: false, availability: "available", record_display: {},
        kind: "model", archived_at: null, deleted_at: null },
      { id: "own-2", name: "Protocol Black Adaptada 2", readonly: false,
        draft: true, availability: "available", record_display: {},
        kind: "own", archived_at: null, deleted_at: null },
    ],
    plan_weeks: ["own-1", "own-2", "model-1"].map((planId, i) => ({
      id: `week-${i + 1}`, plan_id: planId, week_number: 1,
    })),
    plan_days: ["own-1", "own-2", "model-1"].map((planId, i) => ({
      id: `day-${i + 1}`, plan_id: planId, week_id: `week-${i + 1}`,
      day_key: "seg", focus: "Peito", position: 0,
    })),
    plan_items: ["own-1", "own-2", "model-1"].map((planId, i) => ({
      id: `item-${i + 1}`, plan_id: planId, day_id: `day-${i + 1}`,
      exercise_id: 1, display_name: "Supino Reto", position: 0, sets: 2,
      reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "",
      note: "", group_key: null, group_kind: null, group_rest_sec: null,
      record_display: null,
    })),
    plan_item_techniques: [], plan_day_own_items: [],
    exercises: [{ id: 1, name: "Supino Reto", muscle_group: "Peitoral",
      modality: "musculação", video_url: null, video_status: "missing" }],
    techniques: [], exercise_aliases: [],
    executions: [
      { id: "exec-1", owner_id: owner, plan_id: "own-1", status: "paused",
        started_on: "2026-11-02", updated_at: "2026-12-28T10:00:00Z" },
      { id: "exec-2", owner_id: owner, plan_id: "own-2", status: "active",
        started_on: "2026-12-28", updated_at: "2026-12-28T11:00:00Z" },
      { id: "exec-model", owner_id: owner, plan_id: "model-1",
        status: "paused", started_on: "2026-12-20",
        updated_at: "2026-12-20T10:00:00Z" },
    ],
    execution_days: [
      // Treino de segunda (planilha) feito no domingo 27/12/2026.
      { id: "exec-day-1", owner_id: owner, execution_id: "exec-1",
        plan_day_id: "day-1", week_number: 1, day_key: "seg",
        planned_date: "2026-12-28", status: "completed", comment: "",
        closed_at: null },
      // Treino de domingo (planilha) feito na segunda 28/12/2026.
      { id: "exec-day-8", owner_id: owner, execution_id: "exec-1",
        plan_day_id: "day-1", week_number: 8, day_key: "dom",
        planned_date: "2026-12-27", status: "completed", comment: "",
        closed_at: null },
      { id: "exec-day-9", owner_id: owner, execution_id: "exec-1",
        plan_day_id: "day-1", week_number: 8, day_key: "seg",
        planned_date: "2026-12-28", status: "pending", comment: "",
        closed_at: null },
      { id: "exec-day-2", owner_id: owner, execution_id: "exec-2",
        plan_day_id: "day-2", week_number: 1, day_key: "seg",
        planned_date: "2026-12-28", status: "pending", comment: "",
        closed_at: null },
    ],
    execution_records: [
      { id: "record-1", owner_id: owner, execution_day_id: "exec-day-1",
        plan_item_id: "item-1", exercise_id: 1, status: "done",
        techniques: [], sets: [{ kind: "normal", reps: 10, loadKg: 80, drops: [] }],
        comment: "", recorded_on: "2026-12-27",
        updated_at: "2026-12-27T10:00:00Z" },
      { id: "record-8", owner_id: owner, execution_day_id: "exec-day-8",
        plan_item_id: "item-1", exercise_id: 1, status: "done",
        techniques: [], sets: [{ kind: "normal", reps: 10, loadKg: 90, drops: [] }],
        comment: "", recorded_on: "2026-12-28",
        updated_at: "2026-12-28T10:00:00Z" },
    ],
    execution_own_items: [], personal_record_resets: [],
  };

  await page.route("**/rest/v1/**", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const method = route.request().method();
    if (table === "delete_plan") {
      const body = route.request().postDataJSON() as { p_plan_id: string };
      const plan = tables.plans.find((p) => p.id === body.p_plan_id)!;
      plan.deleted_at = new Date().toISOString();
      plan.archived_at = plan.archived_at ?? plan.deleted_at;
      for (const e of tables.executions) {
        if (e.plan_id === body.p_plan_id) e.status = "archived";
      }
      return route.fulfill({ json: body.p_plan_id });
    }
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    if (method === "GET") return route.fulfill({ json: rows });
    if (method === "PATCH") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const row = rows.find((r) => r.id === id);
      if (row) Object.assign(row, route.request().postDataJSON());
      return route.fulfill({ json: row ? [row] : [] });
    }
    if (method === "DELETE") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      tables[table] = rows.filter((r) => r.id !== id);
      return route.fulfill({ status: 204, body: "" });
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const index = rows.findIndex((r) => r.id === body.id);
    if (index >= 0) rows[index] = { ...rows[index], ...body };
    else rows.push(body);
    return route.fulfill({ status: 201, json: body });
  });
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));

  await page.goto("/");
  await page.locator(".area-nav")
    .getByRole("button", { name: "Planilhas", exact: true }).click();

  // As duas aparecem em Minhas: a com registro não some por estar
  // marcada modelo/arquivada, e mostra a execução na semana 8.
  await expect(page.getByRole("heading", { name: "Minhas planilhas" }))
    .toBeVisible();
  const adapted = page.locator("li.card .item-name",
    { hasText: /^Protocol Black Adaptada$/ });
  await expect(adapted).toHaveCount(1);
  await expect(page.locator("li.card", { hasText: "Protocol Black Adaptada 2" }))
    .toHaveCount(1);
  const adaptedCard = page.locator("li.card", { has: page.locator(".item-name", { hasText: /^Protocol Black Adaptada$/ }) });
  await expect(adaptedCard).toContainText("semana 8");

  // O modelo com execução pausada zerada fica em Modelos (não em
  // Minhas), clicar abre o detalhe e não há Excluir para ele.
  const modelCard = page.locator("li.card",
    { has: page.locator(".item-name", { hasText: /^Protocol Black$/ }) });
  await expect(modelCard).toHaveCount(1);
  await expect(modelCard).toContainText("modelo");
  await modelCard.getByRole("button", { name: /^Protocol Black/ }).click();
  await expect(page.getByRole("heading", { name: "Protocol Black" }))
    .toBeVisible();
  await expect(page.getByRole("button", { name: "Criar minha planilha" })
    .first()).toBeVisible();
  await page.getByRole("button", { name: "← Planilhas" }).click();

  // Histórico: dia da semana é o da data real; "treino de X" só
  // quando feito em dia diferente do planejado (29/12/2026).
  await page.locator(".area-nav")
    .getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText("27/12/2026 · Domingo")).toBeVisible();
  await expect(page.getByText("28/12/2026 · Segunda-feira")).toBeVisible();
  await expect(page.getByText(/treino de Segunda-feira/)).toBeVisible();
  await expect(page.getByText(/treino de Domingo/)).toBeVisible();
  await expect(page.getByText(/27\/12\/2026 · Segunda-feira/)).toHaveCount(0);

  // Excluir a planilha com histórico: some da gestão, registros ficam.
  await page.locator(".area-nav")
    .getByRole("button", { name: "Planilhas", exact: true }).click();
  await adaptedCard
    .getByRole("button", { name: /Ações de Protocol Black Adaptada$/ }).click();
  await page.getByRole("menuitem", { name: "Excluir planilha" }).click();
  const dialog = page.getByRole("dialog", { name: "Excluir planilha" });
  await expect(dialog).toContainText(/histórico de cargas.*fica|continuam no Histórico/);
  await dialog.getByRole("button", { name: "Excluir planilha" }).click();
  await expect(page.getByText(/Planilha excluída/)).toBeVisible();
  await expect(adapted).toHaveCount(0);
  expect(tables.execution_records).toHaveLength(2);

  await page.locator(".area-nav")
    .getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText("27/12/2026 · Domingo")).toBeVisible();
  await expect(page.getByText("28/12/2026 · Segunda-feira")).toBeVisible();
});
