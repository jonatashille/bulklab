import { expect, test } from "@playwright/test";

// Esforço percebido + avaliação do treino + dia somente leitura
// (30/12/2026, mocks aprovados): bi-set com um esforço do conjunto
// e comentário por exercício, modal do dia no centro com 5
// estrelas obrigatórias e comentário do dia por último, dia
// encerrado sem mudança sem Reabrir dia.
test.use({ viewport: { width: 390, height: 844 } });

test("esforço do conjunto, avaliação obrigatória e dia somente leitura", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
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

  const item = (id: string, exerciseId: number, name: string, position: number) => ({
    id, plan_id: "plan-1", day_id: "day-1", exercise_id: exerciseId,
    display_name: name, position, sets: 1, reps_label: "8-12",
    rest_min: 60, rest_max: 90, variation: "", note: "",
    group_key: "bi-1", group_kind: "bi-set", group_rest_sec: 90,
    record_display: null,
  });
  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Planilha Esforço", readonly: false, draft: false,
        availability: "available", record_display: { comment: true },
        kind: "own", archived_at: null },
    ],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg",
        focus: "Braços", position: 0 },
      { id: "day-2", plan_id: "plan-1", week_id: "week-1", day_key: "ter",
        focus: "Pernas", position: 1 },
    ],
    plan_items: [
      item("item-1", 1, "Rosca Direta", 0),
      item("item-2", 2, "Rosca 45°", 1),
      { id: "item-3", plan_id: "plan-1", day_id: "day-2", exercise_id: 1,
        display_name: "Agachamento", position: 0, sets: 1, reps_label: "8-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null,
        record_display: null },
    ],
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Rosca Direta", muscle_group: "Bíceps", modality: "musculação",
        video_url: null, video_status: "missing" },
      { id: 2, name: "Rosca 45°", muscle_group: "Bíceps", modality: "musculação",
        video_url: null, video_status: "missing" },
    ],
    techniques: [],
    exercise_aliases: [], technique_aliases: [],
    executions: [
      { id: "exec-1", owner_id: owner, plan_id: "plan-1", status: "active",
        started_on: todayIso, updated_at: new Date().toISOString() },
    ],
    execution_days: [
      { id: "exec-day-1", owner_id: owner, execution_id: "exec-1",
        plan_day_id: "day-1", week_number: 1, day_key: "seg",
        planned_date: todayIso, status: "pending", comment: "",
        closed_at: null, rating: null },
      { id: "exec-day-2", owner_id: owner, execution_id: "exec-1",
        plan_day_id: "day-2", week_number: 1, day_key: "ter",
        planned_date: todayIso, status: "pending", comment: "",
        closed_at: null, rating: null },
    ],
    execution_records: [],
    execution_own_items: [
      { id: "own-1", owner_id: owner, execution_day_id: "exec-day-1",
        plan_own_item_id: null, kind: "aerobico", name: "Bike",
        minutes: 15, done: false, position: 0 },
    ],
    execution_extra_exercises: [],
  };

  await page.route("**/rest/v1/**", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    if (table === "invites") {
      return route.fulfill({ json: { email, status: "approved" } });
    }
    if (table === "import_seed_plans" || table === "register_first_access") {
      return route.fulfill({ body: "0", contentType: "application/json" });
    }
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ json: rows });
    if (method === "DELETE") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      tables[table] = rows.filter((r) => String(r.id) !== id);
      return route.fulfill({ status: 204, body: "" });
    }
    const body = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
    for (const row of Array.isArray(body) ? body : [body]) {
      const index = rows.findIndex((r) => r.id === row.id);
      if (index >= 0) rows[index] = { ...rows[index], ...row };
      else rows.push(row);
    }
    return route.fulfill({ status: 201, json: body });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Planilha Esforço · Semana/ }))
    .toBeVisible();

  // Concluir o bi-set abre o esforço do conjunto, comentário por
  // exercício trazido da folha.
  await page.locator(".exercise-card").locator(".item-name").first().click();
  const sheet = page.getByRole("dialog", { name: /Registrar Rosca Direta/ });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Repetições da série 1").first().fill("12");
  await sheet.getByLabel("Carga da série 1").first().fill("20");
  await sheet.getByLabel("Repetições da série 1").nth(1).fill("10");
  await sheet.getByLabel("Carga da série 1").nth(1).fill("14");
  await sheet.getByLabel("Comentário", { exact: true }).first()
    .fill("Quebrou no fim");
  await sheet.getByRole("button", { name: "Concluir registro" }).click();

  const effort = page.getByRole("dialog", { name: "Esforço percebido" });
  await expect(effort).toBeVisible();
  await expect(effort).toContainText("como foi o bi-set inteiro?");
  await expect(effort.getByLabel("Comentário · Rosca Direta"))
    .toHaveValue("Quebrou no fim");
  await effort.getByLabel("Comentário · Rosca 45°").fill("Leve no fim");
  await effort.getByRole("button", { name: "4 · Puxado" }).click();
  await expect(effort).toContainText("4 · Puxado");
  await effort.getByRole("button", { name: "Salvar esforço" }).click();
  await expect(effort).toHaveCount(0);
  await expect.poll(() => tables.execution_records.map((r) => [
    r.perceived_effort, r.effort_group_key, r.comment,
  ])).toEqual([
    [4, "exec-day-1:bi-1", "Quebrou no fim"],
    [4, "exec-day-1:bi-1", "Leve no fim"],
  ]);

  // Depois do esforço, o modal do dia: sem estrela não conclui.
  const dayModal = page.getByRole("dialog", { name: "Treino concluído" });
  await expect(dayModal).toBeVisible();
  await expect(page.locator(".exercise-card"))
    .toContainText("Esforço do conjunto:");
  await expect(page.locator(".exercise-card")).toContainText("Puxado");
  await dayModal.getByRole("button", { name: "Concluir treino" }).click();
  await expect(dayModal).toContainText(
    "Avalie o treino para concluir: toque em uma estrela.");
  await dayModal.getByRole("button", { name: "5 estrelas" }).click();
  await dayModal.getByLabel("Comentário do dia").fill("Treino forte");
  await dayModal.getByRole("button", { name: "Concluir treino" }).click();
  await expect(dayModal).toHaveCount(0);
  await expect.poll(() => [
    tables.execution_days[0].status,
    tables.execution_days[0].rating,
    tables.execution_days[0].comment,
  ]).toEqual(["completed", 5, "Treino forte"]);

  // Dia encerrado é somente leitura: sem extra, comentário só
  // texto, aeróbico sem marcar, estrelas junto do concluído.
  await expect(page.getByText(/somente leitura/)).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Adicionar exercício" }))
    .toHaveCount(0);
  await expect(page.getByText("Comentário do dia: “Treino forte”"))
    .toBeVisible();
  await expect(page.getByLabel("Comentário do dia")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Marcar feito" }))
    .toBeDisabled();
  await expect(page.getByRole("img",
    { name: "Avaliação do treino: 5 de 5 estrelas" }).first()).toBeVisible();

  // Histórico: estrelas na linha do dia, esforço do conjunto e
  // média no resumo.
  await page.locator(".area-nav")
    .getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText(/avaliação média 5 ★/).first()).toBeVisible();
  await expect(page.getByRole("img",
    { name: "Avaliação do treino: 5 de 5 estrelas" }).first()).toBeVisible();
  await page.locator(".history-day .item").first().click();
  await expect(page.getByText("Avaliação do treino:")).toBeVisible();
  await expect(page.getByText(/Esforço do conjunto:/).first()).toBeVisible();

  // Reabrir libera; concluir de novo volta preenchido e Pular no
  // esforço mantém esforço e comentários.
  await page.locator(".area-nav")
    .getByRole("button", { name: "Treino", exact: true }).click();
  // Voltar ao Treino cai no próximo pendente; o dia concluído é a
  // aba com ✓.
  await page.getByRole("tab", { name: /✓/ }).click();
  await page.getByRole("button", { name: "Ações do dia" }).click();
  await page.getByRole("menuitem", { name: "Reabrir dia" }).click();
  await expect(page.getByRole("button", { name: "+ Adicionar exercício" }))
    .toBeVisible();
  await page.locator(".exercise-card").locator(".item-name").first().click();
  const sheetAgain = page.getByRole("dialog",
    { name: /Registrar Rosca Direta/ });
  await sheetAgain.getByRole("button", { name: "Concluir registro" }).click();
  const effortAgain = page.getByRole("dialog", { name: "Esforço percebido" });
  await expect(effortAgain).toContainText("4 · Puxado");
  await effortAgain.getByRole("button", { name: "Pular" }).click();
  const dayAgain = page.getByRole("dialog", { name: "Treino concluído" });
  await expect(dayAgain).toBeVisible();
  await expect(dayAgain.getByLabel("Comentário do dia"))
    .toHaveValue("Treino forte");
  await dayAgain.getByRole("button", { name: "Concluir treino" }).click();
  await expect(dayAgain).toHaveCount(0);
  await expect.poll(() => tables.execution_records
    .map((r) => r.perceived_effort)).toEqual([4, 4]);
});
