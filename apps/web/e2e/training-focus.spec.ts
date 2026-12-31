import { expect, test, type Page } from "@playwright/test";

// Foco no card "Agora" + faixa da notificação (30/12/2026):
// abrir o Treino foca o exercício atual do dia; vir da notificação
// mostra resumo + frase no topo; concluir na folha volta focando o
// próximo; trocar de área e voltar foca de novo. Abertura normal
// não mostra faixa e leitura manual não é puxada de volta.
test.use({ viewport: { width: 390, height: 700 } });

async function expectCurrentCardFocused(page: Page, name: string) {
  const card = page.locator(".exercise-card.current-card");
  await expect(card).toContainText(name);
  await expect(card.locator(".now-badge")).toHaveText("Agora");
  await expect.poll(async () => {
    const box = await card.boundingBox();
    const banner = page.locator(".notification-banner");
    const bannerBox = await banner.count() > 0
      ? await banner.boundingBox() : null;
    if (!box) return false;
    const topLimit = bannerBox ? bannerBox.y + bannerBox.height : 56;
    return box.y >= topLimit - 2 && box.y <= topLimit + 80;
  }).toBe(true);
}

test("faixa da notificação e foco no Agora nas chegadas", async ({ page }) => {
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

  const names = [
    "Supino Reto", "Crucifixo", "Supino Inclinado", "Desenvolvimento",
    "Elevação Lateral", "Tríceps Pulley", "Tríceps Testa", "Rosca Direta",
  ];
  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [{
      id: "plan-1", name: "Planilha Foco", readonly: false, draft: false,
      availability: "available", record_display: {}, kind: "own",
      archived_at: null,
    }],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [{
      id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg",
      focus: "Peito e ombro", position: 0,
    }],
    plan_items: names.map((name, index) => ({
      id: `item-${index + 1}`, plan_id: "plan-1", day_id: "day-1",
      exercise_id: index + 1, display_name: name, position: index,
      sets: 2, reps_label: "8-12", rest_min: 60, rest_max: 90,
      variation: "", note: "", group_key: null, group_kind: null,
      group_rest_sec: null, record_display: null,
    })),
    plan_item_techniques: [],
    plan_day_own_items: [],
    exercises: names.map((name, index) => ({
      id: index + 1, name, muscle_group: "Peitoral",
      modality: "musculação", video_url: null, video_status: "missing",
    })),
    techniques: [],
    exercise_aliases: [], technique_aliases: [],
    executions: [{
      id: "exec-1", owner_id: owner, plan_id: "plan-1", status: "active",
      started_on: todayIso, updated_at: new Date().toISOString(),
    }],
    execution_days: [{
      id: "exec-day-1", owner_id: owner, execution_id: "exec-1",
      plan_day_id: "day-1", week_number: 1, day_key: "seg",
      planned_date: todayIso, status: "pending", comment: "",
      closed_at: null,
    }],
    // Três primeiros já feitos: o "Agora" nasce no quarto card,
    // abaixo da dobra, para a rolagem de chegada ser observável.
    execution_records: [1, 2, 3].map((n) => ({
      id: `record-${n}`, owner_id: owner, execution_day_id: "exec-day-1",
      plan_item_id: `item-${n}`, extra_exercise_id: null, exercise_id: n,
      status: "done", techniques: [],
      sets: [{ kind: "normal", reps: 10, loadKg: 20, drops: [] }],
      comment: "", recorded_on: todayIso,
      updated_at: new Date().toISOString(),
    })),
    execution_own_items: [],
    execution_extra_exercises: [],
    personal_record_resets: [],
  };

  await page.route("**/rest/v1/*", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    if (route.request().method() === "GET") {
      return route.fulfill({ json: rows });
    }
    const body = route.request().postDataJSON() as
      Record<string, unknown> | Record<string, unknown>[];
    for (const row of Array.isArray(body) ? body : [body]) {
      const index = rows.findIndex((r) => r.id === row.id);
      if (index >= 0) rows[index] = { ...rows[index], ...row };
      else rows.push(row);
    }
    return route.fulfill({ status: 201, json: body });
  });
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));

  // Abertura normal: sem faixa, mas já focada no "Agora" do dia.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Treino", exact: true }))
    .toBeVisible();
  await expect(page.locator(".notification-banner")).toHaveCount(0);
  await expectCurrentCardFocused(page, "Desenvolvimento");

  // Leitura manual não é puxada de volta.
  await page.waitForTimeout(700);
  await page.mouse.move(195, 350);
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(50);

  // Abertura pela notificação: faixa com resumo + frase no topo,
  // card "Agora" focado abaixo dela e URL limpa depois.
  const params = new URLSearchParams({
    treino: "1",
    notificacao: "1",
    titulo: "Hoje é dia de Peito e ombro",
    frase: "“Constância vence intensidade.” — BulkLab",
    abertura: "123",
  });
  await page.goto(`/?${params.toString()}`);
  const banner = page.locator(".notification-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Hoje é dia de Peito e ombro");
  await expect(banner).toContainText("Constância vence intensidade");
  await expectCurrentCardFocused(page, "Desenvolvimento");
  await expect.poll(() => new URL(page.url()).search).toBe("");

  // Dispensar no ✕ some com a faixa sem sair do treino.
  await page.getByRole("button", {
    name: "Fechar aviso da notificação",
  }).click();
  await expect(banner).toHaveCount(0);

  // Concluir o exercício na folha volta focando o próximo "Agora".
  await page.locator(".exercise-card.current-card").locator(".item-name").first().click();
  await expect(page.getByRole("dialog", { name: /Registrar Desenvolvimento/ }))
    .toBeVisible();
  await page.getByRole("button", { name: "Concluir registro" }).click();
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectCurrentCardFocused(page, "Elevação Lateral");

  // Trocar de área e voltar ao Treino foca o "Agora" de novo.
  const nav = page.locator(".area-nav");
  await nav.getByRole("button", { name: "Planilhas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true }))
    .toBeVisible();
  await nav.getByRole("button", { name: "Treino", exact: true }).click();
  await expectCurrentCardFocused(page, "Elevação Lateral");
});
