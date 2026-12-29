import { expect, test } from "@playwright/test";

// Planilhas com Supabase mockado (login Google real não é automatizável):
// listar, abrir prescrição, clonar e montar rascunho.
test("planilhas: lista, detalhe, clone e montador", async ({ page }) => {
  const email = "teste@example.com";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: "00000000-0000-0000-0000-000000000001", email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );

  const plan = { id: "plan-1", name: "Modelo Teste", readonly: true, draft: false, availability: "available", kind: "model", archived_at: null };
  const clone = { id: "plan-2", name: "Modelo Teste (minha)", readonly: false, draft: true, availability: "available", kind: "own", archived_at: null };
  let cloned = false;
  let cloneName: string | null = null;
  let created: Record<string, unknown> | null = null;
  let savedItem: Record<string, unknown> | null = null;
  let savedPlan: Record<string, unknown> | null = null;

  await page.route("**/rest/v1/invites*", (route) => route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) => route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/clone_plan", (route) => {
    cloned = true;
    cloneName = (route.request().postDataJSON() as { p_name: string }).p_name;
    return route.fulfill({ json: "plan-2" });
  });
  await page.route("**/rest/v1/executions*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/execution_days*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/execution_records*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/plans*", (route) => {
    if (route.request().method() === "PATCH") {
      savedPlan = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: [] });
    }
    if (route.request().method() === "POST") {
      created = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { id: "plan-3" } });
    }
    return route.fulfill({ json: cloned ? [plan, clone] : [plan] });
  });
  await page.route("**/rest/v1/plan_weeks*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ json: { id: "week-new" } })
      : route.fulfill({ json: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }, { id: "week-2", plan_id: "plan-2", week_number: 1 }] }));
  await page.route("**/rest/v1/plan_days*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ json: { id: "day-new" } })
      : route.fulfill({ json: [
          { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Peito", position: 0 },
          { id: "day-2", plan_id: "plan-2", week_id: "week-2", day_key: "seg", focus: "Peito", position: 0 },
        ] }));
  await page.route("**/rest/v1/plan_items*", (route) => {
    if (route.request().method() === "PATCH") {
      savedItem = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: [
      { id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1, display_name: "Supino Reto",
        position: 0, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null },
      { id: "item-2", plan_id: "plan-2", day_id: "day-2", exercise_id: 1, display_name: "Supino Reto",
        position: 0, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: {} },
    ] });
  });
  await page.route("**/rest/v1/plan_item_techniques*", (route) =>
    route.fulfill({ json: [
      { id: "pt-1", plan_id: "plan-1", item_id: "item-1", technique_id: 1, scope: "last_set",
        set_index: null, params: { drops: 1, pauseSec: 0 }, position: 0 },
      { id: "pt-2", plan_id: "plan-2", item_id: "item-2", technique_id: 1, scope: "last_set",
        set_index: null, params: {}, position: 0 },
    ] }));
  await page.route("**/rest/v1/plan_day_own_items*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/exercises*", (route) =>
    route.fulfill({ json: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null, modality: "musculação",
        video_url: "https://www.youtube.com/watch?v=apmprS8H1MY", video_status: "ok", video_note: null, archived: false },
    ] }));
  await page.route("**/rest/v1/techniques*", (route) =>
    route.fulfill({ json: [
      { id: 1, name: "Drop-Set", kind: "estrutura", params: {} },
      { id: 2, name: "Cluster", kind: "estrutura", params: { blockReps: 3, blockRestSec: 10 } },
      { id: 3, name: "Tensão Progressiva", kind: "execucao", params: { recordType: "ladder", ladderStepSec: 1 } },
    ] }));
  await page.route("**/rest/v1/exercise_aliases*", (route) => route.fulfill({ json: [] }));

  page.on("response", (r) => { if (r.url().includes("/rest/")) console.log("RESP", r.status(), r.url()); });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Minhas planilhas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meus modelos" })).toBeVisible();
  await expect(page.getByText(/modelo pessoal/)).toBeVisible();
  // Modelo não inicia direto: só criar a própria a partir dele.
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toHaveCount(0);

  await page.getByText("Modelo Teste", { exact: true }).click();
  await expect(page.getByText("1. Supino Reto")).toBeVisible();
  await expect(page.getByText(/⚠️ Drop-Set · 1 queda · sem pausa · só a última série/)).toBeVisible();
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await page.getByRole("menuitem", { name: "Vídeo" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", "https://www.youtube.com/embed/apmprS8H1MY");

  await page.getByRole("button", { name: "Criar minha planilha" }).first().click();
  await expect(page.getByRole("dialog", { name: "Criar minha planilha" })).toBeVisible();
  await expect(page.getByLabel("Nome da planilha")).toHaveValue("Modelo Teste (minha)");
  await page.getByRole("button", { name: "Criar planilha" }).click();
  await expect(page.getByText("Sua planilha foi criada a partir do modelo.")).toBeVisible();
  expect(cloneName).toBe("Modelo Teste (minha)");
  // Configuração por planilha: comentário liga nas configurações da
  // planilha e salva só o desvio do padrão.
  await page.getByRole("button", { name: "Configurações da planilha" }).click();
  await expect(page.getByRole("switch", { name: "Comentário (planilha)" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Descrição da técnica (planilha)" })).toBeChecked();
  await page.getByRole("switch", { name: "Comentário (planilha)" }).click();
  await expect(page.getByText("Tela do exercício salva.")).toBeVisible();
  expect(savedPlan?.record_display).toEqual({ comment: true });
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  // Drop-Set nasce com 1 queda e 0s de pausa, mesmo com a prescrição
  // migrada e o catálogo sem parâmetros salvos.
  await page.getByRole("button", { name: /Técnicas/ }).click();
  await expect(page.getByLabel("Quedas de Drop-Set")).toHaveValue("1");
  await expect(page.getByLabel("Pausa de Drop-Set")).toHaveValue("0");
  // Cluster: campos de bloco vindos do catálogo, sem quedas/pausa.
  await page.getByRole("button", { name: "Cluster", exact: true }).click();
  await expect(page.getByLabel("Reps por bloco de Cluster")).toHaveValue("3");
  await expect(page.getByLabel("Descanso entre blocos de Cluster")).toHaveValue("10");
  await expect(page.getByLabel("Quedas de Cluster")).toHaveCount(0);
  await expect(page.getByLabel("Pausa de Cluster")).toHaveCount(0);
  await page.getByLabel("Descanso entre blocos de Cluster").fill("15");
  await expect(page.getByLabel("Descanso entre blocos de Cluster")).toHaveValue("15");
  // Tensão Progressiva: escada com degraus opcionais (vazio = NO
  // REPS) e segundos por degrau do catálogo, sem quedas/pausa.
  await page.getByRole("button", { name: "Tensão Progressiva", exact: true }).click();
  await expect(page.getByLabel("Degraus prescritos de Tensão Progressiva")).toHaveValue("");
  await expect(page.getByLabel("Segundos por degrau de Tensão Progressiva")).toHaveValue("1");
  await expect(page.getByLabel("Quedas de Tensão Progressiva")).toHaveCount(0);
  await page.getByLabel("Degraus prescritos de Tensão Progressiva").fill("5");
  await expect(page.getByLabel("Degraus prescritos de Tensão Progressiva")).toHaveValue("5");
  // Desseleciona as duas para o restante do fluxo seguir como antes.
  await page.getByRole("button", { name: "Cluster", exact: true }).click();
  await page.getByRole("button", { name: "Tensão Progressiva", exact: true }).click();
  await expect(page.getByLabel("Reps por bloco de Cluster")).toHaveCount(0);
  await expect(page.getByLabel("Degraus prescritos de Tensão Progressiva")).toHaveCount(0);
  // Painel da tela clean por exercício: só editar técnicas, adicionar
  // queda, outro lado e aquecimento. Comentário é da planilha, não
  // aparece aqui. As quedas prescritas sempre aparecem no registro;
  // o interruptor de adicionar queda nasce desligado.
  await page.getByRole("button", { name: /Tela do exercício/ }).click();
  await expect(page.getByRole("switch", { name: "Adicionar queda no treino" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Comentário", exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Adicionar série/ })).toHaveCount(0);
  await page.getByRole("switch", { name: "Outro lado" }).click();
  await page.getByRole("button", { name: "Salvar exercício" }).click();
  await expect(page.getByText("Exercício salvo.")).toBeVisible();
  expect(savedItem?.record_display).toEqual({ otherSide: true });

  // Ícone de Planilhas de novo volta à lista, sem o detalhe aberto.
  await page.locator(".area-nav")
    .getByRole("button", { name: "Planilhas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Minhas planilhas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "← Planilhas" })).toHaveCount(0);
  await page.getByRole("button", { name: "+ Nova planilha ou modelo" }).click();
  await page.getByLabel("Nome da planilha").fill("modelo teste");
  await expect(page.getByText(/Já existe uma planilha sua com esse nome/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar rascunho" })).toBeDisabled();
  await page.getByLabel("Nome da planilha").fill("Planilha do Montador");
  await page.getByRole("button", { name: "Criar rascunho" }).click();
  await expect(page.getByText("Rascunho criado. Ele salva a cada alteração.")).toBeVisible();
  expect(created?.name).toBe("Planilha do Montador");
});
