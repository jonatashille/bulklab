import { expect, test } from "@playwright/test";

// Filtro de data no Histórico de Treino (29/12/2026) com Supabase
// mockado: Hoje, 7 dias, 30 dias, personalizado e Tudo, combinando
// com a busca da aba. Com filtro, o resumo do topo é o do período
// (só dias visíveis); sem filtro, volta o resumo da semana.
test.use({ viewport: { width: 390, height: 844 } });

const DAY = 24 * 60 * 60 * 1000;

function isoDate(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * DAY);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test("histórico de treino filtra por data e busca", async ({ page }) => {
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

  // Quatro dias treinados: hoje, há 3, há 20 e há 60 dias.
  const trained = [
    { id: "d-hoje", daysAgo: 0, week: 4, exerciseId: 1, load: 50, comment: "" },
    { id: "d-3", daysAgo: 3, week: 4, exerciseId: 1, load: 60, comment: "" },
    { id: "d-20", daysAgo: 20, week: 2, exerciseId: 2, load: 70, comment: "Dia forte" },
    { id: "d-60", daysAgo: 60, week: 1, exerciseId: 2, load: 80, comment: "" },
  ];
  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [{
      id: "plan-1", owner_id: owner, name: "Planilha A", readonly: false,
      draft: false, availability: "available", kind: "own",
      visibility: "personal", archived_at: null, deleted_at: null,
      record_display: {},
    }],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [{
      id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg",
      focus: "Peito", position: 0,
    }],
    plan_items: [
      {
        id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
        display_name: "Supino Reto", position: 0, sets: 3,
        reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "",
        note: "", group_key: null, group_kind: null, group_rest_sec: null,
        record_display: {},
      },
      {
        id: "item-2", plan_id: "plan-1", day_id: "day-1", exercise_id: 2,
        display_name: "Agachamento", position: 1, sets: 3,
        reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "",
        note: "", group_key: null, group_kind: null, group_rest_sec: null,
        record_display: {},
      },
    ],
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: [
      {
        id: 1, name: "Supino Reto", muscle_group: "Peitoral",
        subgroup: null, modality: "musculação", video_url: null,
        video_status: "missing", video_note: null, archived: false,
      },
      {
        id: 2, name: "Agachamento", muscle_group: "Quadríceps",
        subgroup: null, modality: "musculação", video_url: null,
        video_status: "missing", video_note: null, archived: false,
      },
    ],
    techniques: [],
    exercise_aliases: [], technique_aliases: [],
    executions: [{
      id: "exec-1", owner_id: owner, plan_id: "plan-1", status: "active",
      started_on: isoDate(60), updated_at: new Date().toISOString(),
    }],
    execution_days: trained.map((day) => ({
      id: day.id, owner_id: owner, execution_id: "exec-1",
      plan_day_id: "day-1", week_number: day.week, day_key: "seg",
      planned_date: isoDate(day.daysAgo), status: "completed",
      comment: day.comment, closed_at: `${isoDate(day.daysAgo)}T13:00:00.000Z`,
    })),
    execution_records: trained.map((day) => ({
      id: `r-${day.id}`, owner_id: owner, execution_day_id: day.id,
      plan_item_id: day.exerciseId === 1 ? "item-1" : "item-2",
      exercise_id: day.exerciseId, status: "done", techniques: [],
      sets: [{ kind: "normal", reps: 10, loadKg: day.load, drops: [] }],
      comment: "", recorded_on: isoDate(day.daysAgo),
      updated_at: `${isoDate(day.daysAgo)}T12:00:00.000Z`,
    })),
    execution_own_items: [],
    personal_record_resets: [],
  };

  await page.route("**/rest/v1/*", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    return route.fulfill({ json: rows });
  });
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/register_first_access", (route) =>
    route.fulfill({ json: false }));

  await page.goto("/");
  const nav = page.locator(".area-nav");
  await nav.getByRole("button", { name: "Histórico", exact: true }).click();
  await page.getByRole("tab", { name: "Histórico de Treino" }).click();

  const days = page.locator(".history-days > li");
  const period = page.getByRole("group", { name: "Período do histórico" });

  // Tudo (padrão): os 4 dias e o resumo da semana mais recente.
  await expect(days).toHaveCount(4);
  await expect(page.getByText(/Semana 4 · Planilha A/)).toBeVisible();
  await expect(page.getByText(/2 dia\(s\) treinado\(s\) · volume 1\.100 kg/))
    .toBeVisible();

  // Hoje: 1 dia, resumo do período só com ele.
  await period.getByRole("button", { name: "Hoje" }).click();
  await expect(days).toHaveCount(1);
  await expect(page.getByText("Resumo do período")).toBeVisible();
  await expect(page.getByText(/1 dia\(s\) treinado\(s\) · volume 500 kg/))
    .toBeVisible();

  // 7 dias inclui hoje e o de há 3; 30 dias soma o de há 20.
  await period.getByRole("button", { name: "7 dias" }).click();
  await expect(days).toHaveCount(2);
  await expect(page.getByText(/2 dia\(s\) treinado\(s\) · volume 1\.100 kg/))
    .toBeVisible();
  await period.getByRole("button", { name: "30 dias" }).click();
  await expect(days).toHaveCount(3);
  await expect(page.getByText(/3 dia\(s\) treinado\(s\) · volume 1\.800 kg/))
    .toBeVisible();

  // Personalizado pegando só o dia de há 60.
  await period.getByRole("button", { name: "Personalizado" }).click();
  await page.getByLabel("Período do histórico: data inicial")
    .fill(isoDate(61));
  await page.getByLabel("Período do histórico: data final")
    .fill(isoDate(59));
  await expect(days).toHaveCount(1);
  await expect(page.getByText(/1 dia\(s\) treinado\(s\) · volume 800 kg/)).toBeVisible();

  // Busca combina com o período: comentário, exercício e vazio.
  await period.getByRole("button", { name: "30 dias" }).click();
  const search = page.getByLabel("Buscar no histórico de treino");
  await search.fill("forte");
  await expect(days).toHaveCount(1);
  await search.fill("agachamento");
  await expect(days).toHaveCount(1);
  await period.getByRole("button", { name: "7 dias" }).click();
  await expect(page.getByText(/Nenhum dia treinado com esse filtro/))
    .toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(days).toHaveCount(4);
  await expect(page.getByText(/Semana 4 · Planilha A/)).toBeVisible();
});
