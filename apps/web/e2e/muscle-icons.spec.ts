import { expect, test } from "@playwright/test";

// Ícones de grupo muscular nos cards (30/12/2026, mock aprovado):
// desenho da folha de Jonatas à esquerda do título, nome do grupo
// em negrito logo abaixo do ícone e fora da descrição (ajuste de
// 30/12/2026), bi-set e extra com ícone próprio, grupo fora
// da folha no haltere genérico e cor do tema nos dois modos
// (verde escuro no claro, verde menta no escuro, inclusive no
// card "Agora" destacado).
test.use({ viewport: { width: 390, height: 844 } });

test("ícones de grupo: card, bi-set, extra, reserva e temas", async ({ page }) => {
  const email = "teste@example.com";
  const owner = "00000000-0000-0000-0000-000000000001";
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  await page.addInitScript(
    ([key, session, theme]) => {
      window.localStorage.setItem(key, session);
      if (!window.localStorage.getItem("bulklab-theme")) {
        window.localStorage.setItem("bulklab-theme", theme);
      }
    },
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-teste",
        refresh_token: "refresh-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: owner, email, aud: "authenticated", role: "authenticated" },
      }),
      "light",
    ] as const,
  );

  const item = (patch: Record<string, unknown>) => ({
    plan_id: "plan-1", day_id: "day-1", variation: "", note: "",
    group_key: null, group_kind: null, group_rest_sec: null,
    record_display: null, ...patch,
  });
  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Planilha Ícones", readonly: false, draft: false,
        availability: "available", record_display: null,
        kind: "own", archived_at: null },
    ],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg",
        focus: "Bíceps", position: 0 },
    ],
    plan_items: [
      item({ id: "item-1", exercise_id: 1, display_name: "Rosca Direta",
        position: 0, sets: 1, reps_label: "NO REPS", rest_min: 60, rest_max: 90 }),
      item({ id: "item-2", exercise_id: 2, display_name: "Supino Reto",
        position: 1, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90,
        group_key: "g1", group_kind: "bi-set", group_rest_sec: 90 }),
      item({ id: "item-3", exercise_id: 3, display_name: "Tríceps Testa",
        position: 2, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90,
        group_key: "g1", group_kind: "bi-set", group_rest_sec: 90 }),
      item({ id: "item-4", exercise_id: 4, display_name: "Encolhimento",
        position: 3, sets: 3, reps_label: "12", rest_min: 60, rest_max: 90 }),
    ],
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
      { id: 2, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
      { id: 3, name: "Tríceps Testa", muscle_group: "Tríceps", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
      { id: 4, name: "Encolhimento", muscle_group: "Trapézio", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
      { id: 5, name: "Panturrilha em Pé", muscle_group: "Panturrilha", subgroup: null,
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
    execution_extra_exercises: [
      { id: "extra-1", owner_id: owner, execution_day_id: "exec-day-1",
        exercise_id: 5, position: 0 },
    ],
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
    if (route.request().method() === "GET") return route.fulfill({ json: rows });
    return route.fulfill({ status: 201, json: [] });
  });

  await page.goto("/");
  const rosca = page.locator(".exercise-card", { hasText: "Rosca Direta" });
  await expect(rosca).toBeVisible();
  // Card "Agora": ícone de bíceps com o grupo em negrito abaixo
  // dele; a descrição começa direto nas séries, sem o grupo.
  await expect(rosca).toHaveClass(/current-card/);
  await expect(rosca).toContainText("Agora");
  await expect(rosca).toContainText("1 série(s) · NO REPS · descanso 60–90s");
  await expect(rosca).not.toContainText("Bíceps ·");
  const biceps = rosca.locator('[data-muscle-icon="biceps"]');
  await expect(biceps).toHaveAttribute("aria-hidden", "true");
  const box = await biceps.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(46);
  expect(Math.round(box?.height ?? 0)).toBe(46);
  const bicepsLabel = rosca.locator(".muscle-icon-label");
  await expect(bicepsLabel).toHaveText("Bíceps");
  await expect(bicepsLabel).toHaveCSS("font-weight", "700");
  // Rótulo abaixo do ícone, na mesma coluna (medidos no mesmo
  // quadro, porque a rolagem de foco muda as coordenadas).
  const geometry = await biceps.evaluate((icon) => {
    const label = icon.parentElement?.querySelector(".muscle-icon-label");
    const i = icon.getBoundingClientRect();
    const l = label?.getBoundingClientRect();
    return {
      labelBelowIcon: (l?.top ?? 0) >= i.bottom - 1,
      centerDiff: Math.abs(((l?.left ?? 0) + (l?.width ?? 0) / 2)
        - (i.left + i.width / 2)),
    };
  });
  expect(geometry.labelBelowIcon).toBe(true);
  expect(geometry.centerDiff).toBeLessThan(2);

  // Bi-set: cada exercício do conjunto com o seu ícone e grupo.
  const biset = page.locator(".exercise-card.grouped-card");
  await expect(biset.locator('[data-muscle-icon="peitoral"]')).toHaveCount(1);
  await expect(biset.locator('[data-muscle-icon="triceps"]')).toHaveCount(1);
  await expect(biset.locator(".muscle-icon-label")).toHaveText(["Peitoral", "Tríceps"]);
  await expect(biset).toContainText("3 série(s)");
  await expect(biset).not.toContainText("Peitoral ·");
  await expect(biset).not.toContainText("Tríceps ·");

  // Grupo fora da folha: haltere genérico, grupo segue escrito.
  const encolhimento = page.locator(".exercise-card", { hasText: "Encolhimento" });
  await expect(encolhimento.locator('[data-muscle-icon="generico"]')).toHaveCount(1);
  await expect(encolhimento.locator(".muscle-icon-label")).toHaveText("Trapézio");
  await expect(encolhimento).not.toContainText("Trapézio ·");

  // Extra ao fim do dia também ganha o ícone do grupo dele.
  const extra = page.locator(".exercise-card", { hasText: "Panturrilha em Pé" });
  await expect(extra.locator('[data-muscle-icon="panturrilha"]')).toHaveCount(1);
  await expect(extra).toContainText("extra");
  await expect(extra.locator(".muscle-icon-label")).toHaveText("Panturrilha");
  await expect(extra).not.toContainText("Panturrilha ·");

  // A máscara do desenho é servida (precache do PWA).
  const mask = await page.request.get("/icons/grupos/biceps.png");
  expect(mask.status()).toBe(200);

  // Tema claro: desenho em verde escuro (--accent #176b3a).
  const maskColor = () => biceps.locator(".muscle-icon-mask").evaluate(
    (el) => getComputedStyle(el).backgroundColor);
  await expect.poll(maskColor).toBe("rgb(23, 107, 58)");

  // Tema escuro: o mesmo desenho em verde menta (--accent #b8f0cd),
  // inclusive no card "Agora" destacado.
  await page.evaluate(() => window.localStorage.setItem("bulklab-theme", "dark"));
  await page.reload();
  await expect(rosca).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(maskColor).toBe("rgb(184, 240, 205)");
});
