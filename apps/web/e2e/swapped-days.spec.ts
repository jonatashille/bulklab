import { expect, test } from "@playwright/test";

// Troca de dias (29/12/2026): o treino troca de dia, mas a fileira
// continua Domingo a Sexta nessa ordem — a terça não vai na frente
// da segunda. Semana de 20/12/2026 (domingo) com seg↔ter e qui↔sex
// trocados: segunda cai o treino de terça, e assim por diante.
test.use({ viewport: { width: 390, height: 844 } });

test("semana com troca de dias exibe Dom a Sex na ordem, treino certo em cada dia", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token",
        refresh_token: "refresh",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: owner, email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );

  // day_key = dia original na planilha; planned = data em que cai.
  const days = [
    { key: "dom", focus: "Tríceps/costas", planned: "2026-12-20", status: "completed" },
    { key: "seg", focus: "Pernas", planned: "2026-12-22", status: "completed" },
    { key: "ter", focus: "Bíceps/peito/ombro", planned: "2026-12-21", status: "completed" },
    { key: "qua", focus: "Tríceps/costas", planned: "2026-12-23", status: "completed" },
    { key: "qui", focus: "Pernas", planned: "2026-12-25", status: "skipped" },
    { key: "sex", focus: "Bíceps/peito/ombro", planned: "2026-12-24", status: "completed" },
  ];
  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Protocol Black - Teste", readonly: false, kind: "own", archived_at: null, draft: false, availability: "available", record_display: {} },
    ],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: days.map((d) => ({
      id: `day-${d.key}`, plan_id: "plan-1", week_id: "week-1",
      day_key: d.key, focus: d.focus, position: 0,
    })),
    plan_items: days.map((d) => ({
      id: `item-${d.key}`, plan_id: "plan-1", day_id: `day-${d.key}`,
      exercise_id: 1, display_name: `Exercício ${d.key}`, position: 0,
      sets: 2, reps_label: "8-12", rest_min: 60, rest_max: 90,
      variation: "", note: "", group_key: null, group_kind: null,
      group_rest_sec: null, record_display: null,
    })),
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null,
        modality: "musculação", video_url: null, video_status: "missing",
        video_note: null, archived: false },
    ],
    techniques: [],
    exercise_aliases: [], technique_aliases: [],
    executions: [
      { id: "exec-1", owner_id: owner, plan_id: "plan-1", status: "active",
        started_on: "2026-12-20", updated_at: new Date().toISOString() },
    ],
    execution_days: days.map((d) => ({
      id: `exec-day-${d.key}`, owner_id: owner, execution_id: "exec-1",
      plan_day_id: `day-${d.key}`, week_number: 1, day_key: d.key,
      planned_date: d.planned, status: d.status, comment: "", closed_at: null,
    })),
    execution_records: [],
    execution_own_items: [],
    personal_record_resets: [],
  };

  await page.route("**/rest/v1/*", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    if (route.request().method() === "GET") return route.fulfill({ json: rows });
    return route.fulfill({ json: rows });
  });
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));

  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "Dias da semana" })
    .getByRole("tab");
  await expect(tabs).toHaveCount(6);
  const labels = (await tabs.allTextContents()).map((t) => t.trim());
  expect(labels).toEqual(["Dom ✓", "Seg ✓", "Ter ✓", "Qua ✓", "Qui ✓", "Sex ⏭"]);

  // Segunda mostra o treino trocado (o de terça), cabeçalho Segunda.
  await tabs.nth(1).click();
  await expect(page.getByRole("heading", { name: "Segunda" })).toBeVisible();
  await expect(page.getByText(/Bíceps\/peito\/ombro · 21\/12\/2026/)).toBeVisible();
  await expect(page.getByText("Exercício ter")).toBeVisible();

  // Terça mostra o treino de segunda (pernas).
  await tabs.nth(2).click();
  await expect(page.getByRole("heading", { name: "Terça" })).toBeVisible();
  await expect(page.getByText(/Pernas · 22\/12\/2026/)).toBeVisible();
  await expect(page.getByText("Exercício seg")).toBeVisible();

  // Quinta o de sexta; sexta o de quinta (pulado).
  await tabs.nth(4).click();
  await expect(page.getByRole("heading", { name: "Quinta" })).toBeVisible();
  await expect(page.getByText("Exercício sex")).toBeVisible();
  await tabs.nth(5).click();
  await expect(page.getByRole("heading", { name: "Sexta" })).toBeVisible();
  await expect(page.getByText("Exercício qui")).toBeVisible();
});
