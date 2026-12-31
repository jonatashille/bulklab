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
    plans: [
      { id: "plan-1", name: "Planilha Teste", readonly: false, kind: "own", archived_at: null, draft: false, availability: "available", record_display: {} },
      // Outra planilha com comentário e série extra ligados na planilha.
      { id: "plan-2", name: "Outra Planilha", readonly: false, kind: "own", archived_at: null, draft: false, availability: "available",
        record_display: { comment: true, extraSet: true, restHint: true, copyPrevious: true } },
    ],
    plan_weeks: [
      { id: "week-1", plan_id: "plan-1", week_number: 1 },
      { id: "week-2", plan_id: "plan-1", week_number: 2 },
      { id: "week-3", plan_id: "plan-2", week_number: 1 },
    ],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Peito", position: 0 },
      { id: "day-2", plan_id: "plan-1", week_id: "week-2", day_key: "seg", focus: "Peito", position: 0 },
      { id: "day-3", plan_id: "plan-2", week_id: "week-3", day_key: "seg", focus: "Peito", position: 0 },
    ],
    plan_items: [1, 2, 3].map((n) => ({
      id: `item-${n}`, plan_id: n === 3 ? "plan-2" : "plan-1", day_id: `day-${n}`, exercise_id: 1,
      display_name: "Supino Reto", position: 0, sets: 2, reps_label: "8-12",
      rest_min: 60, rest_max: 90, variation: "", note: "",
      group_key: null, group_kind: null, group_rest_sec: null,
      // Na outra planilha, "adicionar queda no treino" e outro lado ligados.
      record_display: n === 3 ? { drops: true, otherSide: true } : null,
    })).concat([
      { id: "item-4", plan_id: "plan-2", day_id: "day-3", exercise_id: 2,
        display_name: "Rosca Direta", position: 1, sets: 1, reps_label: "NO REPS",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
      { id: "item-5", plan_id: "plan-2", day_id: "day-3", exercise_id: 1,
        display_name: "Supino Cluster", position: 2, sets: 2, reps_label: "15",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null,
        record_display: { otherSide: true } },
      { id: "item-6", plan_id: "plan-2", day_id: "day-3", exercise_id: 3,
        display_name: "Tríceps Testa", position: 3, sets: 2, reps_label: "NO REPS",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
    ]),
    plan_item_techniques: [
      ...[1, 2, 3].map((n) => ({
        id: `pt-${n}`, plan_id: "plan-1", item_id: `item-${n}`, technique_id: 1,
        scope: "last_set", set_index: null, params: {}, position: 0,
      })),
      { id: "pt-4", plan_id: "plan-2", item_id: "item-4", technique_id: 2,
        scope: "exercise", set_index: null, params: { ladderSteps: 4, ladderStepSec: 1 }, position: 0 },
      { id: "pt-5", plan_id: "plan-2", item_id: "item-5", technique_id: 3,
        scope: "exercise", set_index: null, params: { blockReps: 3, blockRestSec: 10 }, position: 0 },
      { id: "pt-6", plan_id: "plan-2", item_id: "item-6", technique_id: 4,
        scope: "exercise", set_index: null, params: { holdSec: 3 }, position: 0 },
      { id: "pt-7", plan_id: "plan-2", item_id: "item-6", technique_id: 5,
        scope: "exercise", set_index: null, params: {}, position: 1 },
    ],
    plan_day_own_items: [{
      id: "own-1", plan_id: "plan-1", day_id: "day-1", kind: "aerobico",
      name: "Bike", minutes: 20, note: "", position: 0,
    }],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", modality: "musculação",
        video_url: "https://www.youtube.com/watch?v=apmprS8H1MY", video_status: "ok" },
      { id: 2, name: "Rosca Direta", muscle_group: "Bíceps", modality: "musculação",
        video_url: null, video_status: "missing" },
      { id: 3, name: "Tríceps Testa", muscle_group: "Tríceps", modality: "musculação",
        video_url: null, video_status: "missing" },
    ],
    techniques: [
      { id: 1, name: "Drop-Set", kind: "estrutura", description: "Queda sem pausa.",
        params: {}, video_url: null },
      { id: 2, name: "Tensão Progressiva", kind: "execucao", description: "Escada de pico.",
        params: { recordType: "ladder", ladderStepSec: 1 }, video_url: null },
      { id: 3, name: "Cluster", kind: "estrutura", description: "Blocos curtos.",
        params: { blockReps: 3, blockRestSec: 10 }, video_url: null },
      { id: 4, name: "Contração de Pico", kind: "execucao", description: "Segura 3s.",
        params: { holdSec: 3 }, video_url: null },
      { id: 5, name: "No-Stop", kind: "estrutura", description: "Alterna os lados.",
        params: {}, video_url: null },
    ],
    exercise_aliases: [],
    executions: [], execution_days: [], execution_records: [], execution_own_items: [],
  };


  // RPCs de gestão (start/set status) com o mesmo comportamento do
  // banco: uma ativa por vez, dias/own copiados da planilha.
  const handleRpc = (route: import("@playwright/test").Route): boolean => {
    const url = new URL(route.request().url());
    const fn = url.pathname.split("/").pop() ?? "";
    if (fn === "start_execution") {
      const body = route.request().postDataJSON() as {
        p_plan_id: string; p_started_on: string; p_pause_current: boolean;
      };
      const active = tables.executions.find((e) => e.status === "active");
      if (active && !body.p_pause_current) {
        void route.fulfill({ status: 400, json: { message: "pause a atual" } });
        return true;
      }
      if (active) active.status = "paused";
      const execution = {
        id: `exec-${tables.executions.length + 1}`, owner_id: owner,
        plan_id: body.p_plan_id, status: "active",
        started_on: body.p_started_on, updated_at: new Date().toISOString(),
      };
      tables.executions.push(execution);
      const dayIndex: Record<string, number> = {
        dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6,
      };
      const start = new Date(`${body.p_started_on}T00:00:00Z`);
      for (const week of tables.plan_weeks.filter((w) => w.plan_id === body.p_plan_id)) {
        for (const day of tables.plan_days.filter((d) => d.week_id === week.id)) {
          const offset = (dayIndex[day.day_key as string] - start.getUTCDay() + 7) % 7;
          const planned = new Date(start);
          planned.setUTCDate(planned.getUTCDate()
            + (Number(week.week_number) - 1) * 7 + offset);
          const execDay = {
            id: `exec-day-${tables.execution_days.length + 1}`,
            owner_id: owner, execution_id: execution.id,
            plan_day_id: day.id, week_number: week.week_number,
            day_key: day.day_key,
            planned_date: planned.toISOString().slice(0, 10),
            status: "pending", comment: "", closed_at: null,
          };
          tables.execution_days.push(execDay);
          for (const own of tables.plan_day_own_items.filter((o) => o.day_id === day.id)) {
            tables.execution_own_items.push({
              id: `exec-own-${tables.execution_own_items.length + 1}`,
              owner_id: owner, execution_day_id: execDay.id,
              plan_own_item_id: own.id, kind: own.kind, name: own.name,
              minutes: own.minutes, done: false, position: own.position,
            });
          }
        }
      }
      void route.fulfill({ json: execution.id });
      return true;
    }
    if (fn === "set_execution_status") {
      const body = route.request().postDataJSON() as {
        p_execution_id: string; p_status: string;
      };
      if (body.p_status === "active") {
        for (const e of tables.executions) {
          if (e.status === "active" && e.id !== body.p_execution_id) {
            e.status = "paused";
          }
        }
      }
      const target = tables.executions.find((e) => e.id === body.p_execution_id);
      if (target) {
        target.status = body.p_status;
        target.updated_at = new Date().toISOString();
      }
      void route.fulfill({ json: body.p_execution_id });
      return true;
    }
    return false;
  };

  await page.route("**/rest/v1/**", (route) => {
    if (handleRpc(route)) return;
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    const method = route.request().method();
    if (method === "GET") {
      const status = url.searchParams.get("status")?.replace("eq.", "");
      return route.fulfill({
        json: status ? rows.filter((r) => r.status === status) : rows,
      });
    }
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

  // Mock de Web Audio/vibração para conferir o padrão de apitos agendado.
  await page.addInitScript(() => {
    const w = window as unknown as {
      __beeps: unknown[]; __vibrations: unknown[];
      __gainPeaks: number[]; __compressors: number;
    };
    w.__beeps = []; w.__vibrations = []; w.__gainPeaks = []; w.__compressors = 0;
    class MockOscillator {
      frequency = { value: 0 };
      type = "sine";
      startAt = 0;
      connect() { /* mock */ }
      disconnect() { /* mock */ }
      start(t: number) { this.startAt = t; }
      stop(t?: number) {
        w.__beeps.push({
          start: this.startAt, stop: t ?? null,
          frequency: this.frequency.value, type: this.type,
        });
      }
    }
    class MockGain {
      gain = {
        value: 0,
        setValueAtTime(v: number) { w.__gainPeaks.push(v); },
        exponentialRampToValueAtTime(v: number) { w.__gainPeaks.push(v); },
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
      createDynamicsCompressor() { w.__compressors += 1; return new MockCompressor(); }
      resume() { return Promise.resolve(); }
    }
    Object.defineProperty(window, "AudioContext", { value: MockAudioContext });
    Object.defineProperty(navigator, "vibrate", {
      value: (pattern: unknown) => { w.__vibrations.push(pattern); return true; },
    });
  });

  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.goto("/");
  // Gestão só em Planilhas: Treino sem ativa manda para lá, sem
  // lista de iniciar nem menu de execução.
  await page.locator(".area-nav").getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nenhuma planilha em uso" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ações da execução" })).toHaveCount(0);
  await page.getByRole("button", { name: "Ir para Planilhas" }).click();
  const testCard = page.locator("li.card", { hasText: "Planilha Teste" });
  await testCard.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByText(/Planilha em uso/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ações da execução" })).toHaveCount(0);
  // Cabeçalho curto: planilha · semana. Grade de semanas recolhida
  // atrás de "Semanas" (primeira vez); abrir mostra resumo, grade
  // com estado por cor e legenda.
  await expect(page.getByRole("heading", { name: /Planilha Teste · Semana 1 de 2/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toHaveCount(0);
  await page.getByRole("button", { name: /Semanas/ }).click();
  await expect(page.getByText(/Você está na Semana 1 de 2 · faltam 1 semana · termina na semana de \d{2}\/\d{2} a \d{2}\/\d{2}\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toHaveClass(/week-current/);
  await expect(page.getByRole("button", { name: "Semana 2, futura planejada" })).toHaveClass(/week-future/);
  await expect(page.locator(".week-legend")).toContainText("concluída");
  await expect(page.locator(".week-legend")).toContainText("futura sem planilha");
  await expect(page.getByText("1. Supino Reto")).toBeVisible();
  // Exercício atual: card destacado com selo "Agora" + halter juntos.
  await expect(page.locator(".exercise-card.current-card")).toHaveCount(1);
  await expect(page.getByLabel("Exercício atual")).toBeVisible();
  await expect(page.locator(".now-badge")).toHaveText("Agora");
  // Etiqueta curta da técnica com escopo, uma vez só no topo do card.
  await expect(page.getByText("⚠️ Drop-Set · 1 queda · sem pausa · só a última série")).toBeVisible();
  // Descrição da técnica recolhida no card: texto só depois da setinha,
  // e tocar nela não abre o modal de registro.
  await expect(page.getByText("Queda sem pausa.")).toHaveCount(0);
  await page.getByRole("button", { name: "Descrição da técnica Drop-Set" }).click();
  await expect(page.getByText("Queda sem pausa.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Descrição da técnica Drop-Set" }).click();
  await expect(page.getByText("Queda sem pausa.")).toHaveCount(0);

  // Tocar no card abre o registro em modal, sem ícone de lápis e sem
  // passar pelo menu ⋯ (que não abre o modal).
  await expect(page.locator(".exercise-card")).toHaveCount(1);
  await expect(page.locator(".register-button")).toHaveCount(0);
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await expect(page.getByRole("menuitem", { name: "Registrar" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Pular exercício" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator(".exercise-card").locator(".item-name").first().click();
  await expect(page.getByRole("dialog", { name: /Registrar Supino Reto/ })).toBeVisible();
  // Tela clean: padrão da técnica (drop-set mostra a queda e o ⚠️) e
  // nada além do configurado — sem comentário, vídeos, sugestão,
  // técnicas editáveis nem botão de "mostrar tudo".
  // Prescrição sem parâmetros salvos: Drop-Set nasce com 1 queda e
  // 0s de pausa no registro.
  await expect(page.getByLabel("Repetições da queda 1 da série 2")).toBeVisible();
  await expect(page.getByText(/queda 1 \(sem pausa\)/)).toBeVisible();
  // Queda prescrita aparece mesmo com "adicionar queda" desligado, e
  // sem botão de adicionar outra. ⚠️ só na série onde a técnica vale
  // (só a última): série 2 tem, série 1 não.
  await expect(page.getByRole("button", { name: "+ Queda" })).toHaveCount(0);
  await expect(page.getByLabel("Técnica nesta série: Drop-Set")).toHaveCount(1);
  await expect(page.locator(".set-block").nth(0).getByLabel(/Técnica nesta série/)).toHaveCount(0);
  await expect(page.locator(".set-block").nth(1).getByLabel("Técnica nesta série: Drop-Set")).toBeVisible();
  await expect(page.getByRole("dialog").getByText(/⚠️ Drop-Set/)).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Comentário", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Vídeo do exercício" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Mostrar tudo/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ Outro lado" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ Série", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ Extra" })).toHaveCount(0);
  // Descrição recolhida também no modal.
  await expect(page.getByRole("dialog").getByText("Queda sem pausa.")).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Descrição da técnica Drop-Set" }).click();
  await expect(page.getByRole("dialog").getByText("Queda sem pausa.")).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Aquecimento" })).toHaveCount(0);
  // Relógio de descanso novo (28/12/2026): tempo da planilha
  // carregado e selecionado — faixa 60–90s nasce no maior, 90s —
  // botões 30/60/90/120, sem campo livre, ⓘ "Tempo da planilha".
  const timer = page.locator(".timer");
  await expect(timer).toBeVisible();
  await expect(timer.getByText("Descanso", { exact: true })).toBeVisible();
  await expect(timer.locator(".timer-suggested")).toContainText("90 s");
  await expect(page.getByRole("timer")).toHaveText("01:30");
  for (const preset of ["30s", "60s", "90s", "120s"]) {
    await expect(timer.getByRole("button", { name: preset, exact: true })).toBeVisible();
  }
  await expect(timer.getByRole("button", { name: "90s", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(timer.getByRole("button", { name: "60s", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await expect(page.getByLabel("Tempo ajustável em segundos")).toHaveCount(0);
  await timer.getByRole("button", { name: "Sobre o tempo sugerido" }).click();
  await expect(timer.getByText("Tempo da planilha", { exact: true })).toBeVisible();
  await timer.getByRole("button", { name: "Sobre o tempo sugerido" }).click();
  await expect(timer.getByText("Tempo da planilha", { exact: true })).toHaveCount(0);
  // Selecionar outro tempo atualiza o relógio, um só selecionado.
  await timer.getByRole("button", { name: "60s", exact: true }).click();
  await expect(page.getByRole("timer")).toHaveText("01:00");
  await expect(timer.getByRole("button", { name: "60s", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(timer.getByRole("button", { name: "90s", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  // ±15s ao lado do relógio, sem ficar negativo.
  await timer.getByRole("button", { name: "Aumentar 15 segundos" }).click();
  await expect(page.getByRole("timer")).toHaveText("01:15");
  await timer.getByRole("button", { name: "Diminuir 15 segundos" }).click();
  await expect(page.getByRole("timer")).toHaveText("01:00");
  // Relógio grande e legível; play/pausa/stop juntos embaixo.
  expect(parseFloat(await page.getByRole("timer")
    .evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(32);
  const playBox = await page.getByRole("button", { name: "Iniciar tempo" }).boundingBox();
  const pauseBox = await page.getByRole("button", { name: "Pausar tempo" }).boundingBox();
  const stopBox = await page.getByRole("button", { name: "Parar" }).boundingBox();
  expect(Math.abs(playBox!.y - pauseBox!.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(pauseBox!.y - stopBox!.y)).toBeLessThanOrEqual(2);
  expect(stopBox!.x).toBeGreaterThan(pauseBox!.x);
  // Play inicia; barra de progresso diminui; pausa congela (ícone
  // continua pause, destacado); retomar segue; stop restaura o
  // tempo selecionado.
  await page.getByRole("button", { name: "Iniciar tempo" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "running");
  await page.waitForTimeout(1300);
  const progressWidth = await timer.locator(".timer-progress-bar")
    .evaluate((el) => parseFloat((el as HTMLElement).style.width));
  expect(progressWidth).toBeLessThan(100);
  expect(progressWidth).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pausar tempo" }).click();
  const resumeButton = page.getByRole("button", { name: "Retomar tempo" });
  await expect(resumeButton).toHaveClass(/active/);
  await expect(resumeButton).toHaveAttribute("aria-pressed", "true");
  expect(await resumeButton.locator("svg rect").count()).toBe(2);
  expect(await resumeButton.locator("svg path").count()).toBe(0);
  const pausedClock = await page.getByRole("timer").textContent();
  await page.waitForTimeout(1300);
  await expect(page.getByRole("timer")).toHaveText(pausedClock!);
  await resumeButton.click();
  await page.waitForTimeout(1300);
  await expect(page.getByRole("timer")).not.toHaveText(pausedClock!);
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(timer).toHaveAttribute("data-timer-state", "idle");
  await expect(page.getByRole("timer")).toHaveText("01:00");
  // Padrão de apitos agendado: 1 faltando 5s; ao zerar, 2 curtos +
  // 1 longo. ±15s correndo reagenda para o novo fim.
  await page.evaluate(() => {
    (window as unknown as { __beeps: unknown[] }).__beeps = [];
  });
  await timer.getByRole("button", { name: "30s", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar tempo" }).click();
  await timer.getByRole("button", { name: "Diminuir 15 segundos" }).click();
  await expect(page.getByRole("timer")).toHaveText(/00:1[45]/);
  const allBeeps = (await page.evaluate(() =>
    (window as unknown as {
      __beeps: { start: number; stop: number; frequency: number; type: string }[];
    }).__beeps))
    .filter((b) => b.frequency >= 600 && b.stop !== null); // fora keep-alive e cancelamentos
  // Último agendamento (depois do −15s): aviso aos 10s, fim aos 15s.
  // Apitos estridentes (28/12/2026): fundamental quadrada aguda —
  // 1760 Hz no aviso, 2093 Hz no fim — com harmônicos em 2× e 3×,
  // envelope no pico máximo e compressor segurando a soma.
  const fundamentals = allBeeps
    .filter((b) => b.frequency === 1760 || b.frequency === 2093);
  const lastBeeps = fundamentals.slice(-4);
  expect(lastBeeps.map((b) => b.frequency)).toEqual([1760, 2093, 2093, 2093]);
  expect(lastBeeps.every((b) => b.type === "square")).toBe(true);
  const harmonics = allBeeps.filter((b) =>
    [3520, 5280, 4186, 6279].includes(b.frequency));
  expect(harmonics.length).toBeGreaterThanOrEqual(12); // 2 harmônicos × 4 apitos × agendamentos
  const offsets = lastBeeps.map((b) => Math.round((b.start - 100) * 100) / 100);
  expect(offsets[0]).toBeGreaterThan(9);
  expect(offsets[0]).toBeLessThan(11);
  expect(offsets[1]).toBeGreaterThan(14);
  expect(offsets[1]).toBeLessThan(16);
  const durations = lastBeeps.map((b) => Math.round((b.stop - b.start) * 100) / 100);
  expect(durations[0]).toBeCloseTo(0.27, 1); // aviso dos 5s
  expect(durations[1]).toBeCloseTo(0.21, 1); // curto
  expect(durations[2]).toBeCloseTo(0.21, 1); // curto
  expect(durations[3]).toBeGreaterThan(0.7); // longo
  const audio = await page.evaluate(() => ({
    peaks: (window as unknown as { __gainPeaks: number[] }).__gainPeaks,
    compressors: (window as unknown as { __compressors: number }).__compressors,
  }));
  expect(Math.max(...audio.peaks)).toBe(1); // envelope no máximo
  expect(audio.compressors).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("timer")).toHaveText("00:30");
  await page.getByLabel("Repetições da série 1").fill("10");
  await page.getByLabel("Carga da série 1").fill("80");
  await page.getByLabel("Repetições da série 2").fill("8");
  await page.getByLabel("Carga da série 2").fill("80");
  await page.getByLabel("Repetições da queda 1 da série 2").fill("6");
  await page.getByLabel("Carga da queda 1 da série 2").fill("60");
  await page.getByRole("button", { name: "Salvar Supino Reto" }).click();
  await page.getByRole("button", { name: "Concluir registro" }).click();
  // Esforço percebido (30/12/2026): escolher e salvar grava no
  // registro e aparece no card; depois vem o modal do dia.
  const effort = page.getByRole("dialog", { name: "Esforço percebido" });
  await expect(effort).toBeVisible();
  await effort.getByRole("button", { name: "4 · Puxado" }).click();
  await effort.getByRole("button", { name: "Salvar esforço" }).click();
  await expect(page.getByText(/1\/1 exercícios/)).toBeVisible();
  await expect(page.locator(".exercise-card")).toContainText("Puxado");
  // Todos os exercícios feitos: modal de celebração pede a
  // confirmação do dia, com exercícios/séries/reps/volume. O dia
  // ainda não fechou: "Continuar treinando" mantém aberto.
  const dayCelebration = page.getByRole("dialog", { name: "Treino concluído" });
  await expect(dayCelebration).toBeVisible();
  await expect(dayCelebration).toContainText("24");
  await expect(dayCelebration).toContainText("reps");
  await expect(dayCelebration).toContainText(/1\.800 kg|1800 kg/);
  await dayCelebration.getByRole("button", { name: "Continuar treinando" }).click();
  await expect(dayCelebration).toHaveCount(0);
  await expect(page.getByText(/Peito · \d{2}\/\d{2}\/\d{4} · pendente/)).toBeVisible();
  // Comentário do dia sempre visível no fim da tela do treino.
  await page.getByLabel("Comentário do dia").fill("Treino forte hoje");
  await page.getByRole("button", { name: "Salvar comentário do dia" }).click();
  await expect(page.getByText("Comentário do dia salvo.")).toBeVisible();
  await expect(page.getByText(/volume 1\.800 kg|volume 1800 kg/)).toBeVisible();

  // Fora da tela do exercício o relógio some: na lista do dia ele
  // não fica sobre tudo. Sem menu hambúrguer.
  await expect(page.locator(".timer")).toBeHidden();
  await expect(page.getByRole("button", { name: "Abrir menu" })).toHaveCount(0);
  await page.getByRole("button", { name: "Marcar feito" }).click();
  await expect(page.getByText(/Bike.*feito/)).toBeVisible();

  // Concluir pelo menu do dia abre o modal do dia (avaliação
  // obrigatória, comentário já trazido) e fecha a semana 1: modal
  // da semana com os dias e o volume; "Ver a Semana 2" leva à
  // semana liberada.
  await page.getByRole("button", { name: "Ações do dia" }).click();
  await page.getByRole("menuitem", { name: "Encerrar concluído" }).click();
  const menuDay = page.getByRole("dialog", { name: "Treino concluído" });
  await expect(menuDay.getByLabel("Comentário do dia"))
    .toHaveValue("Treino forte hoje");
  await menuDay.getByRole("button", { name: "Concluir treino" }).click();
  await expect(menuDay).toContainText(
    "Avalie o treino para concluir: toque em uma estrela.");
  await menuDay.getByRole("button", { name: "4 estrelas" }).click();
  await menuDay.getByRole("button", { name: "Concluir treino" }).click();
  const weekCelebration = page.getByRole("dialog", { name: "Semana 1 concluída" });
  await expect(weekCelebration).toBeVisible();
  await expect(weekCelebration).toContainText(/1\.800 kg|1800 kg/);
  await weekCelebration.getByRole("button", { name: "Ver a Semana 2" }).click();
  await expect(weekCelebration).toHaveCount(0);
  // Comentário gravado no dia da semana 1.
  expect(tables.execution_days.some((d) => d.comment === "Treino forte hoje")).toBe(true);
  // Semana 1 concluída na grade (✓) e clique na 2 abre a semana.
  await expect(page.getByRole("button", { name: "Semana 1, concluída" })).toHaveText("1✓");
  await page.getByRole("button", { name: "Semana 2, atual" }).click();
  await expect(page.getByText(/semana aberta: 2/)).toBeVisible();

  // Offline: registra na semana 2 sem rede e sincroniza ao voltar.
  await context.setOffline(true);
  await page.locator(".exercise-card").locator(".item-name").first().click();
  await expect(page.getByRole("dialog", { name: /Registrar Supino Reto/ })).toBeVisible();
  await page.getByLabel("Repetições da série 1").fill("9");
  await page.getByLabel("Carga da série 1").fill("85");
  // Fechar com registro sem salvar pergunta se quer salvar num modal
  // de verdade sobre a tela (não mensagem no rodapé): Cancelar volta
  // ao registro com o dado lá; Esc abre de novo e tocar fora da
  // pergunta cancela; o ✕ abre e "Salvar e fechar" fecha salvando.
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  const confirm = page.getByRole("alertdialog", { name: "Salvar alterações?" });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole("heading", { name: "Quer salvar antes de fechar?" })).toBeVisible();
  await expect(page.locator(".confirm-overlay")).toBeVisible();
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByLabel("Repetições da série 1")).toHaveValue("9");
  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  await page.locator(".confirm-overlay").click({ position: { x: 4, y: 4 } });
  await expect(confirm).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /Registrar Supino Reto/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Salvar e fechar" }).click();
  // Salvo em andamento: não concluiu, exercício continua atual e as
  // linhas em branco voltam ao reabrir.
  await expect(page.getByText(/em andamento/)).toBeVisible();
  await expect(page.getByText(/0\/1 exercícios/)).toBeVisible();
  await page.locator(".exercise-card").locator(".item-name").first().click();
  await expect(page.getByLabel("Repetições da série 1")).toHaveValue("9");
  await expect(page.getByLabel("Repetições da série 2")).toHaveValue("");
  await expect(page.getByLabel("Repetições da queda 1 da série 2")).toBeVisible();
  await page.getByRole("button", { name: "Concluir registro" }).click();
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();
  // Modal do dia também offline; avaliar e concluir fecha dia,
  // semana e planilha, com confete na tela toda por cima do modal.
  const lastDay = page.getByRole("dialog", { name: "Treino concluído" });
  await expect(lastDay).toBeVisible();
  await lastDay.getByRole("button", { name: "5 estrelas" }).click();
  await lastDay.getByRole("button", { name: "Concluir treino" }).click();
  const planCelebration = page.getByRole("dialog",
    { name: "Planilha Teste concluída" });
  await expect(planCelebration).toBeVisible();
  await expect(page.locator(".confetti")).toBeVisible();
  // Resumo da planilha (29/12/2026): anel 100%, 2/2 treinos,
  // registros/séries/reps somados, volume total e a nova máxima
  // (85 kg superando os 80 kg da semana 1; a primeira marca não conta).
  await expect(planCelebration).toContainText("100%");
  await expect(planCelebration).toContainText("2/2 treinos");
  await expect(planCelebration).toContainText("2 concluídos · 0 pulados");
  await expect(planCelebration).toContainText("2/2 semanas");
  await expect(planCelebration).toContainText("registros");
  await expect(planCelebration).toContainText("33");
  await expect(planCelebration).toContainText("reps");
  await expect(planCelebration).toContainText(/2\.565 kg|2565 kg/);
  await expect(planCelebration).toContainText("volume total levantado");
  await expect(planCelebration).toContainText("novas máximas no caminho");
  await expect(page.getByText(/aguardando sincronização/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/aguardando sincronização/)).toBeHidden({ timeout: 15_000 });
  expect(tables.execution_records.length).toBe(2);
  await planCelebration
    .getByRole("button", { name: "Escolher a próxima planilha" }).click();
  await page.reload();
  // Sem execução ativa, abre em Planilhas (gestão mora lá).
  await expect(page.getByRole("heading", { name: "Minhas planilhas" })).toBeVisible();
  await expect(page.getByText("Outra Planilha")).toBeVisible();
  // Inicia a outra: comentário e série extra ligados NA PLANILHA
  // aparecem no registro; "adicionar série" não existe mais.
  const otherCard = page.locator("li.card", { hasText: "Outra Planilha" });
  await otherCard.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByRole("heading", { name: /Outra Planilha · Semana/ })).toBeVisible();
  await page.locator(".exercise-card").first().locator(".item-name").first().click();
  await expect(page.getByRole("dialog", { name: /Registrar Supino Reto/ })).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Comentário", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Extra" })).toBeVisible();
  // Com "adicionar queda" ligado no exercício, o botão aparece e a
  // queda prescrita continua lá.
  // Prescrição sem parâmetros salvos: Drop-Set nasce com 1 queda e
  // 0s de pausa no registro.
  await expect(page.getByLabel("Repetições da queda 1 da série 2")).toBeVisible();
  await expect(page.getByText(/queda 1 \(sem pausa\)/).first()).toBeVisible();
  // Outro lado é por série: linha embaixo de cada série, sem botão
  // "+ Outro lado" — a linha já nasce por série.
  await expect(page.getByRole("button", { name: "+ Outro lado" })).toHaveCount(0);
  await expect(page.getByLabel("Repetições da outro lado da série 1")).toBeVisible();
  await expect(page.getByLabel("Repetições da outro lado da série 2")).toBeVisible();
  // Descanso ligado na planilha: um divisor só, entre as séries
  // (depois do outro lado da 1), com o texto embutido na linha e
  // sem "sugerido"; entre um lado e o outro, nada.
  await expect(page.getByRole("dialog").locator(".set-divider")).toHaveCount(1);
  await expect(page.getByRole("dialog").locator(".set-divider"))
    .toHaveText("descanso 60–90s");
  await expect(page.getByText(/descanso sugerido/)).toHaveCount(0);
  const blockLabels = await page.locator(".set-block .set-label").allTextContents();
  expect(blockLabels.map((t) => t.trim().replace(/\s+/g, " "))).toEqual([
    "Série 1", "↳ Outro lado",
    "Série 2 ⚠️", "↳ queda 1 (sem pausa)",
    "↳ Outro lado ⚠️", "↳ queda 1 (sem pausa)",
  ]);
  await expect(page.getByRole("button", { name: "+ Queda" })).toHaveCount(4);
  await expect(page.getByRole("button", { name: "+ Série", exact: true })).toHaveCount(0);
  // Copiar série anterior: um botão só, embaixo da série completa,
  // copiando os dois lados de uma vez (não linha a linha).
  await expect(page.getByRole("button", { name: "Copiar série anterior" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Copiar série anterior" }))
    .toHaveText("Copiar anterior");
  await expect(page.locator(".copy-previous svg")).toHaveCount(1);
  await page.getByLabel("Repetições da série 1").fill("10");
  await page.getByLabel("Carga da série 1").fill("20");
  await page.getByLabel("Repetições da outro lado da série 1").fill("10");
  await page.getByLabel("Carga da outro lado da série 1").fill("20");
  await page.getByRole("button", { name: "Copiar série anterior" }).click();
  await expect(page.getByLabel("Repetições da série 2")).toHaveValue("10");
  await expect(page.getByLabel("Carga da série 2")).toHaveValue("20");
  await expect(page.getByLabel("Repetições da outro lado da série 2")).toHaveValue("10");
  await expect(page.getByLabel("Carga da outro lado da série 2")).toHaveValue("20");
  // Ajusta a segunda série e salva: ordem gravada intercalada.
  await page.getByLabel("Repetições da série 2").fill("9");
  await page.getByLabel("Repetições da outro lado da série 2").fill("8");
  await page.getByRole("button", { name: "Salvar Supino Reto" }).click();
  const saved = tables.execution_records[tables.execution_records.length - 1] as {
    sets: { kind: string; reps: number }[];
  };
  expect(saved.sets.map((x) => x.kind)).toEqual(
    ["normal", "other_side", "normal", "other_side"]);
  expect(saved.sets.map((x) => x.reps)).toEqual([10, 10, 9, 8]);
  // Copiar série anterior alinhado à esquerda com o campo de reps.
  const copyBox = await page.getByRole("button", { name: "Copiar série anterior" }).boundingBox();
  const repsBox = await page.getByLabel("Repetições da série 2").boundingBox();
  expect(Math.abs(copyBox!.x - repsBox!.x)).toBeLessThanOrEqual(2);
  // Série extra herda as quedas prescritas (drop da última série vale
  // nela e no outro lado dela), com ⚠️ no rótulo.
  await page.getByRole("button", { name: "+ Extra" }).click();
  await expect(page.getByLabel("Repetições da queda 1 da extra")).toBeVisible();
  await expect(page.getByLabel("Repetições da queda 1 da outro lado da série 3")).toBeVisible();
  const extraLabels = await page.locator(".set-block .set-label").allTextContents();
  expect(extraLabels.map((t) => t.trim().replace(/\s+/g, " "))).toContain("Extra ⚠️");
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Salvar alterações?" })
    .getByRole("button", { name: "Fechar sem salvar" }).click();

  // Escada da Tensão Progressiva: degraus prescritos montados, marca
  // até onde foi, parcial do próximo e total calculado; + Degrau
  // passa do prescrito.
  await page.locator(".exercise-card", { hasText: "Rosca Direta" }).locator(".item-name").first().click();
  await expect(page.getByRole("dialog", { name: /Registrar Rosca Direta/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Degrau 4 da série 1" })).toBeVisible();
  await page.getByRole("button", { name: "Degrau 3 da série 1" }).click();
  await page.getByLabel("Reps parciais do próximo degrau da série 1").fill("2");
  await expect(page.getByText(/Escada até o degrau 3 de 4 prescritos · parcial 2 · total 8 reps/)).toBeVisible();
  await page.getByLabel("Carga da série 1").fill("20");
  // Série extra herda a escada: degraus montados nela também.
  await page.getByRole("button", { name: "+ Extra" }).click();
  await expect(page.getByRole("button", { name: "Degrau 4 da extra" })).toBeVisible();
  await page.getByRole("button", { name: "Remover extra" }).click();
  await page.getByRole("button", { name: "Salvar Rosca Direta" }).click();
  const ladderSaved = tables.execution_records[tables.execution_records.length - 1] as {
    status: string; sets: { reps: number; ladder?: { step: number; partial: number } }[];
  };
  expect(ladderSaved.sets[0].reps).toBe(8);
  expect(ladderSaved.sets[0].ladder).toEqual({ step: 3, partial: 2 });
  // Salvar concluindo e fechar pergunta o esforço; Pular segue.
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();

  // Cluster: etiqueta com a parte fixa uma vez só no topo do
  // registro (e uma no card atrás), junto do ⚠️; embaixo de cada
  // série/lado só a leitura curta, sem repetir a frase inteira.
  await page.locator(".exercise-card", { hasText: "Supino Cluster" }).locator(".item-name").first().click();
  await expect(page.getByRole("dialog").getByText(/blocos de 3 reps · 10s entre blocos/)).toHaveCount(1);
  await page.getByLabel("Repetições da série 1").fill("10");
  await page.getByLabel("Repetições da outro lado da série 1").fill("10");
  await expect(page.locator(".cluster-reading")).toHaveCount(2);
  await expect(page.locator(".cluster-reading").first()).toHaveText("= 3 blocos de 3 + 1");
  await expect(page.locator(".cluster-reading").nth(1)).toHaveText("= 3 blocos de 3 + 1");
  await expect(page.getByText(/Cluster: blocos/)).toHaveCount(0);
  await expect(page.getByText(/10 reps =/)).toHaveCount(0);
  await expect(page.getByRole("dialog").getByText(/blocos de 3 reps · 10s entre blocos/)).toHaveCount(1);
  await page.getByLabel("Repetições da série 2").fill("15");
  await expect(page.locator(".cluster-reading")).toHaveCount(3);
  await expect(page.locator(".cluster-reading").nth(2)).toHaveText("= 5 blocos de 3");
  // Série extra herda o Cluster: ⚠️ no rótulo e leitura curta nela
  // e no outro lado dela.
  await page.getByRole("button", { name: "+ Extra" }).click();
  await page.getByLabel("Repetições da extra").fill("10");
  await page.getByLabel("Repetições da outro lado da série 3").fill("12");
  await expect(page.locator(".cluster-reading")).toHaveCount(5);
  await expect(page.locator(".cluster-reading").nth(3)).toHaveText("= 3 blocos de 3 + 1");
  await expect(page.locator(".cluster-reading").nth(4)).toHaveText("= 4 blocos de 3");
  const clusterLabels = await page.locator(".set-block .set-label").allTextContents();
  expect(clusterLabels.map((t) => t.trim().replace(/\s+/g, " "))).toContain("Extra ⚠️");
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Salvar alterações?" })
    .getByRole("button", { name: "Fechar sem salvar" }).click();

  // Contração de Pico + No-Stop: outro lado aparece sempre, mesmo
  // sem ser exercício unilateral e sem ligar na configuração.
  await page.locator(".exercise-card", { hasText: "Tríceps Testa" }).locator(".item-name").first().click();
  await expect(page.getByLabel("Repetições da outro lado da série 1")).toBeVisible();
  await expect(page.getByLabel("Repetições da outro lado da série 2")).toBeVisible();
  await page.getByRole("button", { name: "Fechar", exact: true }).click();

  // Trocar de planilha é em Planilhas: iniciar outra com execução
  // ativa abre o modal de pausar a atual; cancelar não pausa nada.
  await page.locator(".area-nav").getByRole("button", { name: "Planilhas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Minhas planilhas" })).toBeVisible();
  const firstCard = page.locator("li.card", { hasText: "Planilha Teste" });
  await firstCard.getByRole("button", { name: "Iniciar", exact: true }).click();
  await expect(page.getByRole("dialog", { name: /Pausar a planilha atual/ })).toBeVisible();
  await expect(page.getByText(/Só uma planilha fica em uso por vez/)).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.locator(".area-nav").getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByText(/Planilha em uso/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /Outra Planilha · Semana/ })).toBeVisible();
  // Recarregar com execução ativa abre direto no Treino do dia.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Treino", exact: true })).toBeVisible();
  await expect(page.getByText(/Planilha em uso/)).toBeVisible();
});
