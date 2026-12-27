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
      { id: "plan-1", name: "Planilha Teste", readonly: true, draft: false, availability: "available", record_display: {} },
      // Outra planilha com comentário e série extra ligados na planilha.
      { id: "plan-2", name: "Outra Planilha", readonly: false, draft: false, availability: "available",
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
    })),
    plan_item_techniques: [1, 2, 3].map((n) => ({
      id: `pt-${n}`, plan_id: "plan-1", item_id: `item-${n}`, technique_id: 1,
      scope: "last_set", set_index: null, params: {}, position: 0,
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
      params: {}, video_url: null,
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

  // Mock de Web Audio/vibração para conferir o padrão de apitos agendado.
  await page.addInitScript(() => {
    const w = window as unknown as { __beeps: unknown[]; __vibrations: unknown[] };
    w.__beeps = []; w.__vibrations = [];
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
        setValueAtTime() { /* mock */ },
        exponentialRampToValueAtTime() { /* mock */ },
      };
      connect() { /* mock */ }
    }
    class MockAudioContext {
      currentTime = 100;
      destination = {};
      createOscillator() { return new MockOscillator(); }
      createGain() { return new MockGain(); }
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
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Treino" })).toBeVisible();
  await page.getByRole("button", { name: "Iniciar", exact: true }).first().click();
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByText(/Execução ativa/)).toBeVisible();
  // Grade de semanas: resumo, todas visíveis com estado por cor e legenda.
  await expect(page.getByText(/Você está na Semana 1 de 2 · faltam 1 semana · termina na semana de \d{2}\/\d{2} a \d{2}\/\d{2}\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Semana 1, atual" })).toHaveClass(/week-current/);
  await expect(page.getByRole("button", { name: "Semana 2, futura planejada" })).toHaveClass(/week-future/);
  await expect(page.locator(".week-legend")).toContainText("concluída");
  await expect(page.locator(".week-legend")).toContainText("futura sem planilha");
  await expect(page.getByText("1. Supino Reto")).toBeVisible();
  // Exercício atual: card destacado com halter, sem o texto "atual".
  await expect(page.locator(".exercise-card.current-card")).toHaveCount(1);
  await expect(page.getByLabel("Exercício atual")).toBeVisible();
  await expect(page.getByText(/· atual/)).toHaveCount(0);
  await expect(page.getByText(/⚠️ Drop-Set/)).toBeVisible();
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
  await page.locator(".exercise-card").click();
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
  await expect(page.getByLabel("Comentário")).toHaveCount(0);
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
  await expect(page.getByText(/Técnicas feitas/)).toHaveCount(0);
  // Descanso desligado na configuração: divisor entre as séries é só
  // a linha, sem texto e sem "descanso sugerido".
  await expect(page.getByRole("dialog").locator(".set-divider")).toHaveCount(1);
  await expect(page.getByRole("dialog").getByText(/descanso/)).toHaveCount(0);
  // Cronômetro continua visível com o modal aberto, sem os textos
  // "Descanso"/"início manual" e com o relógio centralizado e maior.
  await expect(page.locator(".timer")).toBeVisible();
  await expect(page.locator(".timer").getByText("Descanso", { exact: true })).toHaveCount(0);
  await expect(page.locator(".timer").getByText("início manual")).toHaveCount(0);
  const clock = page.getByRole("timer");
  const clockBox = await clock.boundingBox();
  const timerBox2 = await page.locator(".timer").boundingBox();
  expect(Math.abs((clockBox!.x + clockBox!.width / 2)
    - (timerBox2!.x + timerBox2!.width / 2))).toBeLessThanOrEqual(2);
  expect(parseFloat(await clock.evaluate((el) => getComputedStyle(el).fontSize)))
    .toBeGreaterThanOrEqual(32);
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

  // Cronômetro preso na base da viewport, sem conteúdo vazando por baixo.
  const timerBox = await page.locator(".timer").boundingBox();
  const viewport = page.viewportSize()!;
  expect(timerBox).not.toBeNull();
  expect(Math.abs(timerBox!.y + timerBox!.height - viewport.height)).toBeLessThanOrEqual(1);
  expect(await page.locator(".timer").evaluate((el) => getComputedStyle(el).position)).toBe("fixed");

  // Aeróbico prescrito e cronômetro.
  await page.getByRole("button", { name: "Marcar feito" }).click();
  await expect(page.getByText(/Bike.*feito/)).toBeVisible();
  await page.getByRole("button", { name: "60s", exact: true }).click();
  await expect(page.getByRole("timer")).toHaveText(/1:00|0:59/);
  // Play, pausa e stop juntos na parte de baixo do cronômetro.
  const playBox = await page.getByRole("button", { name: "Iniciar tempo" }).boundingBox();
  const pauseBox = await page.getByRole("button", { name: "Pausar tempo" }).boundingBox();
  const stopBox = await page.getByRole("button", { name: "Parar" }).boundingBox();
  expect(Math.abs(playBox!.y - pauseBox!.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(pauseBox!.y - stopBox!.y)).toBeLessThanOrEqual(2);
  expect(stopBox!.x).toBeGreaterThan(pauseBox!.x);
  // Pausa ⏸ congela a contagem; pausado, o ícone continua pause
  // (dois risquinhos, destacado), sem virar um segundo play.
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

  // Padrão de apitos: 1 faltando 5s; ao zerar, 2 curtos + 1 longo.
  await page.evaluate(() => {
    (window as unknown as { __beeps: unknown[] }).__beeps = [];
  });
  await page.getByLabel("Tempo ajustável em segundos").fill("6");
  // Play ▶ em ícone, sem o texto "Iniciar tempo" na tela.
  await expect(page.getByText("Iniciar tempo", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Iniciar tempo" }).click();
  const beeps = (await page.evaluate(() =>
    (window as unknown as { __beeps: { start: number; stop: number; frequency: number }[] }).__beeps))
    .filter((b) => b.frequency >= 600); // fora o keep-alive silencioso
  expect(beeps.map((b) => b.frequency)).toEqual([660, 880, 880, 880]);
  expect(beeps.map((b) => Math.round((b.start - 100) * 100) / 100)).toEqual([1, 6, 6.25, 6.5]);
  const durations = beeps.map((b) => Math.round((b.stop - b.start) * 100) / 100);
  expect(durations[0]).toBeCloseTo(0.25, 1); // aviso dos 5s
  expect(durations[1]).toBeCloseTo(0.2, 1); // curto
  expect(durations[2]).toBeCloseTo(0.2, 1); // curto
  expect(durations[3]).toBeGreaterThan(0.6); // longo
  await page.getByRole("button", { name: "Parar" }).click();

  // Fechar o dia libera a semana 2.
  await page.getByRole("button", { name: "Ações do dia" }).click();
  await page.getByRole("menuitem", { name: "Encerrar concluído" }).click();
  await page.getByRole("button", { name: "Encerrar concluído" }).click();
  // Semana 1 concluída na grade (✓) e clique na 2 abre a semana.
  await expect(page.getByRole("button", { name: "Semana 1, concluída" })).toHaveText("1✓");
  await page.getByRole("button", { name: "Semana 2, atual" }).click();
  await expect(page.getByText(/semana aberta: 2/)).toBeVisible();

  // Offline: registra na semana 2 sem rede e sincroniza ao voltar.
  await context.setOffline(true);
  await page.locator(".exercise-card").click();
  await expect(page.getByRole("dialog", { name: /Registrar Supino Reto/ })).toBeVisible();
  await page.getByLabel("Repetições da série 1").fill("9");
  await page.getByLabel("Carga da série 1").fill("85");
  await page.getByRole("button", { name: "Salvar Supino Reto" }).click();
  await page.getByRole("button", { name: "Concluir registro" }).click();
  await expect(page.getByText(/aguardando sincronização/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/aguardando sincronização/)).toBeHidden({ timeout: 15_000 });
  expect(tables.execution_records.length).toBe(2);

  // Recarregar com execução ativa abre direto no Treino do dia,
  // sem passar pelas Planilhas nem pelo menu.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Treino" })).toBeVisible();
  await expect(page.getByText(/Execução ativa/)).toBeVisible();

  // Iniciar outra planilha com execução ativa: modal avisa que precisa
  // pausar a atual primeiro; cancelar não pausa nada.
  await page.getByRole("button", { name: "Ações da execução" }).click();
  await page.getByRole("menuitem", { name: "Iniciar outra planilha" }).click();
  await expect(page.getByRole("dialog", { name: /Pausar a planilha atual/ })).toBeVisible();
  await expect(page.getByText(/Só é possível iniciar outra planilha pausando a atual/)).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText(/Execução ativa/)).toBeVisible();
  // Confirmando, pausa a atual e abre a escolha da outra.
  await page.getByRole("button", { name: "Ações da execução" }).click();
  await page.getByRole("menuitem", { name: "Iniciar outra planilha" }).click();
  await page.getByRole("button", { name: "Pausar atual e escolher outra" }).click();
  await expect(page.getByRole("heading", { name: "Começar um treino" })).toBeVisible();
  await expect(page.getByText("Outra Planilha")).toBeVisible();
  // Inicia a outra: comentário e série extra ligados NA PLANILHA
  // aparecem no registro; "adicionar série" não existe mais.
  const otherCard = page.locator("li.card", { hasText: "Outra Planilha" });
  await otherCard.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  await expect(page.getByRole("heading", { name: "Outra Planilha" })).toBeVisible();
  await page.locator(".exercise-card").click();
  await expect(page.getByRole("dialog", { name: /Registrar Supino Reto/ })).toBeVisible();
  await expect(page.getByLabel("Comentário")).toBeVisible();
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
});
