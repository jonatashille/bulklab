import { expect, test } from "@playwright/test";

// Bloco 4 com Supabase mockado: catálogo sem histórico, histórico
// do exercício (Máximas e treino), gráfico por combinação exata, máxima/reset, área Histórico
// com volume do dia/semana/grupo e Perfil sem "em breve" nem ícone
// duplicado. Registro em andamento e dia pulado não contam.
// Abas do Histórico (28/12/2026): Treino é o de sempre; Máximas
// lista os exercícios com registro ordenados pelo nome, com busca,
// e tocar abre gráfico/combinações/máximas do exercício.
test.use({ viewport: { width: 390, height: 844 } });

test("bloco 4: histórico, gráfico, máxima/reset, volume e perfil", async ({ page }) => {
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
        user: {
          id: owner, email, aud: "authenticated", role: "authenticated",
          user_metadata: {
            full_name: "Pessoa Teste Silva",
            avatar_url: "http://localhost:4173/logo.png",
          },
        },
      }),
    ] as const,
  );

  const pico = [{ id: 2, name: "Contração de Pico", kind: "execucao", params: { holdSec: 3 } }];
  const set = (reps: number, loadKg: number, extra: Record<string, unknown> = {}) =>
    ({ kind: "normal", reps, loadKg, drops: [], ...extra });
  const record = (partial: Record<string, unknown>) => ({
    owner_id: owner, plan_item_id: "item-1", exercise_id: 1,
    status: "done", techniques: [], sets: [set(10, 60)], comment: "",
    recorded_on: "2026-12-18", updated_at: "2026-12-18T12:00:00.000Z",
    ...partial,
  });

  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Planilha A", readonly: true, draft: false, availability: "available", record_display: {} },
    ],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Peito", position: 0 },
    ],
    plan_items: [
      { id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
        display_name: "Supino Reto", position: 0, sets: 3, reps_label: "8-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
      { id: "item-2", plan_id: "plan-1", day_id: "day-1", exercise_id: 2,
        display_name: "Agachamento", position: 1, sets: 3, reps_label: "8-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
    ],
    plan_item_techniques: [
      { id: "pt-1", plan_id: "plan-1", item_id: "item-1", technique_id: 2,
        scope: "exercise", set_index: null, params: {}, position: 0 },
    ],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null,
        modality: "musculação", video_url: null, video_status: "missing",
        video_note: null, archived: false },
      { id: 2, name: "Agachamento", muscle_group: "Quadríceps", subgroup: null,
        modality: "musculação", video_url: null, video_status: "missing",
        video_note: null, archived: false },
      { id: 3, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", video_url: null, video_status: "missing",
        video_note: null, archived: false },
    ],
    techniques: [
      { id: 2, name: "Contração de Pico", kind: "execucao",
        description: "Segurar 3s no pico.", params: { holdSec: 3 },
        video_url: null, video_status: "missing", video_note: null, archived: false },
    ],
    exercise_aliases: [], technique_aliases: [],
    executions: [
      { id: "exec-1", owner_id: owner, plan_id: "plan-1", status: "active",
        started_on: "2026-12-14", updated_at: new Date().toISOString() },
    ],
    execution_days: [
      { id: "exec-day-1", owner_id: owner, execution_id: "exec-1", plan_day_id: "day-1",
        week_number: 1, day_key: "seg", planned_date: "2026-12-18",
        status: "completed", comment: "Treino bom", closed_at: "2026-12-18T13:00:00.000Z" },
      { id: "exec-day-2", owner_id: owner, execution_id: "exec-1", plan_day_id: "day-1",
        week_number: 1, day_key: "qua", planned_date: "2026-12-20",
        status: "completed", comment: "", closed_at: "2026-12-20T13:00:00.000Z" },
      { id: "exec-day-3", owner_id: owner, execution_id: "exec-1", plan_day_id: "day-1",
        week_number: 1, day_key: "sex", planned_date: "2026-12-22",
        status: "completed", comment: "Dia forte", closed_at: "2026-12-22T13:00:00.000Z" },
      { id: "exec-day-4", owner_id: owner, execution_id: "exec-1", plan_day_id: "day-1",
        week_number: 1, day_key: "sab", planned_date: "2026-12-23",
        status: "skipped", comment: "Academia fechada", closed_at: "2026-12-23T13:00:00.000Z" },
      { id: "exec-day-5", owner_id: owner, execution_id: "exec-1", plan_day_id: "day-1",
        week_number: 2, day_key: "seg", planned_date: todayIso,
        status: "pending", comment: "", closed_at: null },
    ],
    execution_records: [
      record({ id: "r1", execution_day_id: "exec-day-1" }),
      record({
        id: "r2", execution_day_id: "exec-day-2", techniques: pico,
        sets: [set(10, 70)], recorded_on: "2026-12-20",
        updated_at: "2026-12-20T12:00:00.000Z",
      }),
      record({
        id: "r3", execution_day_id: "exec-day-3", techniques: pico,
        comment: "Forte hoje", recorded_on: "2026-12-22",
        updated_at: "2026-12-22T12:00:00.000Z",
        sets: [
          set(10, 80, { drops: [{ reps: 8, loadKg: 60, pauseSec: 0 }] }),
          set(10, 80, { kind: "other_side" }),
          set(5, 70, { kind: "extra" }),
        ],
      }),
      // Não contam: em andamento e dia pulado, mesmo com carga maior.
      record({
        id: "r4", execution_day_id: "exec-day-5", status: "in_progress",
        techniques: pico, sets: [set(10, 200)], recorded_on: todayIso,
        updated_at: new Date().toISOString(),
      }),
      record({
        id: "r5", execution_day_id: "exec-day-4", techniques: pico,
        sets: [set(10, 300)], recorded_on: "2026-12-23",
        updated_at: "2026-12-23T12:00:00.000Z",
      }),
      // Segundo exercício com máxima, para ordenação/busca da aba.
      record({
        id: "r6", execution_day_id: "exec-day-1", plan_item_id: "item-2",
        exercise_id: 2, sets: [set(10, 100)],
      }),
    ],
    execution_own_items: [],
    personal_record_resets: [],
  };

  await page.route("**/rest/v1/*", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    if (route.request().method() === "GET") return route.fulfill({ json: rows });
    const body = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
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

  await page.goto("/");
  const nav = page.locator(".area-nav");
  await expect(nav.getByRole("button", { name: "Histórico", exact: true })).toBeVisible();
  const navLabels = await nav.locator(".area-nav-item span").allTextContents();
  expect(navLabels).toEqual(["Treino", "Planilhas", "Catálogo", "Histórico", "Perfil"]);

  // Catálogo é só catálogo: detalhe do exercício sem histórico
  // (29/12/2026); tocar no ícone da área atual volta à lista.
  await nav.getByRole("button", { name: "Catálogo", exact: true }).click();
  await page.getByRole("button", { name: /Supino Reto/ }).first().click();
  await expect(page.getByRole("heading", { name: "Supino Reto" })).toBeVisible();
  await expect(page.getByLabel("Histórico de Supino Reto")).toHaveCount(0);
  await expect(page.getByText("Máxima nesta combinação")).toHaveCount(0);
  await nav.getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(page.getByPlaceholder("Buscar exercício ou apelido…")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Supino Reto" })).toHaveCount(0);

  // Histórico de Máximas: abrir o exercício nasce na combinação
  // mais recente.
  await nav.getByRole("button", { name: "Histórico", exact: true }).click();
  await page.getByRole("tab", { name: "Histórico de Máximas" }).click();
  await page.locator(".history-maxima > li > .item")
    .filter({ hasText: "Supino Reto" }).click();
  const history = page.getByLabel("Histórico de Supino Reto");
  await expect(history).toBeVisible();
  await expect(history.getByRole("button", { name: "⚠️ Contração de Pico (2)" }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(history.getByText("Máxima nesta combinação: 80 kg")).toBeVisible();
  // Dia exibido é o da data planejada: treino de sexta caindo na
  // terça aparece como terça, sem "treino de Sexta-feira" vazando
  // da troca de dias (29/12/2026).
  await expect(history.getByText(/22\/12\/2026 · Terça-feira · Planilha A · Semana 1/))
    .toBeVisible();
  await expect(history.getByText(/treino de Sexta-feira/)).toHaveCount(0);
  await expect(history.getByText(/200 kg|300 kg/)).toHaveCount(0);

  // Gráfico: 2 pontos na combinação; tocar mostra o registro
  // completo dentro do bloco do gráfico, com selo de selecionado,
  // linha-guia da bolinha e lista de registros separada depois.
  const chart = history.locator(".history-chart");
  await expect(chart.locator(".history-chart-point")).toHaveCount(2);
  await chart.getByRole("button", { name: "20/12/2026: 70 kg" }).click();
  const selected = history.locator(".history-chart-box .history-selected");
  await expect(selected).toBeVisible();
  await expect(selected).toContainText("Selecionado no gráfico");
  await expect(selected).toContainText("70 kg");
  await expect(selected.locator(".history-record-detail"))
    .toContainText("Série 1: 10 × 70 kg");
  await expect(chart.locator(".history-chart-guide")).toHaveCount(1);
  await expect(history.getByRole("heading", { name: "Registros" })).toBeVisible();
  // Trocar de bolinha troca só o detalhe selecionado.
  await chart.getByRole("button", { name: "22/12/2026: 80 kg" }).click();
  await expect(selected).toContainText("80 kg");

  // Todas: máximas por combinação; sem técnica é outra combinação.
  await history.getByRole("button", { name: "Todas (3)" }).click();
  await expect(history.getByText("Máximas por combinação")).toBeVisible();
  await expect(history.getByRole("button", { name: /Sem técnica.*60 kg/ })).toBeVisible();
  await history.getByRole("button", { name: "Sem técnica (1)" }).click();
  await expect(history.getByText("Máxima nesta combinação: 60 kg")).toBeVisible();
  await expect(chart.locator(".history-chart-point")).toHaveCount(1);

  // Reset da combinação: máxima recomeça, histórico continua inteiro.
  await history.getByRole("button", { name: "⚠️ Contração de Pico (2)" }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await history.getByRole("button", { name: "Resetar máxima desta combinação" }).click();
  await expect(history.getByText("Sem máxima nesta combinação desde o reset"))
    .toBeVisible();
  await expect(history.getByText(/Reset em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
  await expect(history.locator(".history-list .item")).toHaveCount(2);
  expect(tables.personal_record_resets).toHaveLength(1);
  expect(tables.personal_record_resets[0].technique_combo).toBe("2");

  // Área Histórico, aba Treino: semana, dia, volume e comentário;
  // abrir o dia. Tocar no ícone do Histórico de novo fecha o dia
  // aberto e volta ao topo da lista.
  await page.getByRole("tab", { name: "Histórico de Treino" }).click();
  await expect(page.getByRole("heading", { name: "Histórico", exact: true })).toBeVisible();
  await expect(page.getByText(/Semana 1 · Planilha A/)).toBeVisible();
  await expect(page.getByText(/3 dia\(s\) treinado\(s\) · volume 4\.730 kg/)).toBeVisible();
  await expect(page.getByText(/Peitoral 3\.730 kg · Quadríceps 1\.000 kg/)).toBeVisible();
  const dayButton = page.getByRole("button", { name: /22\/12\/2026 · Terça-feira/ });
  await expect(dayButton).toContainText("volume 2.430 kg");
  await expect(dayButton).toContainText("Dia forte");
  await dayButton.click();
  await expect(page.getByText(/Volume por grupo: Peitoral 2\.430 kg/)).toBeVisible();
  await expect(page.getByText(/Semana 1: 3 dia\(s\) · volume 4\.730 kg/)).toBeVisible();
  await expect(page.getByText("↳ Outro lado: 10 × 80 kg")).toBeVisible();
  await expect(page.getByText(/Extra: 5 × 70 kg/)).toBeVisible();

  // Ícone da área atual de novo: fecha o dia aberto e volta ao topo.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await nav.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText(/Volume por grupo:/)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(50);

  // Abas: Treino é o de sempre; Máximas ordena pelo nome do exercício.
  const treinoTab = page.getByRole("tab", { name: "Histórico de Treino" });
  const maximasTab = page.getByRole("tab", { name: "Histórico de Máximas" });
  await expect(treinoTab).toHaveAttribute("aria-selected", "true");
  await maximasTab.click();
  await expect(maximasTab).toHaveAttribute("aria-selected", "true");
  const maximaRows = page.locator(".history-maxima > li > .item");
  await expect(maximaRows).toHaveCount(2);
  await expect(maximaRows.nth(0)).toContainText("Agachamento");
  await expect(maximaRows.nth(0)).toContainText("Máxima 100 kg · 18/12/2026 · Sem técnica");
  await expect(maximaRows.nth(0)).toContainText("1 combinação(ões) de técnica");
  await expect(maximaRows.nth(1)).toContainText("Supino Reto");
  // Reset do Pico não esconde a máxima sem técnica.
  await expect(maximaRows.nth(1)).toContainText("Máxima 60 kg · 18/12/2026 · Sem técnica");
  await expect(maximaRows.nth(1)).toContainText("2 combinação(ões) de técnica");
  await expect(maximaRows.nth(1)).toContainText("3 registro(s)");
  // Exercício sem registro feito não entra na lista.
  await expect(page.getByText("Rosca Direta")).toHaveCount(0);

  // Busca filtra pelo nome, sem acento/caixa.
  const maximaSearch = page.getByLabel("Buscar exercício nas máximas");
  await maximaSearch.fill("supino");
  await expect(maximaRows).toHaveCount(1);
  await expect(maximaRows.nth(0)).toContainText("Supino Reto");
  await maximaSearch.fill("nada aqui");
  await expect(page.getByText(/Nenhum exercício com máxima encontrado/)).toBeVisible();
  await maximaSearch.fill("");

  // Tocar no exercício abre gráfico, combinações e máximas dele
  // (o area-home de antes fechou o que estava aberto).
  await maximaRows.nth(1).click();
  const maximaDetail = page.getByLabel("Histórico de Supino Reto");
  await expect(maximaDetail).toBeVisible();
  await expect(maximaDetail.getByRole("button", { name: "⚠️ Contração de Pico (2)" }))
    .toBeVisible();
  await expect(maximaDetail.locator(".history-chart-point")).toHaveCount(2);
  await maximaDetail.getByRole("button", { name: "Todas (3)" }).click();
  await expect(maximaDetail.getByText("Máximas por combinação")).toBeVisible();
  await expect(maximaDetail.getByRole("button", { name: /Sem técnica.*60 kg/ }))
    .toBeVisible();
  await expect(maximaDetail.getByRole("button",
    { name: /Contração de Pico.*sem máxima desde o reset/ })).toBeVisible();

  // A última aba fica lembrada no aparelho ao trocar de área e voltar.
  await nav.getByRole("button", { name: "Catálogo", exact: true }).click();
  await nav.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Histórico de Máximas" }))
    .toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Histórico de Treino" }).click();
  await expect(page.getByText(/Semana 1 · Planilha A/)).toBeVisible();

  // Histórico pelo treino, no menu do card.
  await nav.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Treino", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await page.getByRole("menuitem", { name: "Histórico", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Histórico de Supino Reto" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Sem máxima nesta combinação desde o reset"))
    .toBeVisible();
  await dialog.getByRole("button", { name: "Fechar histórico" }).click();

  // Perfil: sem "em breve", sem ícone duplicado ao lado do nome.
  await nav.getByRole("button", { name: "Perfil", exact: true }).click();
  await expect(page.getByText("Pessoa Teste Silva")).toBeVisible();
  await expect(page.getByText("Histórico · em breve")).toHaveCount(0);
  await expect(page.locator(".account-head img")).toHaveCount(1);
  await expect(page.locator(".account-logo")).toHaveCount(0);
});
