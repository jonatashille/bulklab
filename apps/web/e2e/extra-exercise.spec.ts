import { expect, test } from "@playwright/test";

// Exercício extra ao fim do dia (29/12/2026): flag nas
// configurações da planilha (nasce ligada), busca no catálogo,
// registro normal contando no dia e remoção do extra.
test.use({ viewport: { width: 390, height: 844 } });

test("exercício extra: flag, adicionar, registrar, concluir e remover", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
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
      { id: "plan-1", name: "Planilha Extra", readonly: false, draft: false,
        availability: "available", record_display: null,
        kind: "own", archived_at: null },
    ],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg",
        focus: "Peito", position: 0 },
    ],
    plan_items: [
      { id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
        display_name: "Supino Reto", position: 0, sets: 1, reps_label: "8-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
    ],
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
      { id: 2, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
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
        planned_date: todayIso, status: "pending", comment: "", closed_at: null },
    ],
    execution_records: [], execution_own_items: [],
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
    if (method === "PATCH") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const row = rows.find((r) => String(r.id) === id);
      if (row) Object.assign(row, body);
      return route.fulfill({ json: [] });
    }
    if (method === "DELETE") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      tables[table] = rows.filter((r) => String(r.id) !== id);
      // Cascade do banco: apagar o extra leva o registro junto.
      if (table === "execution_extra_exercises") {
        tables.execution_records = tables.execution_records
          .filter((r) => r.extra_exercise_id !== id);
      }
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
  await expect(page.getByRole("heading", { name: /Planilha Extra · Semana/ }))
    .toBeVisible();
  // Flag nasce ligada: botão no fim do dia sem caçar configuração.
  await expect(page.getByRole("button", { name: "+ Adicionar exercício" }))
    .toBeVisible();

  // Desligar a flag nas configurações da planilha esconde o botão.
  await page.locator(".area-nav")
    .getByRole("button", { name: "Planilhas", exact: true }).click();
  await page.getByRole("button", { name: /Planilha Extra em uso/ }).click();
  await page.getByRole("button", { name: "Configurações da planilha" }).click();
  const flag = page.getByRole("switch",
    { name: "Adicionar exercício ao dia (planilha)" });
  await expect(flag).toBeChecked();
  await flag.click();
  await expect(page.getByText("Tela do exercício salva.")).toBeVisible();
  expect(tables.plans[0].record_display).toEqual({ extraExercise: false });
  await page.locator(".area-nav")
    .getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByRole("button", { name: "+ Adicionar exercício" }))
    .toHaveCount(0);

  // Religa e volta: botão de volta.
  await page.locator(".area-nav")
    .getByRole("button", { name: "Planilhas", exact: true }).click();
  await page.getByRole("button", { name: /Planilha Extra em uso/ }).click();
  await page.getByRole("button", { name: "Configurações da planilha" }).click();
  await page.getByRole("switch",
    { name: "Adicionar exercício ao dia (planilha)" }).click();
  await expect(page.getByText("Tela do exercício salva.")).toBeVisible();
  await page.locator(".area-nav")
    .getByRole("button", { name: "Treino", exact: true }).click();
  await page.getByRole("button", { name: "+ Adicionar exercício" }).click();
  await page.getByLabel("Buscar exercício extra").fill("biceps");
  await page.getByRole("button", { name: /Rosca Direta/ }).click();

  // Abre direto o registro do extra, com 3 séries.
  await expect(page.getByRole("dialog", { name: /Registrar Rosca Direta/ }))
    .toBeVisible();
  expect(tables.execution_extra_exercises).toHaveLength(1);
  await page.getByLabel("Repetições da série 1").fill("12");
  await page.getByLabel("Carga da série 1").fill("20");
  await page.getByRole("button", { name: "Concluir registro" }).click();
  // Esforço percebido do extra: Pular conclui sem esforço.
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();

  // Card extra no fim do dia, selo extra, progresso conta o extra.
  await expect(page.locator(".exercise-card", { hasText: "Rosca Direta" }))
    .toContainText("extra");
  await expect(page.getByText("1/2 exercícios")).toBeVisible();
  await expect.poll(() => {
    const extraRecord = tables.execution_records
      .find((r) => r.extra_exercise_id);
    return [extraRecord?.plan_item_id, extraRecord?.status];
  }).toEqual([null, "done"]);

  // Concluir o prescrito fecha o dia com o extra na celebração.
  await page.locator(".exercise-card", { hasText: "Supino Reto" }).locator(".item-name").first().click();
  await page.getByLabel("Repetições da série 1").fill("10");
  await page.getByLabel("Carga da série 1").fill("80");
  await page.getByRole("button", { name: "Concluir registro" }).click();
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();
  const celebration = page.getByRole("dialog", { name: "Treino concluído" });
  await expect(celebration).toBeVisible();
  await expect(celebration).toContainText("2");
  await celebration.getByRole("button", { name: "Continuar treinando" }).click();

  // Remover o extra (com registro) pede confirmação e sai tudo.
  page.once("dialog", (dialog) => void dialog.accept());
  const extraCard = page.locator(".exercise-card", { hasText: "Rosca Direta" });
  await extraCard.getByRole("button", { name: "Ações de Rosca Direta" }).click();
  await page.getByRole("menuitem", { name: "Remover exercício extra" }).click();
  await expect(page.locator(".exercise-card", { hasText: "Rosca Direta" }))
    .toHaveCount(0);
  await expect(page.getByText("1/1 exercícios")).toBeVisible();
  await expect.poll(() => tables.execution_extra_exercises.length).toBe(0);
  await expect.poll(() => tables.execution_records
    .filter((r) => r.extra_exercise_id).length).toBe(0);
});
