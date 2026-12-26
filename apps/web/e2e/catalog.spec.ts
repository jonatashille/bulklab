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
      params: { drops: 1, pauseSec: 0 }, video_url: null, video_status: "review",
      video_note: "conferir execução", archived: false,
    },
  ];

  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }),
  );
  await page.route("**/rest/v1/exercises*", (route) => route.fulfill({ json: exercises }));
  await page.route("**/rest/v1/techniques*", (route) => route.fulfill({ json: techniques }));
  await page.route("**/rest/v1/exercise_aliases*", (route) =>
    route.fulfill({ json: [{ exercise_id: 1, alias: "Testa com Barra W" }] }),
  );
  await page.route("**/rest/v1/technique_aliases*", (route) => route.fulfill({ json: [] }));

  for (const table of ["plans", "plan_weeks", "plan_days", "plan_items", "plan_item_techniques", "plan_day_own_items"]) {
    await page.route(`**/rest/v1/${table}*`, (route) => route.fulfill({ json: [] }));
  }
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) => route.fulfill({ body: "0", contentType: "application/json" }));

  page.on("requestfailed", (r) => console.log("REQFAIL", r.url(), r.failure()?.errorText));
  page.on("response", (r) => { if (r.url().includes("/rest/")) console.log("RESP", r.status(), r.url()); });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Catálogo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  console.log("BODY", (await page.locator("body").innerText()).slice(0, 500));
  await expect(page.getByText("Tríceps Testa")).toBeVisible();
  await expect(page.getByText("sem vídeo")).toBeVisible();

  await page.getByLabel("Buscar no catálogo").fill("barra w");
  console.log("BODY", (await page.locator("body").innerText()).slice(0, 500));
  await expect(page.getByText("Tríceps Testa")).toBeVisible();
  await expect(page.getByText("Rosca Direta")).toHaveCount(0);
  await page.getByLabel("Buscar no catálogo").fill("");

  await page.getByRole("button", { name: "Bíceps", exact: true }).click();
  await expect(page.getByText("Rosca Direta")).toBeVisible();
  console.log("BODY", (await page.locator("body").innerText()).slice(0, 500));
  await expect(page.getByText("Tríceps Testa")).toHaveCount(0);
  await page.getByRole("button", { name: "Todos" }).click();

  await page.getByText("Tríceps Testa").click();
  const frame = page.locator("iframe");
  await expect(frame).toHaveAttribute("src", "https://www.youtube.com/embed/apmprS8H1MY");
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();

  await page.getByRole("tab", { name: /Técnicas/ }).click();
  await expect(page.getByText("Drop-Set")).toBeVisible();
  await expect(page.getByText("revisar vídeo")).toBeVisible();
});
