import { expect, test } from "@playwright/test";

// Lote 1 da interface (28/12/2026) com Supabase mockado: barra
// inferior no celular e coluna fixa em tela larga, relógio de
// descanso só na tela do exercício (bolha flutuante ao fechar com
// o descanso correndo/pausado, contagem sobrevivendo a trocar de
// área), Perfil como tela sem relógio nem
// hambúrguer, grade de semanas recolhível com
// preferência salva, selo "Agora" + halter, ⚠️ mantido, planilha
// em uso primeiro e folha de registro à direita em tela larga.
test.use({ viewport: { width: 390, height: 844 } });

test("lote 1: navegação, cronômetro entre áreas, semanas e em uso", async ({ page }) => {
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
          // Conta Google: nome e foto para a tela de Perfil.
          user_metadata: {
            full_name: "Pessoa Teste Silva",
            avatar_url: "http://localhost:4173/logo.png",
          },
        },
      }),
    ] as const,
  );

  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Planilha A", readonly: false, draft: false, availability: "available", record_display: {}, kind: "own", archived_at: null },
      { id: "plan-2", name: "Planilha B", readonly: false, kind: "own", archived_at: null, draft: false, availability: "available", record_display: {} },
    ],
    plan_weeks: [
      { id: "week-1", plan_id: "plan-1", week_number: 1 },
      { id: "week-2", plan_id: "plan-2", week_number: 1 },
    ],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Peito", position: 0 },
      // Foco que só repete o dia: a tela deriva dos grupos musculares.
      { id: "day-2", plan_id: "plan-2", week_id: "week-2", day_key: "seg", focus: "Terça-feira na planilha original", position: 0 },
    ],
    plan_items: [
      { id: "item-1", plan_id: "plan-2", day_id: "day-2", exercise_id: 1,
        display_name: "Supino Reto", position: 0, sets: 2, reps_label: "8-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
      { id: "item-2", plan_id: "plan-2", day_id: "day-2", exercise_id: 2,
        display_name: "Desenvolvimento", position: 1, sets: 3, reps_label: "10",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
    ],
    plan_item_techniques: [
      { id: "pt-1", plan_id: "plan-2", item_id: "item-1", technique_id: 1,
        scope: "last_set", set_index: null, params: {}, position: 0 },
    ],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", modality: "musculação",
        video_url: null, video_status: "missing" },
      { id: 2, name: "Desenvolvimento", muscle_group: "Ombro", modality: "musculação",
        video_url: null, video_status: "missing" },
    ],
    techniques: [
      { id: 1, name: "Drop-Set", kind: "estrutura", description: "Queda sem pausa.",
        params: {}, video_url: null },
    ],
    exercise_aliases: [], technique_aliases: [],
    executions: [
      { id: "exec-1", owner_id: owner, plan_id: "plan-2", status: "active",
        started_on: todayIso, updated_at: new Date().toISOString() },
    ],
    execution_days: [
      { id: "exec-day-1", owner_id: owner, execution_id: "exec-1", plan_day_id: "day-2",
        week_number: 1, day_key: "seg", planned_date: todayIso,
        status: "pending", comment: "", closed_at: null },
    ],
    execution_records: [], execution_own_items: [],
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

  // Mock de Web Audio para conferir que fechar a folha/trocar de
  // área não cancela os apitos agendados.
  await page.addInitScript(() => {
    const w = window as unknown as { __beeps: unknown[] };
    w.__beeps = [];
    class MockOscillator {
      frequency = { value: 0 };
      startAt = 0;
      connect() { /* mock */ }
      disconnect() { /* mock */ }
      start(t: number) { this.startAt = t; }
      stop(t?: number) {
        w.__beeps.push({ start: this.startAt, stop: t ?? null, frequency: this.frequency.value });
      }
    }
    class MockGain {
      gain = {
        value: 0,
        setValueAtTime() { /* mock */ },
        exponentialRampToValueAtTime() { /* mock */ },
      };
      connect() { /* mock */ }
    }
    class MockCompressor {
      threshold = { value: 0 };
      knee = { value: 0 };
      ratio = { value: 0 };
      attack = { value: 0 };
      release = { value: 0 };
      connect() { /* mock */ }
    }
    class MockAudioContext {
      currentTime = 100;
      destination = {};
      createOscillator() { return new MockOscillator(); }
      createGain() { return new MockGain(); }
      createDynamicsCompressor() { return new MockCompressor(); }
      resume() { return Promise.resolve(); }
    }
    Object.defineProperty(window, "AudioContext", { value: MockAudioContext });
  });

  await page.goto("/");
  // Execução ativa: abre direto no Treino, com barra inferior.
  await expect(page.getByRole("heading", { name: "Treino", exact: true })).toBeVisible();
  const nav = page.locator(".area-nav");
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("button", { name: "Treino", exact: true }))
    .toHaveAttribute("aria-current", "page");
  const navBox = await nav.boundingBox();
  expect(Math.abs(navBox!.y + navBox!.height - 844)).toBeLessThanOrEqual(1);

  // Cabeçalho curto: planilha · semana, dia, foco derivado + data,
  // progresso em linha.
  await expect(page.getByRole("heading", { name: /Planilha B · Semana 1 de 1/ })).toBeVisible();
  // Rótulo é o dia da semana da data planejada (hoje), não o
  // day_key original da planilha (29/12/2026).
  const weekdayNames = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  await expect(page.locator(".day-title"))
    .toHaveText(weekdayNames[new Date().getDay()]);
  await expect(page.getByText(/Peitoral e Ombro · \d{2}\/\d{2}\/\d{4} · pendente/)).toBeVisible();
  await expect(page.getByText(/0\/2 exercícios · 0 séries · volume 0 kg/)).toBeVisible();
  await expect(page.getByText(/na planilha original/)).toHaveCount(0);

  // Exercício atual: selo "Agora" + halter juntos; etiqueta curta da
  // técnica uma vez só, com ⚠️.
  await expect(page.locator(".exercise-card.current-card")).toHaveCount(1);
  await expect(page.locator(".now-badge")).toHaveText("Agora");
  await expect(page.getByLabel("Exercício atual")).toBeVisible();
  await expect(page.getByText("⚠️ Drop-Set · 1 queda · sem pausa · só a última série"))
    .toHaveCount(1);

  // Grade de semanas: nasce recolhida, abre no botão e a preferência
  // fica salva — recarregar mantém aberta; recolher e recarregar
  // mantém recolhida.
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toHaveCount(0);
  await page.getByRole("button", { name: /Semanas/ }).click();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toBeVisible();
  await expect(page.locator(".week-legend")).toContainText("concluída");
  await page.reload();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toBeVisible();
  await page.getByRole("button", { name: /Ocultar semanas/ }).click();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /Semanas/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toHaveCount(0);

  // Relógio de descanso novo: fora da tela do exercício ele some
  // (lista do dia, Planilhas, Catálogo, Perfil) e não há
  // menu hambúrguer nem bolha sem descanso correndo.
  await expect(page.locator(".timer")).toBeHidden();
  await expect(page.locator(".timer-bubble")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Abrir menu" })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Perfil" })).toBeVisible();

  // Na tela do exercício: tempo da planilha carregado e selecionado
  // (faixa 60–90s nasce no maior), botões 30/60/90/120, ⓘ e ±15s.
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  const dialogTimer = page.getByRole("dialog", { name: /Registrar Supino Reto/ });
  await expect(dialogTimer).toBeVisible();
  const timer = page.locator(".timer");
  await expect(timer).toBeVisible();
  await expect(timer.getByText("Descanso", { exact: true })).toBeVisible();
  await expect(timer.locator(".timer-suggested")).toContainText("90 s");
  await expect(page.getByRole("timer")).toHaveText("01:30");
  await expect(timer.getByRole("button", { name: "90s", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(timer.getByRole("button", { name: "120s", exact: true })).toBeVisible();
  await expect(page.getByLabel("Tempo ajustável em segundos")).toHaveCount(0);
  await timer.getByRole("button", { name: "Sobre o tempo sugerido" }).click();
  await expect(timer.getByText("Tempo da planilha", { exact: true })).toBeVisible();
  await timer.getByRole("button", { name: "60s", exact: true }).click();
  await expect(page.getByRole("timer")).toHaveText("01:00");
  await timer.getByRole("button", { name: "Aumentar 15 segundos" }).click();
  await expect(page.getByRole("timer")).toHaveText("01:15");
  await timer.getByRole("button", { name: "Diminuir 15 segundos" }).click();
  await expect(page.getByRole("timer")).toHaveText("01:00");
  await page.getByRole("button", { name: "Iniciar tempo" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "running");
  const beepsBefore = await page.evaluate(() =>
    (window as unknown as { __beeps: unknown[] }).__beeps.length);

  // Fechar o exercício com o descanso correndo: o relógio completo
  // some e aparece a bolha flutuante só com o tempo restante.
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialogTimer).toHaveCount(0);
  await expect(timer).toBeHidden();
  const bubble = page.locator(".timer-bubble");
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveText(/00:5\d/);
  await expect(bubble).toHaveAttribute("data-timer-bubble", "running");
  // Arrastar a bolha move sem voltar ao exercício, e a posição fica
  // salva no aparelho.
  const bubbleBefore = await bubble.boundingBox();
  await page.mouse.move(
    bubbleBefore!.x + bubbleBefore!.width / 2,
    bubbleBefore!.y + bubbleBefore!.height / 2);
  await page.mouse.down();
  await page.mouse.move(84, 330, { steps: 12 });
  await page.mouse.up();
  await expect(dialogTimer).toHaveCount(0);
  await expect(bubble).toBeVisible();
  const bubbleAfter = await bubble.boundingBox();
  expect(Math.abs(bubbleAfter!.x - 40)).toBeLessThanOrEqual(2);
  expect(Math.abs(bubbleAfter!.y - 300)).toBeLessThanOrEqual(2);
  const savedBubble = await page.evaluate(() =>
    window.localStorage.getItem("bulklab-rest-bubble-position"));
  expect(JSON.parse(savedBubble!)).toEqual({ x: 40, y: 300 });
  // Trocar de área não mata contagem nem apitos; a bolha acompanha.
  await nav.getByRole("button", { name: "Planilhas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true })).toBeVisible();
  await expect(timer).toBeHidden();
  await expect(bubble).toBeVisible();
  // Planilha em uso primeiro na lista, marcada, com atalho.
  const firstPlan = page.locator("li.card").first();
  await expect(firstPlan).toContainText("Planilha B");
  await expect(firstPlan.locator(".in-use-badge")).toHaveText("em uso");
  await expect(firstPlan.getByRole("button", { name: "Ir ao treino" })).toBeVisible();
  await nav.getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Catálogo", exact: true })).toBeVisible();
  await expect(timer).toBeHidden();
  await expect(bubble).toBeVisible();
  // Perfil como tela própria: sem relógio completo por cima, foto e
  // nome da conta Google, e-mail embaixo, sem ícone duplicado à
  // direita (28/12/2026), tema e sair acessíveis.
  await nav.getByRole("button", { name: "Perfil" }).click();
  await expect(page.getByRole("heading", { name: "Perfil", exact: true })).toBeVisible();
  await expect(timer).toBeHidden();
  await expect(page.locator(".account-screen")).toContainText("Pessoa Teste Silva");
  await expect(page.locator(".account-screen")).toContainText(email);
  const avatar = page.locator(".profile-avatar");
  await expect(avatar).toBeVisible();
  await expect(avatar).toHaveAttribute("alt", "Foto de Pessoa Teste Silva");
  await expect(page.locator(".account-head img")).toHaveCount(1);
  await expect(page.getByText("Histórico · em breve")).toHaveCount(0);
  await expect(page.locator(".theme-toggle")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  const beepsAfter = await page.evaluate(() =>
    (window as unknown as { __beeps: unknown[] }).__beeps.length);
  expect(beepsAfter).toBe(beepsBefore);
  // Tocar na bolha volta ao exercício, com a contagem andando.
  await bubble.click();
  await expect(dialogTimer).toBeVisible();
  await expect(timer).toBeVisible();
  await expect(bubble).toHaveCount(0);
  await expect(timer).toHaveAttribute("data-timer-state", "running");
  await expect(page.getByRole("timer")).toHaveText(/00:5\d/);
  // Pausado com tempo restante também mostra a bolha ao fechar.
  await page.getByRole("button", { name: "Pausar tempo" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "paused");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialogTimer).toHaveCount(0);
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveAttribute("data-timer-bubble", "paused");
  await bubble.click();
  await expect(dialogTimer).toBeVisible();
  await expect(timer).toHaveAttribute("data-timer-state", "paused");
  // Parar: ao fechar, a bolha some.
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "idle");
  await expect(page.getByRole("timer")).toHaveText("01:00");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialogTimer).toHaveCount(0);
  await expect(bubble).toHaveCount(0);
  // Posição salva vale na próxima vez: recarregar, iniciar outro
  // descanso e fechar — a bolha nasce onde ele deixou. Zerar dentro
  // da tela do exercício não mostra bolha ao fechar (ele já viu o
  // 00:00 no relógio completo; sem duplicar).
  await page.reload();
  await expect(page.getByRole("heading", { name: "Treino", exact: true })).toBeVisible();
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  await expect(dialogTimer).toBeVisible();
  await timer.getByRole("button", { name: "30s", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar tempo" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "running");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(bubble).toBeVisible();
  const bubbleReloaded = await bubble.boundingBox();
  expect(Math.abs(bubbleReloaded!.x - 40)).toBeLessThanOrEqual(2);
  expect(Math.abs(bubbleReloaded!.y - 300)).toBeLessThanOrEqual(2);
  await bubble.click();
  await expect(dialogTimer).toBeVisible();
  await timer.getByRole("button", { name: "Diminuir 15 segundos" }).click();
  await timer.getByRole("button", { name: "Diminuir 15 segundos" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "finished");
  await expect(page.getByRole("timer")).toHaveText("00:00");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialogTimer).toHaveCount(0);
  await expect(bubble).toHaveCount(0);

  // Bolha no zero + ✕ (28/12/2026): relógio falso para zerar fora
  // da tela sem esperar de verdade. Descanso curto: 30s, play, −15s
  // (15s restantes) e fechar o exercício.
  await page.clock.install();
  const bubbleClose = page.getByRole("button",
    { name: "Fechar bolha do descanso" });
  const beepCount = () => page.evaluate(() =>
    (window as unknown as { __beeps: unknown[] }).__beeps.length);
  const startShortRestAndClose = async () => {
    await page.locator(".exercise-card").first().locator(".item-name").first().click();
    await expect(dialogTimer).toBeVisible();
    await timer.getByRole("button", { name: "30s", exact: true }).click();
    await page.getByRole("button", { name: "Iniciar tempo" }).click();
    await timer.getByRole("button",
      { name: "Diminuir 15 segundos" }).click();
    await expect(page.getByRole("timer")).toHaveText("00:15");
    await page.getByRole("button", { name: "Fechar registro" }).click();
    await expect(dialogTimer).toHaveCount(0);
    await expect(bubble).toBeVisible();
    await expect(bubble).toHaveText("00:15");
    await expect(bubble).toHaveAttribute("data-timer-bubble", "running");
    await expect(bubbleClose).toBeVisible();
  };

  // ✕ só esconde a bolha: não volta ao exercício, não cancela os
  // apitos agendados e a contagem continua por trás.
  await startShortRestAndClose();
  const beepsBeforeDismiss = await beepCount();
  await bubbleClose.click();
  await expect(bubble).toHaveCount(0);
  await expect(bubbleClose).toHaveCount(0);
  await expect(dialogTimer).toHaveCount(0);
  expect(await beepCount()).toBe(beepsBeforeDismiss);
  await page.clock.fastForward(5_000);
  await expect(bubble).toHaveCount(0);
  // Reabrir mostra o relógio andando (15s − 5s escondida = 10s) e,
  // ao fechar de novo, a bolha volta a aparecer.
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  await expect(dialogTimer).toBeVisible();
  await expect(timer).toHaveAttribute("data-timer-state", "running");
  await expect(page.getByRole("timer")).toHaveText("00:10");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveText("00:10");

  // Zerar fora da tela: a bolha não fecha — fica em 00:00 piscando
  // verde/vermelho até ele tocar nela ou fechar no ✕.
  await page.clock.fastForward(11_000);
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveText("00:00");
  await expect(bubble).toHaveAttribute("data-timer-bubble", "finished");
  await expect(bubble).toHaveClass(/timer-bubble-finished/);
  const bubbleColors = new Set<string>();
  for (let i = 0; i < 14; i += 1) {
    bubbleColors.add(await bubble.evaluate(
      (el) => getComputedStyle(el).backgroundColor));
    await page.waitForTimeout(100);
  }
  expect(bubbleColors.has("rgb(200, 30, 30)")).toBe(true);
  expect(bubbleColors.size).toBeGreaterThanOrEqual(2);
  // Mais de um segundo depois, continua aberta piscando.
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveText("00:00");
  // Tocar na bolha piscando volta ao exercício e encerra o alerta:
  // fechar de novo não mostra bolha.
  await bubble.click();
  await expect(dialogTimer).toBeVisible();
  await expect(timer).toHaveAttribute("data-timer-state", "finished");
  await expect(page.getByRole("timer")).toHaveText("00:00");
  await expect(bubble).toHaveCount(0);
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialogTimer).toHaveCount(0);
  await expect(bubble).toHaveCount(0);

  // ✕ também encerra o 00:00 piscando, sem voltar ao exercício.
  await startShortRestAndClose();
  await page.clock.fastForward(16_000);
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveText("00:00");
  await expect(bubble).toHaveAttribute("data-timer-bubble", "finished");
  await bubbleClose.click();
  await expect(bubble).toHaveCount(0);
  await expect(dialogTimer).toHaveCount(0);
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  await expect(dialogTimer).toBeVisible();
  await expect(timer).toHaveAttribute("data-timer-state", "finished");
  await expect(page.getByRole("timer")).toHaveText("00:00");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(bubble).toHaveCount(0);

  // Escondida no ✕ quando zera, a bolha não ressuscita — os apitos
  // agendados continuam (nada é cancelado) e o 00:00 está no
  // exercício ao reabrir.
  await startShortRestAndClose();
  const beepsBeforeHiddenFinish = await beepCount();
  await bubbleClose.click();
  await expect(bubble).toHaveCount(0);
  await page.clock.fastForward(16_000);
  await expect(bubble).toHaveCount(0);
  expect(await beepCount()).toBe(beepsBeforeHiddenFinish);
  const finalBeepsScheduled = await page.evaluate(() =>
    (window as unknown as {
      __beeps: { frequency: number; stop: number | null }[];
    }).__beeps.some((b) => b.frequency === 2093 && b.stop !== null));
  expect(finalBeepsScheduled).toBe(true);
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  await expect(dialogTimer).toBeVisible();
  await expect(timer).toHaveAttribute("data-timer-state", "finished");
  await expect(page.getByRole("timer")).toHaveText("00:00");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(bubble).toHaveCount(0);
  await page.clock.setSystemTime(new Date());
  await page.clock.resume();

  // Atalho "Ir ao treino" da planilha em uso.
  await nav.getByRole("button", { name: "Planilhas", exact: true }).click();
  await page.locator("li.card").first()
    .getByRole("button", { name: "Ir ao treino" }).click();
  await expect(page.getByRole("heading", { name: "Treino", exact: true })).toBeVisible();

  // Folha no celular: barra some, relógio na base, Salvar visível,
  // ⚠️ na etiqueta e na série onde a técnica vale.
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  const dialog = dialogTimer;
  await expect(dialog).toBeVisible();
  await expect(nav).toBeHidden();
  const sheetTimer = await page.locator(".timer").boundingBox();
  expect(Math.abs(sheetTimer!.y + sheetTimer!.height - 844)).toBeLessThanOrEqual(1);
  await expect(dialog.getByText("⚠️ Drop-Set · 1 queda · sem pausa · só a última série"))
    .toBeVisible();
  await expect(dialog.getByLabel("Técnica nesta série: Drop-Set")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Salvar Supino Reto" })).toBeVisible();
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(nav).toBeVisible();

  // Tela larga: coluna fixa à esquerda e folha à direita com a
  // lista visível; cronômetro junto da folha.
  await page.setViewportSize({ width: 1280, height: 800 });
  const sideBox = await nav.boundingBox();
  expect(sideBox!.x).toBe(0);
  expect(sideBox!.width).toBe(220);
  expect(sideBox!.height).toBe(800);
  await expect(nav.getByRole("button", { name: "Perfil" })).toBeVisible();
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  await expect(dialog).toBeVisible();
  // A lista encolhe quando o App recebe o aviso da folha aberta.
  await expect(page.locator(".app-shell.sheet-open")).toHaveCount(1);
  const sheetBox = await page.locator(".modal-sheet").boundingBox();
  expect(sheetBox!.x).toBeGreaterThan(640);
  expect(sheetBox!.width).toBeLessThanOrEqual(560);
  expect(Math.abs(sheetBox!.x + sheetBox!.width - 1280)).toBeLessThanOrEqual(1);
  const cardBox = await page.locator(".exercise-card").first().boundingBox();
  expect(cardBox!.x + cardBox!.width).toBeLessThan(sheetBox!.x);
  const wideTimer = await page.locator(".timer").boundingBox();
  expect(wideTimer!.x).toBeGreaterThanOrEqual(sheetBox!.x);
  expect(wideTimer!.x + wideTimer!.width).toBeLessThanOrEqual(1280);
  await expect(dialog.getByRole("button", { name: "Salvar Supino Reto" })).toBeVisible();
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(dialog).toHaveCount(0);
});
