import { expect, test } from "@playwright/test";

// Vídeos de três fontes (29/12/2026): catálogo troca de fonte,
// treino abre modal só com 2+ fontes, fonte única toca direto,
// edição barra link trocado e apagar a fonte marcada tira a tag.
// O botão Vídeo aparece também dentro da folha de registro pelo
// padrão (planilha sem configuração salva), e assistir não perde
// o que já foi digitado.
test.use({ viewport: { width: 390, height: 844 } });

test("vídeos YouTube, TikTok e Instagram no catálogo e no treino", async ({ page }) => {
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

  const ytShorts = "https://www.youtube.com/shorts/apmprS8H1MY";
  const tt = "https://www.tiktok.com/@treino/video/6718335390845095173";
  const ig = "https://www.instagram.com/reel/Cabc123_-XY/";
  const sourceColumns = (
    youtube: [string | null, string], tiktok: [string | null, string],
    instagram: [string | null, string],
  ) => ({
    video_url: youtube[0], video_status: youtube[1], video_note: null,
    youtube_video_url: youtube[0], youtube_video_status: youtube[1],
    youtube_video_note: youtube[1] === "review" ? "conferir execução" : null,
    tiktok_video_url: tiktok[0], tiktok_video_status: tiktok[1],
    tiktok_video_note: null,
    instagram_video_url: instagram[0], instagram_video_status: instagram[1],
    instagram_video_note: null,
  });

  const tables: Record<string, Record<string, unknown>[]> = {
    plans: [
      { id: "plan-1", name: "Planilha Vídeos", readonly: false, draft: false,
        availability: "available",
        record_display: null,
        kind: "own", archived_at: null },
    ],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg",
        focus: "Peito", position: 0 },
    ],
    plan_items: [
      { id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
        display_name: "Supino Reto", position: 0, sets: 2, reps_label: "8-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
      { id: "item-2", plan_id: "plan-1", day_id: "day-1", exercise_id: 2,
        display_name: "Rosca Direta", position: 1, sets: 2, reps_label: "10-12",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null, record_display: null },
    ],
    plan_item_techniques: [
      { id: "pt-1", plan_id: "plan-1", item_id: "item-1", technique_id: 1,
        scope: "exercise", set_index: null, params: {}, position: 0 },
    ],
    plan_day_own_items: [],
    exercises: [
      { id: 1, name: "Supino Reto", muscle_group: "Peitoral", subgroup: null,
        modality: "musculação", archived: false,
        ...sourceColumns([ytShorts, "review"], [tt, "ok"], [ig, "ok"]) },
      { id: 2, name: "Rosca Direta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", archived: false,
        ...sourceColumns([null, "missing"], [tt, "ok"], [null, "missing"]) },
      { id: 3, name: "Tríceps Testa", muscle_group: "Tríceps", subgroup: null,
        modality: "musculação", archived: false,
        ...sourceColumns(
          ["https://www.youtube.com/watch?v=apmprS8H1MY", "review"],
          [null, "missing"], [null, "missing"]) },
    ],
    techniques: [
      { id: 1, name: "Drop-Set", kind: "estrutura",
        description: "Reduza a carga e continue.", params: {}, archived: false,
        ...sourceColumns([null, "missing"], [null, "missing"], [ig, "ok"]) },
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
  };
  let savedExercise: Record<string, unknown> | null = null;

  await page.route("**/rest/v1/**", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    if (table === "invites") {
      return route.fulfill({ json: { email, status: "approved" } });
    }
    if (table === "import_seed_plans") {
      return route.fulfill({ body: "0", contentType: "application/json" });
    }
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ json: rows });
    if (method === "PATCH") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const id = Number(url.searchParams.get("id")?.replace("eq.", ""));
      const row = rows.find((r) => r.id === id);
      if (row) Object.assign(row, body);
      if (table === "exercises") savedExercise = body;
      return route.fulfill({ json: [] });
    }
    const body = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
    for (const row of Array.isArray(body) ? body : [body]) {
      const index = rows.findIndex((r) => r.id === row.id);
      if (index >= 0) rows[index] = { ...rows[index], ...row };
      else rows.push(row);
    }
    return route.fulfill({ status: 201, json: body });
  });
  // Players oficiais mockados: o teste confere o endereço do iframe,
  // não o conteúdo de terceiros.
  for (const host of ["www.youtube.com", "www.tiktok.com", "www.instagram.com"]) {
    await page.route(`https://${host}/**`, (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>player</p>" }));
  }

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Treino", exact: true })).toBeVisible();

  // Card com 3 fontes: modal "Assistir onde?" e player vertical.
  await page.getByRole("button", { name: "Vídeo de Supino Reto" }).click();
  const choice = page.getByRole("dialog", { name: /Assistir onde/ });
  await expect(choice).toBeVisible();
  await expect(choice.getByRole("button", { name: /YouTube/ })).toBeVisible();
  await expect(choice.getByRole("button", { name: /Instagram/ })).toBeVisible();
  await choice.getByRole("button", { name: /TikTok/ }).click();
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    "https://www.tiktok.com/player/v1/6718335390845095173?autoplay=0&description=1&music_info=1",
  );
  await expect(page.locator(".video.vertical")).toBeVisible();
  await page.getByRole("button", { name: "Fechar vídeo de Supino Reto" }).click();

  // Fonte única toca direto, sem modal.
  await page.getByRole("button", { name: "Vídeo de Rosca Direta" }).click();
  await expect(page.getByRole("dialog", { name: /Assistir onde/ })).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveAttribute(
    "src", /tiktok\.com\/player\/v1\/6718335390845095173/);
  await page.getByRole("button", { name: "Fechar vídeo de Rosca Direta" }).click();

  // Folha de registro (sem configuração salva na planilha): botão
  // Vídeo dentro pelo padrão — exercício com modal, técnica fonte
  // única direto — sem perder o que já foi digitado.
  await page.locator(".exercise-card .item-name").first().click();
  const sheet = page.getByRole("dialog", { name: /Registrar Supino Reto/ });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Repetições da série 1").fill("10");
  await sheet.getByRole("button", { name: "Vídeo de Drop-Set" }).click();
  await expect(sheet.locator("iframe")).toHaveAttribute(
    "src", "https://www.instagram.com/reel/Cabc123_-XY/embed/");
  await sheet.getByRole("button", { name: "Fechar vídeo de Drop-Set" }).click();
  await sheet.getByRole("button", { name: "Vídeo de Supino Reto" }).click();
  await page.getByRole("dialog", { name: /Assistir onde/ })
    .getByRole("button", { name: /YouTube/ }).click();
  // Shorts toca vertical também na folha.
  await expect(sheet.locator(".video.vertical iframe")).toHaveAttribute(
    "src", "https://www.youtube.com/embed/apmprS8H1MY");
  await sheet.getByRole("button", { name: "Fechar vídeo de Supino Reto" }).click();
  // Voltar do vídeo mantém a folha aberta e o digitado no lugar.
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel("Repetições da série 1")).toHaveValue("10");
  await page.getByRole("button", { name: "Fechar registro" }).click();
  // Fechar com dado não salvo pergunta; descarta para seguir o teste.
  await page.getByRole("button", { name: "Fechar sem salvar" }).click();

  // Fonte única dentro da folha toca direto, sem modal.
  await page.locator(".exercise-card .item-name").nth(1).click();
  const roscaSheet = page.getByRole("dialog", { name: /Registrar Rosca Direta/ });
  await expect(roscaSheet).toBeVisible();
  await roscaSheet.getByRole("button", { name: "Vídeo de Rosca Direta" }).click();
  await expect(page.getByRole("dialog", { name: /Assistir onde/ })).toHaveCount(0);
  await expect(roscaSheet.locator("iframe")).toHaveAttribute(
    "src", /tiktok\.com\/player\/v1\/6718335390845095173/);
  await page.getByRole("button", { name: "Fechar registro" }).click();

  // Catálogo: fonte conferida resolve o status mesmo com outra em
  // revisão; trocar de fonte troca o player.
  await page.locator(".area-nav").getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(page.getByText("Supino Reto")).toBeVisible();
  await expect(page.getByText("revisar vídeo")).toHaveCount(1); // só o Tríceps
  await page.getByText("Supino Reto").click();
  await expect(page.locator(".video.vertical iframe")).toHaveAttribute(
    "src", "https://www.youtube.com/embed/apmprS8H1MY");
  await expect(page.getByText(/Vídeo do YouTube marcado para revisar/)).toBeVisible();
  await page.getByRole("tab", { name: /TikTok/ }).click();
  await expect(page.locator("iframe")).toHaveAttribute(
    "src", /tiktok\.com\/player\/v1\/6718335390845095173/);
  await page.getByRole("tab", { name: /Instagram/ }).click();
  await expect(page.locator("iframe")).toHaveAttribute(
    "src", "https://www.instagram.com/reel/Cabc123_-XY/embed/");
  await expect(page.getByRole("link", { name: /Abrir no Instagram/ })).toBeVisible();
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();

  // Edição: link trocado é barrado; apagar a fonte marcada e pôr um
  // TikTok tira a tag e resolve o status.
  await page.getByText("Tríceps Testa").click();
  await expect(page.locator(".video.horizontal iframe")).toHaveAttribute(
    "src", "https://www.youtube.com/embed/apmprS8H1MY");
  await page.getByRole("button", { name: "Editar vídeos" }).click();
  await page.getByLabel("URL do vídeo no YouTube").fill(tt);
  await page.getByRole("button", { name: "Salvar vídeos" }).click();
  await expect(page.getByText(/Esse link é do TikTok, não do YouTube/)).toBeVisible();
  await page.getByLabel("URL do vídeo no YouTube").fill("");
  await page.getByLabel("URL do vídeo no TikTok").fill(tt);
  await page.getByRole("button", { name: "Salvar vídeos" }).click();
  await expect(page.getByText("Vídeos salvos.")).toBeVisible();
  expect(savedExercise?.youtube_video_url).toBeNull();
  expect(savedExercise?.youtube_video_status).toBe("missing");
  expect(savedExercise?.tiktok_video_url).toBe(tt);
  expect(savedExercise?.tiktok_video_status).toBe("ok");
  await expect(page.getByText(/marcado para revisar/)).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveAttribute(
    "src", /tiktok\.com\/player\/v1\/6718335390845095173/);
  await page.getByRole("button", { name: "← Voltar ao catálogo" }).click();
  await expect(page.getByText("revisar vídeo")).toHaveCount(0);
  await expect(page.getByText("sem vídeo")).toHaveCount(0);
});
