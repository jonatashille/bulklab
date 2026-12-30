import { expect, test } from "@playwright/test";

// Fila antiga presa (30/12/2026): o registro do exercício extra
// estava na frente do extra na fila persistida e batia na FK,
// travando tudo atrás. Ao atualizar o app, a fila reordena (pai
// antes do filho), drena sem duplicar e operação recusada fica
// isolada sem travar as seguintes.
test.use({ viewport: { width: 390, height: 844 } });

test("fila presa com FK do extra drena reordenada, sem duplicar", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const setRow = { kind: "normal", reps: 12, loadKg: 20, drops: [] };
  const queue = [
    // Operação que o servidor sempre recusa: fica isolada.
    { id: "op-invalida", table: "personal_record_resets", kind: "upsert",
      row: { id: "reset-1", owner_id: owner, exercise_id: 1 },
      queuedAt: 1 },
    // Registro do extra ANTES do extra: a ordem que travou.
    { id: "op-registro-extra", table: "execution_records", kind: "upsert",
      row: { id: "rec-extra", owner_id: owner, execution_day_id: "exec-day-1",
        plan_item_id: null, extra_exercise_id: "extra-1", exercise_id: 2,
        status: "done", techniques: [], sets: [setRow], comment: "",
        recorded_on: todayIso, updated_at: new Date().toISOString() },
      queuedAt: 2 },
    { id: "op-extra", table: "execution_extra_exercises", kind: "upsert",
      row: { id: "extra-1", owner_id: owner, execution_day_id: "exec-day-1",
        exercise_id: 2, position: 0, created_at: new Date().toISOString(),
        techniques: [] },
      queuedAt: 3 },
    { id: "op-registro", table: "execution_records", kind: "upsert",
      row: { id: "rec-1", owner_id: owner, execution_day_id: "exec-day-1",
        plan_item_id: "item-1", extra_exercise_id: null, exercise_id: 1,
        status: "done", techniques: [], sets: [setRow], comment: "",
        recorded_on: todayIso, updated_at: new Date().toISOString() },
      queuedAt: 4 },
  ];
  await page.addInitScript(
    ([session, queueKey, queueJson]) => {
      window.localStorage.setItem("sb-example-auth-token", session);
      window.localStorage.setItem(queueKey, queueJson);
    },
    [
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: owner, email, aud: "authenticated", role: "authenticated" },
      }),
      `bulklab-queue-v1:${owner}`,
      JSON.stringify(queue),
    ] as const,
  );

  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Planilha Fila", readonly: false, draft: false,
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
        group_key: null, group_kind: null, group_rest_sec: null,
        record_display: null },
    ],
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null,
        modality: "musculação", archived: false, video_url: null,
        video_status: "missing" },
      { id: 2, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", archived: false, video_url: null,
        video_status: "missing" },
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
        closed_at: null },
    ],
    execution_records: [], execution_own_items: [],
    execution_extra_exercises: [], personal_record_resets: [],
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
      return route.fulfill({ status: 204, body: "" });
    }
    const body = route.request().postDataJSON() as
      Record<string, unknown> | Record<string, unknown>[];
    const incoming = Array.isArray(body) ? body : [body];
    // FK de verdade: registro do extra sem o extra no servidor é
    // recusado, como no banco.
    if (table === "execution_records" && incoming.some((row) =>
      row.extra_exercise_id
      && !tables.execution_extra_exercises.some(
        (x) => x.id === row.extra_exercise_id))) {
      return route.fulfill({
        status: 409,
        json: { message: 'insert or update on table "execution_records" '
          + "violates foreign key constraint "
          + '"execution_records_extra_exercise_id_fkey"' },
      });
    }
    if (table === "personal_record_resets") {
      return route.fulfill({
        status: 400, json: { message: "duplicate key value" },
      });
    }
    for (const row of incoming) {
      const index = rows.findIndex((r) => r.id === row.id);
      if (index >= 0) rows[index] = { ...rows[index], ...row };
      else rows.push(row);
    }
    return route.fulfill({ status: 201, json: body });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Planilha Fila · Semana/ }))
    .toBeVisible();

  // Extra e os dois registros subiram uma vez só, mesmo com a
  // operação inválida na frente da fila.
  await expect.poll(() => tables.execution_extra_exercises.length).toBe(1);
  await expect.poll(() => tables.execution_records.length).toBe(2);
  expect(tables.execution_records.filter((r) => r.id === "rec-extra"))
    .toHaveLength(1);
  await expect(page.locator(".exercise-card", { hasText: "Rosca Direta" }))
    .toContainText("extra");

  // Só a operação recusada continua pendente, com motivo legível e
  // sem nome de constraint na tela.
  await expect(page.getByText(/1 alteração\(ões\) aguardando sincronização/))
    .toBeVisible();
  await expect(page.getByText(/já tem um registro igual/)).toBeVisible();
  await expect(page.getByText(/fkey|constraint/)).toHaveCount(0);
});
