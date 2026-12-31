import { expect, test, type Page } from "@playwright/test";

// CRUD do catálogo (31/12/2026): criar exercício/técnica, global só
// do dono (admin), pessoal de outro usuário sem interruptor, e
// excluir/arquivar. Supabase mockado com estado, como catalog.spec.

const USER_ID = "00000000-0000-0000-0000-000000000001";

async function mockApp(page: Page, isAdmin: boolean) {
  const email = isAdmin ? "dono@example.com" : "amigo@example.com";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: USER_ID, email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );

  const state = {
    exercises: [
      {
        id: 1, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", description: null, owner_id: null,
        visibility: "global", video_url: null, video_status: "missing",
        video_note: null, archived: false,
      },
    ] as Record<string, unknown>[],
    techniques: [
      {
        id: 1, name: "Drop-Set", kind: "estrutura", description: "Reduza a carga.",
        params: { drops: 1, pauseSec: 0 }, owner_id: null, visibility: "global",
        video_url: null, video_status: "missing", video_note: null, archived: false,
      },
    ] as Record<string, unknown>[],
    nextId: 100,
    inserted: [] as Record<string, unknown>[],
    rpcCalls: [] as Record<string, unknown>[],
  };

  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/is_app_admin", (route) =>
    route.fulfill({ body: isAdmin ? "true" : "false", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/delete_or_archive_catalog_item", (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    state.rpcCalls.push(body);
    // Item de seed está "em uso" no mock: arquiva. Criado agora: exclui.
    const result = Number(body.p_id) < 100 ? "archived" : "deleted";
    return route.fulfill({ body: JSON.stringify(result), contentType: "application/json" });
  });

  const tableRoute = (rows: Record<string, unknown>[]) => (route: {
    request: () => { method: () => string; postDataJSON: () => unknown };
    fulfill: (options: { json: unknown }) => Promise<void>;
  }) => {
    const method = route.request().method();
    if (method === "POST") {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      const row = { ...payload, id: state.nextId++, archived: false };
      rows.push(row);
      state.inserted.push(payload);
      return route.fulfill({ json: row });
    }
    if (method === "PATCH") {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      for (const row of rows) Object.assign(row, payload);
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: rows });
  };
  await page.route("**/rest/v1/exercises*", tableRoute(state.exercises));
  await page.route("**/rest/v1/techniques*", tableRoute(state.techniques));
  await page.route("**/rest/v1/exercise_aliases*", (route) =>
    route.fulfill({ json: route.request().method() === "GET" ? [] : [] }));
  await page.route("**/rest/v1/technique_aliases*", (route) =>
    route.fulfill({ json: [] }));
  for (const table of [
    "plans", "plan_weeks", "plan_days", "plan_items",
    "plan_item_techniques", "plan_day_own_items",
  ]) {
    await page.route(`**/rest/v1/${table}*`, (route) => route.fulfill({ json: [] }));
  }
  return state;
}

async function openCatalog(page: Page) {
  await page.goto("/");
  await page.locator(".area-nav")
    .getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
}

test("dono cria exercício e técnica globais, edita e exclui", async ({ page }) => {
  const state = await mockApp(page, true);
  await openCatalog(page);

  // Criar exercício ligando o Global.
  await page.getByRole("button", { name: "+ Novo exercício" }).click();
  await page.getByLabel("Nome").fill("Elevação Lateral no Cabo");
  await page.getByLabel("Grupo muscular do exercício").selectOption("Ombro");
  await page.getByLabel("Global").check();
  await page.getByRole("button", { name: "Salvar exercício" }).click();
  await expect(page.getByRole("heading", { name: "Elevação Lateral no Cabo" }))
    .toBeVisible();
  await expect(page.getByText("global", { exact: true }).first()).toBeVisible();
  expect(state.inserted[0].visibility).toBe("global");
  expect(state.inserted[0].owner_id).toBe(USER_ID);

  // Nome duplicado de global é barrado com mensagem clara.
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();
  await page.getByRole("button", { name: "+ Novo exercício" }).click();
  await page.getByLabel("Nome").fill("rosca direta");
  await page.getByLabel("Grupo muscular do exercício").selectOption("Bíceps");
  await page.getByRole("button", { name: "Salvar exercício" }).click();
  await expect(page.getByText(/Já existe "Rosca Direta" como exercício global/))
    .toBeVisible();
  await page.getByRole("button", { name: "← Voltar" }).click();

  // Criar técnica global com parâmetros.
  await page.getByRole("tab", { name: /Técnicas/ }).click();
  await page.getByRole("button", { name: "+ Nova técnica" }).click();
  await page.getByLabel("Nome").fill("Pausa no Pico");
  await page.getByRole("button", { name: /Parâmetros padrão/ }).click();
  await page.getByLabel("Segurar no pico (s)").fill("2");
  await page.getByLabel("Global").check();
  await page.getByRole("button", { name: "Salvar técnica" }).click();
  await expect(page.getByRole("heading", { name: "Pausa no Pico" })).toBeVisible();
  await expect(page.getByText(/segurar 2s/)).toBeVisible();
  expect(state.inserted[1].visibility).toBe("global");
  expect(state.inserted[1].params).toEqual({ holdSec: 2 });

  // Excluir a técnica recém-criada (sem uso): some de verdade.
  await page.getByRole("button", { name: "Excluir técnica" }).click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page.getByText(/"Pausa no Pico" excluído do catálogo/)).toBeVisible();
  expect(state.rpcCalls).toContainEqual({ p_kind: "technique", p_id: 101 });
});

test("usuário comum cria só pessoal, sem interruptor global", async ({ page }) => {
  const state = await mockApp(page, false);
  await openCatalog(page);

  await page.getByRole("button", { name: "+ Novo exercício" }).click();
  await expect(page.getByLabel("Global")).toHaveCount(0);
  await expect(page.getByText(/Item pessoal/)).toBeVisible();
  await page.getByLabel("Nome").fill("Meu Exercício Secreto");
  await page.getByLabel("Grupo muscular do exercício").selectOption("Costas");
  await page.getByRole("button", { name: "Salvar exercício" }).click();
  await expect(page.getByRole("heading", { name: "Meu Exercício Secreto" }))
    .toBeVisible();
  await expect(page.getByText("pessoal", { exact: true }).first()).toBeVisible();
  expect(state.inserted[0].visibility).toBe("personal");

  // Item global de seed: sem editar completo nem excluir para ele.
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();
  await page.getByText("Rosca Direta").click();
  await expect(page.getByRole("button", { name: "Editar exercício" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Excluir exercício" })).toHaveCount(0);
  await expect(page.getByLabel("Global")).toHaveCount(0);
});

test("excluir item em uso arquiva e dá para restaurar", async ({ page }) => {
  await mockApp(page, true);
  await openCatalog(page);

  await page.getByText("Rosca Direta").click();
  await page.getByRole("button", { name: "Excluir exercício" }).click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page.getByText(/estava em uso e foi arquivado/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Rosca Direta/ })).toHaveCount(0);

  await page.getByRole("button", { name: /Arquivados \(1\)/ }).click();
  await expect(page.getByText("Rosca Direta", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restaurar" }).click();
  await expect(page.getByText(/voltou ao catálogo/)).toBeVisible();
});
