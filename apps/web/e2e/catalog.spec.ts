import { expect, test } from "@playwright/test";

// Catálogo com Supabase mockado: o login real com Google não é
// automatizável, então a sessão e as respostas REST são simuladas.
test("catálogo busca, filtra e abre detalhe com vídeo", async ({ page }) => {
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

  const exercises = [
    {
      id: 1, name: "Tríceps Testa", muscle_group: "Tríceps", subgroup: null,
      modality: "musculação", video_url: "https://www.youtube.com/watch?v=apmprS8H1MY",
      video_status: "ok", video_note: null, archived: false,
    },
    {
      id: 2, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
      modality: "musculação", video_url: null, video_status: "missing",
      video_note: null, archived: false,
    },
  ];
  const techniques = [
    {
      id: 1, name: "Drop-Set", kind: "estrutura", description: "Reduza a carga e continue.",
      params: { drops: 1, pauseSec: 0 },
      video_url: "https://www.youtube.com/watch?v=apmprS8H1MY", video_status: "review",
      video_note: "conferir execução", archived: false,
    },
    {
      id: 2, name: "Cluster", kind: "estrutura", description: "Blocos curtos com pausas breves.",
      params: { blockReps: 3, blockRestSec: 10 }, video_url: null, video_status: "ok",
      video_note: null, archived: false,
    },
    {
      id: 3, name: "Tensão Progressiva", kind: "execucao", description: null,
      params: { recordType: "ladder", ladderStepSec: 1 }, video_url: null,
      video_status: "missing", video_note: null, archived: false,
    },
  ];
  let savedDescription: Record<string, unknown> | null = null;

  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }),
  );
  await page.route("**/rest/v1/exercises*", (route) => route.fulfill({ json: exercises }));
  await page.route("**/rest/v1/techniques*", (route) => {
    if (route.request().method() === "PATCH") {
      savedDescription = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: techniques });
  });
  await page.route("**/rest/v1/exercise_aliases*", (route) =>
    route.fulfill({ json: [{ exercise_id: 1, alias: "Testa com Barra W" }] }),
  );
  await page.route("**/rest/v1/technique_aliases*", (route) => route.fulfill({ json: [] }));

  for (const table of ["plans", "plan_weeks", "plan_days", "plan_items", "plan_item_techniques", "plan_day_own_items"]) {
    await page.route(`**/rest/v1/${table}*`, (route) => route.fulfill({ json: [] }));
  }
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) => route.fulfill({ body: "0", contentType: "application/json" }));

  page.on("response", (r) => { if (r.url().includes("/rest/")) console.log("RESP", r.status(), r.url()); });
  await page.goto("/");
  await page.locator(".area-nav").getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByText("Tríceps Testa")).toBeVisible();
  await expect(page.getByText("sem vídeo")).toBeVisible();

  await page.getByLabel("Buscar no catálogo").fill("barra w");
  await expect(page.getByText("Tríceps Testa")).toBeVisible();
  await expect(page.getByText("Rosca Direta")).toHaveCount(0);
  await page.getByLabel("Buscar no catálogo").fill("");

  await page.getByLabel("Grupo muscular").selectOption("Bíceps");
  await expect(page.getByText("Rosca Direta")).toBeVisible();
  await expect(page.getByText("Tríceps Testa")).toHaveCount(0);
  await page.getByLabel("Grupo muscular").selectOption("");

  await page.getByText("Tríceps Testa").click();
  const frame = page.locator("iframe");
  await expect(frame).toHaveAttribute("src", "https://www.youtube.com/embed/apmprS8H1MY");
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();

  await page.getByRole("tab", { name: /Técnicas/ }).click();
  await expect(page.getByText("Drop-Set")).toBeVisible();
  await expect(page.getByText("revisar vídeo")).toBeVisible();

  // Editar a descrição de uma técnica que já tem descrição.
  await page.getByText("Drop-Set").click();
  await expect(page.getByText("Reduza a carga e continue.")).toBeVisible();
  await page.getByRole("button", { name: "Editar descrição" }).click();
  await expect(page.getByLabel("Descrição da técnica")).toHaveValue("Reduza a carga e continue.");
  await page.getByLabel("Descrição da técnica").fill("Reduza a carga e continue até falhar de novo.");
  await page.getByRole("button", { name: "Salvar descrição" }).click();
  await expect(page.getByText("Descrição salva.")).toBeVisible();
  await expect(page.locator("p", { hasText: "Reduza a carga e continue até falhar de novo." })).toBeVisible();
  expect(savedDescription?.description).toBe("Reduza a carga e continue até falhar de novo.");
  expect(savedDescription?.updated_at).toBeTruthy();
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();

  // Parâmetros do cluster aparecem no detalhe.
  await page.getByText("Cluster").click();
  await expect(page.getByText(/blocos de 3 reps · descanso de 10s entre blocos/)).toBeVisible();
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();

  // Técnica sem descrição: aviso, registro em escada e adicionar descrição.
  await page.getByText("Tensão Progressiva").click();
  await expect(page.getByText(/ainda não tem descrição/)).toBeVisible();
  await expect(page.getByText(/registro em escada \(1s por degrau\)/)).toBeVisible();
  await page.getByRole("button", { name: "Adicionar descrição" }).click();
  await expect(page.getByLabel("Descrição da técnica")).toHaveValue("");
  await page.getByLabel("Descrição da técnica")
    .fill("Escada: 1 rep com 1s de pico, 2 reps com 2s, 3 com 3s…");
  await page.getByRole("button", { name: "Salvar descrição" }).click();
  await expect(page.getByText("Descrição salva.")).toBeVisible();
  await expect(page.locator("p", { hasText: "Escada: 1 rep com 1s de pico, 2 reps com 2s, 3 com 3s…" })).toBeVisible();
  await expect(page.getByText(/ainda não tem descrição/)).toHaveCount(0);
  expect(savedDescription?.description).toBe("Escada: 1 rep com 1s de pico, 2 reps com 2s, 3 com 3s…");
});
