import { expect, test } from "@playwright/test";

// Gestão de planilhas (28/12/2026): modelo só para ver, criar a
// própria com nome único, iniciar/pausar/retomar/trocar só em
// Planilhas, arquivar sem apagar histórico e Treino sem gestão.
test("gestão: modelo, nome único, troca com pausa e arquivo", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: owner, email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );

  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "model-1", name: "Protocol Black", readonly: true, draft: false,
        availability: "available", record_display: {}, kind: "model", archived_at: null },
      { id: "own-1", name: "Protocol Black Adaptada", readonly: false, draft: false,
        availability: "available", record_display: {}, kind: "own", archived_at: null },
      { id: "own-2", name: "Protocol Black Adaptada 2", readonly: false, draft: true,
        availability: "available", record_display: {}, kind: "own", archived_at: null },
    ],
    plan_weeks: ["model-1", "own-1", "own-2"].map((planId, i) => ({
      id: `week-${i + 1}`, plan_id: planId, week_number: 1,
    })),
    plan_days: ["model-1", "own-1", "own-2"].map((planId, i) => ({
      id: `day-${i + 1}`, plan_id: planId, week_id: `week-${i + 1}`,
      day_key: "seg", focus: "Peito", position: 0,
    })),
    plan_items: ["model-1", "own-1", "own-2"].map((planId, i) => ({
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
      { id: "exec-1", owner_id: owner, plan_id: "own-1", status: "active",
        started_on: "2026-12-20", updated_at: "2026-12-28T10:00:00Z" },
      { id: "exec-2", owner_id: owner, plan_id: "own-2", status: "paused",
        started_on: "2026-12-21", updated_at: "2026-12-27T10:00:00Z" },
    ],
    execution_days: [
      { id: "exec-day-1", owner_id: owner, execution_id: "exec-1",
        plan_day_id: "day-2", week_number: 8, day_key: "seg",
        planned_date: "2026-12-28", status: "pending", comment: "", closed_at: null },
      { id: "exec-day-2", owner_id: owner, execution_id: "exec-2",
        plan_day_id: "day-3", week_number: 1, day_key: "seg",
        planned_date: "2026-12-21", status: "pending", comment: "", closed_at: null },
    ],
    execution_records: [
      { id: "record-1", owner_id: owner, execution_day_id: "exec-day-1",
        plan_item_id: "item-2", exercise_id: 1, status: "done",
        techniques: [], sets: [{ kind: "normal", reps: 10, loadKg: 80, drops: [] }],
        comment: "", recorded_on: "2026-12-28", updated_at: "2026-12-28T10:00:00Z" },
    ],
    execution_own_items: [], personal_record_resets: [],
  };

  await page.route("**/rest/v1/**", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const method = route.request().method();
    if (table === "clone_plan") {
      const body = route.request().postDataJSON() as { p_plan_id: string; p_name: string };
      const source = tables.plans.find((p) => p.id === body.p_plan_id)!;
      const id = `own-${tables.plans.length + 1}`;
      tables.plans.push({ ...source, id, name: body.p_name, readonly: false,
        draft: true, kind: "own", archived_at: null });
      tables.plan_weeks.push({ id: `week-${id}`, plan_id: id, week_number: 1 });
      tables.plan_days.push({ id: `day-${id}`, plan_id: id, week_id: `week-${id}`,
        day_key: "seg", focus: "Peito", position: 0 });
      tables.plan_items.push({ id: `item-${id}`, plan_id: id, day_id: `day-${id}`,
        exercise_id: 1, display_name: "Supino Reto", position: 0, sets: 2,
        reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null });
      return route.fulfill({ json: id });
    }
    if (table === "start_execution") {
      const body = route.request().postDataJSON() as {
        p_plan_id: string; p_started_on: string; p_pause_current: boolean;
      };
      const active = tables.executions.find((e) => e.status === "active");
      if (active && !body.p_pause_current) {
        return route.fulfill({ status: 400, json: { message: "pause a atual" } });
      }
      if (active) active.status = "paused";
      const execution = { id: `exec-${tables.executions.length + 1}`,
        owner_id: owner, plan_id: body.p_plan_id, status: "active",
        started_on: body.p_started_on, updated_at: new Date().toISOString() };
      tables.executions.push(execution);
      const day = tables.plan_days.find((d) => d.plan_id === body.p_plan_id)!;
      tables.execution_days.push({ id: `exec-day-${tables.execution_days.length + 1}`,
        owner_id: owner, execution_id: execution.id, plan_day_id: day.id,
        week_number: 1, day_key: "seg", planned_date: body.p_started_on,
        status: "pending", comment: "", closed_at: null });
      return route.fulfill({ json: execution.id });
    }
    if (table === "set_execution_status") {
      const body = route.request().postDataJSON() as {
        p_execution_id: string; p_status: string;
      };
      if (body.p_status === "active") {
        for (const e of tables.executions) {
          if (e.status === "active" && e.id !== body.p_execution_id) e.status = "paused";
        }
      }
      const target = tables.executions.find((e) => e.id === body.p_execution_id)!;
      target.status = body.p_status;
      target.updated_at = new Date().toISOString();
      return route.fulfill({ json: body.p_execution_id });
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
  // Com execução ativa abre no Treino, na planilha certa (semana 8),
  // e o Treino não tem gestão de planilha.
  await expect(page.getByRole("heading", { name: /Protocol Black Adaptada · Semana 8/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ações da execução" })).toHaveCount(0);
  await expect(page.getByText(/Planilha em uso/)).toBeVisible();

  await page.locator(".area-nav").getByRole("button", { name: "Planilhas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Minhas planilhas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meus modelos" })).toBeVisible();
  const adapted = page.locator("li.card", { hasText: "Protocol Black Adaptada" }).first();
  await expect(adapted.locator(".in-use-badge")).toHaveText("em uso");
  await expect(adapted).toContainText("semana 8");
  // Modelo não tem Iniciar; tem criar a própria.
  const model = page.locator("li.card", { hasText: "Protocol Black" }).last();
  await expect(model.getByRole("button", { name: "Iniciar", exact: true })).toHaveCount(0);
  await model.getByRole("button", { name: "Criar minha planilha" }).click();
  const dialog = page.getByRole("dialog", { name: "Criar minha planilha" });
  await expect(dialog.getByLabel("Nome da planilha")).toHaveValue("Protocol Black (minha)");
  // Nome repetido é barrado na tela.
  await dialog.getByLabel("Nome da planilha").fill("protocol black adaptada");
  await expect(dialog.getByText(/Já existe uma planilha sua com esse nome/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Criar planilha" })).toBeDisabled();
  await dialog.getByLabel("Nome da planilha").fill("Protocol Black (minha)");
  await dialog.getByRole("button", { name: "Criar planilha" }).click();
  await expect(page.getByText("Sua planilha foi criada a partir do modelo.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Protocol Black (minha)" })).toBeVisible();

  // Iniciar a nova com outra em uso: modal de pausar a atual.
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByRole("dialog", { name: /Pausar a planilha atual/ })).toBeVisible();
  await expect(page.getByText(/Protocol Black Adaptada.*está em uso e será pausada/)).toBeVisible();
  await page.getByRole("button", { name: /Pausar atual e iniciar outra/ }).click();
  await page.getByRole("dialog", { name: "Iniciar execução" })
    .getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByRole("heading", { name: /Protocol Black \(minha\) · Semana 1/ })).toBeVisible();
  expect(tables.executions.filter((e) => e.status === "active")).toHaveLength(1);
  expect(tables.executions.find((e) => e.id === "exec-1")?.status).toBe("paused");

  // Renomear para nome repetido é barrado; arquivar execução com
  // registro preserva o histórico (registro continua lá).
  await page.locator(".area-nav").getByRole("button", { name: "Planilhas", exact: true }).click();
  const adaptedCard = page.locator("li.card", { hasText: "Protocol Black Adaptada" }).first();
  await adaptedCard.getByRole("button", { name: /Ações de Protocol Black Adaptada$/ }).click();
  await page.getByRole("menuitem", { name: "Renomear" }).click();
  const rename = page.getByRole("dialog", { name: "Renomear planilha" });
  await rename.getByLabel("Nome da planilha").fill("Protocol Black (minha)");
  await expect(rename.getByRole("button", { name: "Salvar nome" })).toBeDisabled();
  await rename.getByRole("button", { name: "Cancelar" }).click();

  await adaptedCard.locator(".item").click();
  await expect(page.getByRole("heading", { name: "Execução" })).toBeVisible();
  await page.getByRole("button", { name: /Ações da execução pausada/ }).click();
  await page.getByRole("menuitem", { name: "Arquivar execução" }).click();
  await expect(page.getByText(/Execução arquivada/)).toBeVisible();
  expect(tables.execution_records).toHaveLength(1);
  expect(tables.executions.find((e) => e.id === "exec-1")?.status).toBe("archived");
});
