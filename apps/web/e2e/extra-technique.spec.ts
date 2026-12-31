import { expect, test } from "@playwright/test";

// Técnica do exercício extra ao fim do dia (29/12/2026): só o extra
// escolhe técnica na folha — até 3, 1 estrutural — e a estrutura
// monta na hora (quedas, escada) preservando o digitado ao trocar.
// O campo nasce recolhido (só a selecionada, ou nenhuma); a setinha
// abre busca e tags, e recolhe de volta sem poluir a folha.
test.use({ viewport: { width: 390, height: 844 } });

test("extra com técnica: escolher, estruturar, trocar e concluir", async ({ page }) => {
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
      { id: 3, name: "Tríceps Pulley", muscle_group: "Tríceps", subgroup: null,
        modality: "musculação", archived: false, video_url: null, video_status: "missing" },
    ],
    techniques: [
      { id: 4, name: "Drop-Set", kind: "estrutura", description: "Reduza a carga e continue.",
        params: { drops: 1, pauseSec: 0 }, video_url: null, video_status: "missing" },
      { id: 2, name: "Cluster", kind: "estrutura", description: "Blocos curtos.",
        params: { blockReps: 3, blockRestSec: 10 }, video_url: null, video_status: "missing" },
      { id: 1, name: "Contração de Pico", kind: "execucao", description: "Segure 3s no pico.",
        params: { holdSec: 3 }, video_url: null, video_status: "missing" },
      { id: 9, name: "Tensão Progressiva", kind: "execucao", description: "Escada de reps.",
        params: { ladderStepSec: 1 }, video_url: null, video_status: "missing" },
    ],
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

  // Prescrito não ganha campo de técnica: segue a planilha.
  await page.locator(".exercise-card", { hasText: "Supino Reto" }).locator(".item-name").first().click();
  await expect(page.getByLabel("Buscar técnica")).toHaveCount(0);
  await page.getByRole("button", { name: "Fechar registro" }).click();

  // Adiciona o extra: a folha abre com o campo Técnica.
  await page.getByRole("button", { name: "+ Adicionar exercício" }).click();
  await page.getByLabel("Buscar exercício extra").fill("rosca");
  await page.getByRole("button", { name: /Rosca Direta/ }).click();
  const sheet = page.getByRole("dialog", { name: /Registrar Rosca Direta/ });
  await expect(sheet).toBeVisible();
  // Nasce recolhido: "Técnica nenhuma", sem busca nem grade de tags.
  const techToggle = sheet.getByRole("button", { name: /Técnica: nenhuma/ });
  await expect(techToggle).toBeVisible();
  await expect(techToggle).toHaveAttribute("aria-expanded", "false");
  await expect(sheet.getByLabel("Buscar técnica")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Drop-Set", exact: true }))
    .toHaveCount(0);
  await techToggle.click();
  await expect(sheet.getByRole("button", { name: "Recolher técnicas" }))
    .toHaveAttribute("aria-expanded", "true");
  await sheet.getByLabel("Buscar técnica").fill("drop");
  await sheet.getByRole("button", { name: "Drop-Set", exact: true }).click();

  // Quedas montadas na hora, ⚠️ e etiqueta da técnica.
  await expect(sheet.getByLabel("Repetições da queda 1 da série 1")).toBeVisible();
  await expect(sheet).toContainText("Drop-Set · 1 queda · sem pausa");
  await sheet.getByLabel("Repetições da série 1").fill("12");
  await sheet.getByLabel("Carga da série 1").fill("20");
  await sheet.getByLabel("Repetições da queda 1 da série 1").fill("8");
  await sheet.getByLabel("Carga da queda 1 da série 1").fill("14");

  // Recolher mostra só a selecionada; reabrir volta a lista.
  await sheet.getByRole("button", { name: "Recolher técnicas" }).click();
  await expect(sheet.getByLabel("Buscar técnica")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Remover técnica Drop-Set" }))
    .toBeVisible();
  await expect(sheet.getByRole("button", { name: "Cluster", exact: true }))
    .toHaveCount(0);
  const reopenToggle = sheet.getByRole("button", { name: /Técnica: Drop-Set/ });
  await expect(reopenToggle).toHaveAttribute("aria-expanded", "false");
  await reopenToggle.click();
  await expect(sheet.getByLabel("Buscar técnica")).toBeVisible();

  // Segunda estrutural não entra e avisa.
  await sheet.getByLabel("Buscar técnica").fill("cluster");
  await sheet.getByRole("button", { name: "Cluster", exact: true }).click();
  await expect(sheet).toContainText("Só uma técnica estrutural por vez.");
  await expect(sheet.getByRole("button", { name: "Remover técnica Cluster" }))
    .toHaveCount(0);

  // Combinar com execução pode; tirar o Drop-Set mantém a queda feita.
  await sheet.getByLabel("Buscar técnica").fill("pico");
  await sheet.getByRole("button", { name: "Contração de Pico", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Remover técnica Contração de Pico" }))
    .toBeVisible();
  await sheet.getByRole("button", { name: "Remover técnica Drop-Set" }).click();
  await expect(sheet).toContainText("Estrutura ajustada: saiu quedas em branco");
  await expect(sheet.getByLabel("Repetições da queda 1 da série 1")).toHaveValue("8");
  await expect(sheet.getByLabel("Repetições da série 1")).toHaveValue("12");

  // Volta o Drop-Set e conclui: registro e extra guardam a combinação.
  await sheet.getByLabel("Buscar técnica").fill("drop");
  await sheet.getByRole("button", { name: "Drop-Set", exact: true }).click();
  await sheet.getByRole("button", { name: "Concluir registro" }).click();
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();
  const extraCard = page.locator(".exercise-card", { hasText: "Rosca Direta" });
  await expect(extraCard).toContainText("extra");
  await expect(extraCard).toContainText("⚠️");
  await expect(extraCard).toContainText("Drop-Set");
  await expect.poll(() => {
    const record = tables.execution_records.find((r) => r.extra_exercise_id);
    return (record?.techniques as { name: string }[] | undefined)
      ?.map((t) => t.name).sort();
  }).toEqual(["Contração de Pico", "Drop-Set"]);
  await expect.poll(() => {
    const extra = tables.execution_extra_exercises[0];
    return (extra?.techniques as { name: string }[] | undefined)
      ?.map((t) => t.name).sort();
  }).toEqual(["Contração de Pico", "Drop-Set"]);

  // Reabrir o extra já com técnica: nasce recolhido, só a seleção.
  // (clique no título: o centro do card é a descrição da técnica)
  await extraCard.click({ position: { x: 24, y: 16 } });
  const reopened = page.getByRole("dialog", { name: /Registrar Rosca Direta/ });
  await expect(reopened).toBeVisible();
  await expect(reopened.getByRole("button", { name: /Técnica:.*Drop-Set/ }))
    .toHaveAttribute("aria-expanded", "false");
  await expect(reopened.getByLabel("Buscar técnica")).toHaveCount(0);
  await expect(reopened.getByRole("button", { name: "Cluster", exact: true }))
    .toHaveCount(0);
  await page.getByRole("button", { name: "Fechar registro" }).click();

  // Outro extra com escada da Tensão Progressiva.
  await page.getByRole("button", { name: "+ Adicionar exercício" }).click();
  await page.getByLabel("Buscar exercício extra").fill("triceps");
  await page.getByRole("button", { name: /Tríceps Pulley/ }).click();
  const ladderSheet = page.getByRole("dialog", { name: /Registrar Tríceps Pulley/ });
  await expect(ladderSheet).toBeVisible();
  await ladderSheet.getByRole("button", { name: /Técnica: nenhuma/ }).click();
  await ladderSheet.getByLabel("Buscar técnica").fill("tensao");
  await ladderSheet.getByRole("button", { name: "Tensão Progressiva", exact: true }).click();
  await ladderSheet.getByLabel("Degrau 1 da série 1").click();
  await ladderSheet.getByRole("button", { name: /Adicionar degrau na série 1/ }).click();
  await ladderSheet.getByLabel("Carga da série 1").fill("30");
  await expect(ladderSheet).toContainText("total 3 reps");
  await ladderSheet.getByRole("button", { name: "Concluir registro" }).click();
  await page.getByRole("dialog", { name: "Esforço percebido" })
    .getByRole("button", { name: "Pular" }).click();
  await expect.poll(() => {
    const record = tables.execution_records
      .find((r) => (r.techniques as { name: string }[])
        ?.some((t) => t.name === "Tensão Progressiva"));
    const sets = record?.sets as { reps: number; ladder?: { step: number } }[];
    return sets?.[0];
  }).toMatchObject({ reps: 3, ladder: { step: 2 } });
});
