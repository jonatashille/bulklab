import { expect, test } from "@playwright/test";

// Modelos pessoal x global (29/12/2026) com Supabase mockado: global
// de outra pessoa aparece assinado e clona, pessoal de outra pessoa
// não aparece, dono publica/alterna/edita sem afetar clone e cria
// modelo do zero. A trava de verdade é a RLS da migração.
test("modelos: global assinado, publicar, alternar, editar e criar", async ({ page }) => {
  const email = "teste@example.com";
  const me = "00000000-0000-0000-0000-000000000001";
  const friend = "00000000-0000-0000-0000-000000000002";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: me, email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );

  type Row = Record<string, unknown>;
  const plans: Row[] = [
    { id: "own-1", owner_id: me, name: "Minha Base", readonly: false,
      draft: false, availability: "available", kind: "own",
      visibility: "personal", author_name: "Eu Teste",
      archived_at: null, deleted_at: null, record_display: {} },
    { id: "my-model", owner_id: me, name: "Meu Modelo", readonly: false,
      draft: false, availability: "available", kind: "model",
      visibility: "personal", author_name: "Eu Teste",
      archived_at: null, deleted_at: null, record_display: {} },
    { id: "friend-global", owner_id: friend, name: "Modelo do Amigo",
      readonly: false, draft: false, availability: "available",
      kind: "model", visibility: "global", author_name: "Amigo Teste",
      archived_at: null, deleted_at: null, record_display: {} },
    // Pessoal de outra pessoa: a RLS nem devolve; se devolvesse, a
    // tela também esconde.
    { id: "friend-personal", owner_id: friend, name: "Segredo do Amigo",
      readonly: false, draft: false, availability: "available",
      kind: "model", visibility: "personal", author_name: "Amigo Teste",
      archived_at: null, deleted_at: null, record_display: {} },
  ];
  const weeks: Row[] = plans.map((p) => ({
    id: `week-${p.id}`, plan_id: p.id, week_number: 1,
  }));
  const days: Row[] = plans.map((p) => ({
    id: `day-${p.id}`, plan_id: p.id, week_id: `week-${p.id}`,
    day_key: "seg", focus: "Peito", position: 0,
  }));
  const items: Row[] = plans.map((p) => ({
    id: `item-${p.id}`, plan_id: p.id, day_id: `day-${p.id}`,
    exercise_id: 1, display_name: "Supino Reto", position: 0, sets: 3,
    reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "",
    note: "", group_key: null, group_kind: null, group_rest_sec: null,
    record_display: {},
  }));
  let created: Row | null = null;
  let published: Row | null = null;
  const visibilityCalls: Row[] = [];

  const addStructure = (planId: string) => {
    weeks.push({ id: `week-${planId}`, plan_id: planId, week_number: 1 });
    days.push({ id: `day-${planId}`, plan_id: planId,
      week_id: `week-${planId}`, day_key: "seg", focus: "Peito", position: 0 });
    items.push({ id: `item-${planId}`, plan_id: planId,
      day_id: `day-${planId}`, exercise_id: 1,
      display_name: "Supino Reto", position: 0, sets: 3,
      reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "",
      note: "", group_key: null, group_kind: null, group_rest_sec: null,
      record_display: {} });
  };

  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/clone_plan", (route) => {
    const body = route.request().postDataJSON() as Row;
    plans.push({ id: "clone-1", owner_id: me, name: body.p_name,
      readonly: false, draft: true, availability: "available",
      kind: "own", visibility: "personal", author_name: "Eu Teste",
      archived_at: null, deleted_at: null, record_display: {} });
    addStructure("clone-1");
    return route.fulfill({ json: "clone-1" });
  });
  await page.route("**/rest/v1/rpc/publish_plan_as_model", (route) => {
    published = route.request().postDataJSON() as Row;
    plans.push({ id: "published-1", owner_id: me, name: published.p_name,
      readonly: false, draft: false, availability: "available",
      kind: "model",
      visibility: published.p_global ? "global" : "personal",
      author_name: "Eu Teste", archived_at: null, deleted_at: null,
      record_display: {} });
    addStructure("published-1");
    return route.fulfill({ json: "published-1" });
  });
  await page.route("**/rest/v1/rpc/set_model_visibility", (route) => {
    const body = route.request().postDataJSON() as Row;
    visibilityCalls.push(body);
    const target = plans.find((p) => p.id === body.p_plan_id);
    if (target) target.visibility = body.p_global ? "global" : "personal";
    return route.fulfill({ json: body.p_plan_id });
  });
  await page.route("**/rest/v1/executions*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/execution_days*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/execution_records*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/plans*", (route) => {
    const method = route.request().method();
    if (method === "POST") {
      created = route.request().postDataJSON() as Row;
      plans.push({ id: "created-1", readonly: false, draft: false,
        availability: "available", author_name: "Eu Teste",
        archived_at: null, deleted_at: null, record_display: {},
        ...created });
      return route.fulfill({ json: { id: "created-1" } });
    }
    if (method === "PATCH") return route.fulfill({ json: [] });
    return route.fulfill({ json: plans });
  });
  await page.route("**/rest/v1/plan_weeks*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ json: { id: "week-created" } })
      : route.fulfill({ json: weeks }));
  await page.route("**/rest/v1/plan_days*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ json: { id: "day-created" } })
      : route.fulfill({ json: days }));
  await page.route("**/rest/v1/plan_items*", (route) => {
    if (route.request().method() === "PATCH") {
      const patch = route.request().postDataJSON() as Row;
      const url = new URL(route.request().url());
      const id = (url.searchParams.get("id") ?? "").replace("eq.", "");
      const target = items.find((i) => i.id === id);
      if (target) Object.assign(target, patch);
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: items });
  });
  await page.route("**/rest/v1/plan_item_techniques*", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ json: [] })
      : route.fulfill({ json: [] }));
  await page.route("**/rest/v1/plan_day_own_items*", (route) =>
    route.fulfill({ json: [] }));
  await page.route("**/rest/v1/exercises*", (route) =>
    route.fulfill({ json: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral",
        subgroup: null, modality: "musculação", video_url: null,
        video_status: "ok", video_note: null, archived: false },
    ] }));
  await page.route("**/rest/v1/techniques*", (route) =>
    route.fulfill({ json: [] }));
  await page.route("**/rest/v1/exercise_aliases*", (route) =>
    route.fulfill({ json: [] }));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Meus modelos" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Modelos globais" })).toBeVisible();
  await expect(page.getByText("Modelo do Amigo", { exact: true })).toBeVisible();
  await expect(page.getByText("por Amigo Teste")).toBeVisible();
  await expect(page.getByText(/modelo pessoal/)).toBeVisible();
  await expect(page.getByText("Segredo do Amigo")).toHaveCount(0);

  // Global de outra pessoa: vê e clona, sem editar nem alternar.
  await page.getByText("Modelo do Amigo", { exact: true }).click();
  await expect(page.getByText(/Modelo de outra pessoa/)).toBeVisible();
  await expect(page.getByRole("switch", { name: "Modelo global" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ações de Supino Reto" }))
    .toHaveCount(0);
  await page.getByRole("button", { name: "Criar minha planilha" }).first().click();
  await expect(page.getByLabel("Nome da planilha"))
    .toHaveValue("Modelo do Amigo (minha)");
  await page.getByRole("button", { name: "Criar planilha" }).click();
  await expect(page.getByText("Sua planilha foi criada a partir do modelo."))
    .toBeVisible();

  // Publicar a própria como modelo global, sem registros.
  await page.getByRole("button", { name: "← Planilhas" }).click();
  await page.getByText("Minha Base", { exact: true }).click();
  await page.getByRole("button", { name: "Ações da planilha", exact: true }).click();
  await page.getByRole("menuitem", { name: "Publicar como modelo" }).click();
  await expect(page.getByRole("dialog", { name: "Publicar como modelo" }))
    .toBeVisible();
  await expect(page.getByLabel("Nome da planilha"))
    .toHaveValue("Minha Base (modelo)");
  await page.getByRole("switch", { name: "Modelo global" }).click();
  await page.getByRole("button", { name: "Publicar modelo" }).click();
  await expect(page.getByText(/Modelo publicado como global/)).toBeVisible();
  expect(published).toEqual({
    p_plan_id: "own-1", p_name: "Minha Base (modelo)", p_global: true,
  });
  await expect(page.getByRole("switch", { name: "Modelo global" }).first())
    .toBeChecked();

  // Desligar o global: some para os outros, clone não é tocado.
  await page.getByRole("switch", { name: "Modelo global" }).first().click();
  await expect(page.getByText(/Modelo global desligado/)).toBeVisible();
  expect(visibilityCalls.at(-1)).toEqual({
    p_plan_id: "published-1", p_global: false,
  });

  // Dono edita o próprio modelo; a cópia clonada continua como estava.
  await page.getByRole("button", { name: "← Planilhas" }).click();
  await page.getByText("Meu Modelo", { exact: true }).click();
  await page.getByRole("button", { name: "Ações de Supino Reto" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await page.getByLabel("Séries").fill("5");
  await page.getByRole("button", { name: "Salvar exercício" }).click();
  await expect(page.getByText("Exercício salvo.")).toBeVisible();
  expect(items.find((i) => i.id === "item-my-model")?.sets).toBe(5);
  expect(items.find((i) => i.id === "item-clone-1")?.sets).toBe(3);

  // Criar modelo do zero, já global.
  await page.getByRole("button", { name: "← Planilhas" }).click();
  await page.getByRole("button", { name: "+ Nova planilha ou modelo" }).click();
  await page.getByRole("button", { name: "Modelo", exact: true }).click();
  await page.getByLabel("Nome do modelo").fill("Modelo Novo");
  await page.getByRole("switch", { name: "Modelo global" }).click();
  await page.getByRole("button", { name: "Criar modelo" }).click();
  await expect(page.getByText(/Modelo global criado/)).toBeVisible();
  expect(created?.kind).toBe("model");
  expect(created?.visibility).toBe("global");
});
