import { expect, test } from "@playwright/test";

// Bloco 3 com Supabase mockado e estado no mock: iniciar execução,
// registrar com drop, cronômetro, fechar dia/semana, liberar a seguinte
// e registrar offline sincronizando ao voltar a rede.
test("treino: execução, registro com drop, semana seguinte e offline", async ({ page, context }) => {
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
    plans: [{ id: "plan-1", name: "Planilha Teste", readonly: true, draft: false, availability: "available" }],
    plan_weeks: [
      { id: "week-1", plan_id: "plan-1", week_number: 1 },
      { id: "week-2", plan_id: "plan-1", week_number: 2 },
    ],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Peito", position: 0 },
      { id: "day-2", plan_id: "plan-1", week_id: "week-2", day_key: "seg", focus: "Peito", position: 0 },
    ],
    plan_items: [1, 2].map((n) => ({
      id: `item-${n}`, plan_id: "plan-1", day_id: `day-${n}`, exercise_id: 1,
      display_name: "Supino Reto", position: 0, sets: 2, reps_label: "8-12",
      rest_min: 60, rest_max: 90, variation: "", note: "",
      group_key: null, group_kind: null, group_rest_sec: null,
    })),
    plan_item_techniques: [1, 2].map((n) => ({
      id: `pt-${n}`, plan_id: "plan-1", item_id: `item-${n}`, technique_id: 1,
      scope: "last_set", set_index: null, params: { drops: 1, pauseSec: 0 }, position: 0,
    })),
    plan_day_own_items: [{
      id: "own-1", plan_id: "plan-1", day_id: "day-1", kind: "aerobico",
      name: "Bike", minutes: 20, note: "", position: 0,
    }],
    exercises: [{
      id: 1, name: "Supino Reto", muscle_group: "Peitoral", modality: "musculação",
      video_url: "https://www.youtube.com/watch?v=apmprS8H1MY", video_status: "ok",
    }],
    techniques: [{
      id: 1, name: "Drop-Set", kind: "estrutura", description: "Queda sem pausa.",
      params: { drops: 1, pauseSec: 0 }, video_url: null,
    }],
    exercise_aliases: [],
    executions: [], execution_days: [], execution_records: [], execution_own_items: [],
  };

  await page.route("**/rest/v1/*", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ json: rows });
    if (method === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
      for (const row of Array.isArray(body) ? body : [body]) {
        const index = rows.findIndex((r) => r.id === row.id);
        if (index >= 0) rows[index] = { ...rows[index], ...row };
        else rows.push(row);
      }
      return route.fulfill({ status: 201, json: body });
    }
    if (method === "DELETE") {
      const id = url.searchParams.get("id")?.replace("eq.", "");
      tables[table] = rows.filter((r) => r.id !== id);
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ json: rows });
  });

  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Treino" })).toBeVisible();
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByText(/Execução ativa/)).toBeVisible();
  await expect(page.getByText("1. Supino Reto")).toBeVisible();
  await expect(page.getByText(/⚠️ Drop-Set/)).toBeVisible();

  // Registrar com drop na última série.
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await page.getByRole("menuitem", { name: "Registrar" }).click();
  await page.getByLabel("Repetições da série 1").fill("10");
  await page.getByLabel("Carga da série 1").fill("80");
  await page.getByLabel("Repetições da série 2").fill("8");
  await page.getByLabel("Carga da série 2").fill("80");
  await page.getByLabel("Repetições da queda 1 da série 2").fill("6");
  await page.getByLabel("Carga da queda 1 da série 2").fill("60");
  await page.getByRole("button", { name: "Salvar Supino Reto" }).click();
  await page.getByRole("button", { name: "Concluir registro" }).click();
  await expect(page.getByText(/1\/1 exercícios/)).toBeVisible();
  await expect(page.getByText(/volume 1\.800 kg|volume 1800 kg/)).toBeVisible();

  // Aeróbico prescrito e cronômetro.
  await page.getByRole("button", { name: "Marcar feito" }).click();
  await expect(page.getByText(/Bike.*feito/)).toBeVisible();
  await page.getByRole("button", { name: "60s", exact: true }).click();
  await expect(page.getByRole("timer")).toHaveText(/1:00|0:59/);
  await page.getByRole("button", { name: "Parar" }).click();

  // Fechar o dia libera a semana 2.
  await page.getByRole("button", { name: "Ações do dia" }).click();
  await page.getByRole("menuitem", { name: "Encerrar concluído" }).click();
  await page.getByRole("button", { name: "Encerrar concluído" }).click();
  await page.getByLabel("Semana", { exact: true }).selectOption("2");
  await expect(page.getByText(/semana aberta: 2/)).toBeVisible();

  // Offline: registra na semana 2 sem rede e sincroniza ao voltar.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await page.getByRole("menuitem", { name: "Registrar" }).click();
  await page.getByLabel("Repetições da série 1").fill("9");
  await page.getByLabel("Carga da série 1").fill("85");
  await page.getByRole("button", { name: "Salvar Supino Reto" }).click();
  await page.getByRole("button", { name: "Concluir registro" }).click();
  await expect(page.getByText(/aguardando sincronização/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/aguardando sincronização/)).toBeHidden({ timeout: 15_000 });
  expect(tables.execution_records.length).toBe(2);
});
