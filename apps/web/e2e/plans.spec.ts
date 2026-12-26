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

  const plan = { id: "plan-1", name: "Minha Planilha", readonly: true, draft: false, availability: "available" };
  const clone = { id: "plan-2", name: "Minha Planilha (cópia)", readonly: false, draft: true, availability: "available" };
  let cloned = false;
  let created: Record<string, unknown> | null = null;

  await page.route("**/rest/v1/invites*", (route) => route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) => route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/clone_plan", (route) => { cloned = true; return route.fulfill({ json: "plan-2" }); });
  await page.route("**/rest/v1/plans*", (route) => {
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
  await page.route("**/rest/v1/plan_items*", (route) =>
    route.fulfill({ json: [
      { id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1, display_name: "Supino Reto",
        position: 0, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null },
      { id: "item-2", plan_id: "plan-2", day_id: "day-2", exercise_id: 1, display_name: "Supino Reto",
        position: 0, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null },
    ] }));
  await page.route("**/rest/v1/plan_item_techniques*", (route) =>
    route.fulfill({ json: [
      { id: "pt-1", plan_id: "plan-1", item_id: "item-1", technique_id: 1, scope: "last_set",
        set_index: null, params: { drops: 1, pauseSec: 0 }, position: 0 },
    ] }));
  await page.route("**/rest/v1/plan_day_own_items*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/exercises*", (route) =>
    route.fulfill({ json: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null, modality: "musculação",
        video_url: "https://www.youtube.com/watch?v=apmprS8H1MY", video_status: "ok", video_note: null, archived: false },
    ] }));
  await page.route("**/rest/v1/techniques*", (route) =>
    route.fulfill({ json: [{ id: 1, name: "Drop-Set", kind: "estrutura", params: { drops: 1, pauseSec: 0 } }] }));
  await page.route("**/rest/v1/exercise_aliases*", (route) => route.fulfill({ json: [] }));

  page.on("response", (r) => { if (r.url().includes("/rest/")) console.log("RESP", r.status(), r.url()); });
  page.on("console", (m) => console.log("CONSOLE", m.type(), m.text()));
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.goto("/");
  console.log("DIRECT", await page.evaluate(async () => {
    const r = await fetch("https://example.supabase.co/rest/v1/plans?select=*");
    return `${r.status} ${(await r.text()).slice(0, 120)}`;
  }));
  await expect(page.getByRole("heading", { name: "Planilhas" })).toBeVisible();
  await expect(page.getByText("somente leitura")).toBeVisible();

  await page.getByText("Minha Planilha", { exact: true }).click();
  await expect(page.getByText("1. Supino Reto")).toBeVisible();
  await expect(page.getByText(/⚠️ Drop-Set — só a última série/)).toBeVisible();
  await page.getByRole("button", { name: "Vídeo" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", "https://www.youtube.com/embed/apmprS8H1MY");

  await page.getByRole("button", { name: "Clonar" }).click();
  await expect(page.getByText("Clone editável criado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar" })).toBeVisible();

  await page.getByRole("button", { name: "← Voltar às planilhas" }).click();
  await page.getByRole("button", { name: "Montar planilha nova" }).click();
  await page.getByLabel("Nome da planilha").fill("Planilha do Montador");
  await page.getByRole("button", { name: "Criar rascunho" }).click();
  await expect(page.getByText("Rascunho criado. Ele salva a cada alteração.")).toBeVisible();
  expect(created?.name).toBe("Planilha do Montador");
});
