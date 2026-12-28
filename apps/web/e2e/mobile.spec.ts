import { expect, test, type Page } from "@playwright/test";

// Responsividade no celular: nenhuma tela pode estourar a largura da
// viewport nem gerar rolagem horizontal (regressão reportada no montador).
test.use({ viewport: { width: 390, height: 844 } });

async function expectNoHorizontalOverflow(page: Page, screen: string) {
  const offenders = await page.evaluate(() => {
    const limit = window.innerWidth + 1;
    const bad: string[] = [];
    if (document.documentElement.scrollWidth > limit) {
      bad.push(`documento: scrollWidth ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    }
    document.querySelectorAll<HTMLElement>("body *").forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && (rect.right > limit || rect.left < -1)) {
        bad.push(
          `${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? "").trim().slice(0, 40)}" ` +
            `left=${Math.round(rect.left)} right=${Math.round(rect.right)} viewport=${window.innerWidth}`,
        );
      }
    });
    return bad.slice(0, 10);
  });
  expect(offenders, `overflow horizontal em ${screen}`).toEqual([]);
}

test("celular: login sem rolagem horizontal", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "login");
});

test("celular: planilhas, montador, edição de item e catálogo sem overflow", async ({ page }) => {
  const email = "um.email.bem.comprido.para.testar@example.com";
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

  const planName = "Planilha de Hipertrofia com Nome Bem Comprido Para Testar";
  await page.route("**/rest/v1/invites*", (route) => route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) => route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/plans*", (route) =>
    route.fulfill({ json: [{ id: "plan-1", name: planName, readonly: false, draft: true, availability: "available" }] }));
  await page.route("**/rest/v1/plan_weeks*", (route) =>
    route.fulfill({ json: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }] }));
  await page.route("**/rest/v1/plan_days*", (route) =>
    route.fulfill({ json: [
      { id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Bíceps, peito, ombro e abdômen", position: 0 },
    ] }));
  await page.route("**/rest/v1/plan_items*", (route) =>
    route.fulfill({ json: [
      { id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
        display_name: "Rosca Direta com Barra W e Pegada Bem Aberta", position: 0, sets: 3,
        reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "banco inclinado 45 graus",
        note: "observação comprida do exercício prescrito", group_key: null, group_kind: null, group_rest_sec: null },
    ] }));
  await page.route("**/rest/v1/plan_item_techniques*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/plan_day_own_items*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/exercises*", (route) =>
    route.fulfill({ json: [
      { id: 1, name: "Rosca Direta com Barra W e Pegada Bem Aberta", muscle_group: "Bíceps", subgroup: null,
        modality: "musculação", video_url: "https://www.youtube.com/watch?v=apmprS8H1MY",
        video_status: "ok", video_note: null, archived: false },
      { id: 2, name: "Tríceps Testa Unilateral na Polia Alta com Corda", muscle_group: "Tríceps", subgroup: null,
        modality: "musculação", video_url: null, video_status: "missing",
        video_note: "sem vídeo confiável encontrado", archived: false },
    ] }));
  await page.route("**/rest/v1/techniques*", (route) =>
    route.fulfill({ json: [
      { id: 1, name: "10 Normais + 10 Curtas", kind: "estrutura", description: "Descrição da técnica.",
        video_url: null, video_status: "missing", video_note: null, params: { drops: 1, pauseSec: 0 } },
      { id: 2, name: "Contração de Pico", kind: "execucao", description: "Segurar 3 segundos no pico.",
        video_url: null, video_status: "missing", video_note: null, params: {} },
    ] }));
  await page.route("**/rest/v1/exercise_aliases*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/technique_aliases*", (route) => route.fulfill({ json: [] }));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Planilhas" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "lista de planilhas");

  // Sem menu hambúrguer: "Perfil" na barra inferior abre como
  // tela própria, sem relógio por cima e com Sair acessível. Sem
  // foto/nome da conta Google na sessão, ícone e nome BulkLab
  // ficam como reserva, sem ícone duplicado à direita (28/12/2026).
  await expect(page.getByRole("button", { name: "Abrir menu" })).toHaveCount(0);
  await expect(page.locator(".timer")).toBeHidden();
  await page.locator(".area-nav").getByRole("button", { name: "Perfil" }).click();
  await expect(page.getByRole("heading", { name: "Perfil", exact: true })).toBeVisible();
  await expect(page.locator(".account-screen")).toContainText(email);
  await expect(page.locator(".profile-avatar")).toHaveCount(0);
  await expect(page.locator(".account-title")).toHaveText("BulkLab");
  await expect(page.locator(".account-head img")).toHaveCount(1);
  await expect(page.locator(".timer")).toBeHidden();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  await expect(page.locator(".theme-toggle")).toBeVisible();
  // Barra inferior sempre visível no celular, com as áreas e Perfil.
  await expect(page.locator(".area-nav")).toBeVisible();
  await expect(page.locator(".area-nav").getByRole("button", { name: "Treino", exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page, "perfil");
  await page.locator(".area-nav").getByRole("button", { name: "Planilhas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Planilhas" })).toBeVisible();

  await page.getByRole("button", { name: "+ Nova planilha" }).click();
  await expect(page.getByLabel("Nome da planilha")).toBeVisible();
  await expectNoHorizontalOverflow(page, "formulário do montador");

  await page.getByText(planName, { exact: true }).click();
  await expect(page.getByText(/1\. Rosca Direta com Barra W/)).toBeVisible();
  await expectNoHorizontalOverflow(page, "detalhe da planilha");

  await page.getByRole("button", { name: /Ações de Rosca Direta/ }).click();
  await expectNoHorizontalOverflow(page, "menu de contexto do exercício");
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await expect(page.getByLabel("Séries")).toBeVisible();
  await expect(page.getByLabel("Repetições")).toBeVisible();
  await expect(page.getByLabel("Descanso mín. (s)")).toBeVisible();
  await expect(page.getByLabel("Descanso máx. (s)")).toBeVisible();
  await expectNoHorizontalOverflow(page, "edição de exercício do montador");

  await page.getByRole("button", { name: /^Técnicas/ }).click();
  await page.getByRole("button", { name: "10 Normais + 10 Curtas" }).click();
  await expect(page.getByLabel("Escopo de 10 Normais + 10 Curtas")).toBeVisible();
  await expectNoHorizontalOverflow(page, "edição de técnica do item");

  await page.locator(".area-nav").getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(page.getByText(/Tríceps Testa Unilateral/)).toBeVisible();
  await expectNoHorizontalOverflow(page, "lista do catálogo");

  await page.getByText(/Tríceps Testa Unilateral/).click();
  await expect(page.getByText(/Ainda sem vídeo confiável/)).toBeVisible();
  await expectNoHorizontalOverflow(page, "detalhe do catálogo");
});

test("celular: registro com queda compacto, sem overflow, e PWA instalável", async ({ page }) => {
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
    plans: [{ id: "plan-1", name: "Planilha Teste", readonly: true, draft: false, availability: "available" }],
    plan_weeks: [{ id: "week-1", plan_id: "plan-1", week_number: 1 }],
    plan_days: [{ id: "day-1", plan_id: "plan-1", week_id: "week-1", day_key: "seg", focus: "Tríceps, costas, deltoide posterior e lombar", position: 0 }],
    plan_items: [{
      id: "item-1", plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
      display_name: "Tríceps Pulley com Corda c/ Mãos Juntas", position: 0, sets: 3,
      reps_label: "8-12", rest_min: 60, rest_max: 90, variation: "", note: "",
      group_key: null, group_kind: null, group_rest_sec: null,
    },
    ...[2, 3].map((n) => ({
      id: `item-${n}`, plan_id: "plan-1", day_id: "day-1", exercise_id: 1,
      display_name: n === 2 ? "Tríceps Testa" : "Flexão de Braços Fechada",
      position: n - 1, sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90,
      variation: "", note: "", group_key: "grupo-1", group_kind: "bi-set", group_rest_sec: 90,
    }))],
    plan_item_techniques: [{
      id: "pt-1", plan_id: "plan-1", item_id: "item-1", technique_id: 1,
      scope: "exercise", set_index: null, params: { drops: 1, pauseSec: 0 }, position: 0,
    }],
    plan_day_own_items: [],
    exercises: [{
      id: 1, name: "Tríceps Pulley com Corda", muscle_group: "Tríceps", modality: "musculação",
      video_url: null, video_status: "missing",
    }],
    techniques: [{
      id: 1, name: "Drop-Set", kind: "estrutura", description: "Queda sem pausa.",
      params: { drops: 1, pauseSec: 0 }, video_url: null,
    }],
    exercise_aliases: [],
    executions: [], execution_days: [], execution_records: [], execution_own_items: [],
  };
  await page.route("**/rest/v1/*", (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop() ?? "";
    const rows = tables[table];
    if (!rows) return route.fulfill({ json: [] });
    if (route.request().method() === "GET") return route.fulfill({ json: rows });
    const body = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
    for (const row of Array.isArray(body) ? body : [body]) {
      const index = rows.findIndex((r) => r.id === row.id);
      if (index >= 0) rows[index] = { ...rows[index], ...row };
      else rows.push(row);
    }
    return route.fulfill({ status: 201, json: body });
  });
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));

  await page.goto("/");
  await page.locator(".area-nav").getByRole("button", { name: "Treino", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar execução" }).click();
  // Cards separados; bi-set junto no mesmo card agrupado.
  await expect(page.locator(".exercise-card")).toHaveCount(2);
  // Título do dia e nome do exercício longos quebram só o texto:
  // ⋯ e setinha ficam fixos no lado direito, na altura do título.
  const fixedMenus = await page.evaluate(() => {
    const dayTitle = document.querySelector<HTMLElement>(".day-title")!.getBoundingClientRect();
    const dayMenu = document.querySelector<HTMLElement>(
      '[aria-label="Ações do dia"]')!.getBoundingClientRect();
    const name = document.querySelector<HTMLElement>(
      ".exercise-card .item-name")!.getBoundingClientRect();
    const actions = document.querySelector<HTMLElement>(
      ".exercise-card .item-actions")!.getBoundingClientRect();
    return {
      dayMenuRight: dayMenu.right > 390 - 40,
      dayMenuAtTop: dayMenu.top < dayTitle.bottom,
      actionsRight: actions.right > 390 - 60,
      actionsAtTop: actions.top < name.bottom,
    };
  });
  expect(fixedMenus).toEqual({
    dayMenuRight: true, dayMenuAtTop: true, actionsRight: true, actionsAtTop: true,
  });
  const grouped = page.locator(".exercise-card.grouped-card");
  await expect(grouped).toContainText("Bi-set");
  await expect(grouped).toContainText("Tríceps Testa");
  await expect(grouped).toContainText("Flexão de Braços Fechada");
  const cardGap = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>(".exercise-card")];
    return cards[1].getBoundingClientRect().top - cards[0].getBoundingClientRect().bottom;
  });
  expect(cardGap).toBeGreaterThanOrEqual(10);

  // Fora da tela do exercício o relógio some: na lista do dia só a
  // barra inferior fica na base, sem cobrir o último card.
  await expect(page.locator(".timer")).toBeHidden();
  const navBox = await page.locator(".area-nav").boundingBox();
  expect(Math.abs(navBox!.y + navBox!.height - 844)).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);
  await expect(page.locator(".timer")).toBeHidden();
  const lastCardBottom = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>(".exercise-card")];
    return cards[cards.length - 1].getBoundingClientRect().bottom;
  });
  expect(lastCardBottom).toBeLessThanOrEqual(navBox!.y + 1);
  await page.evaluate(() => window.scrollTo(0, 0));

  // Tocar no card abre o registro em modal; sem ícone grande de lápis.
  await expect(page.locator(".register-button")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(200);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.locator(".exercise-card").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("Repetições da queda 1 da série 1")).toBeVisible();
  // Com a folha aberta, a barra inferior some e o relógio de
  // descanso aparece fixo na base, visível acima do modal, com o
  // tempo da planilha (60–90s nasce no maior) já selecionado.
  await expect(page.locator(".area-nav")).toBeHidden();
  const modalTimer = await page.locator(".timer").boundingBox();
  expect(Math.abs(modalTimer!.y + modalTimer!.height - 844)).toBeLessThanOrEqual(1);
  await expect(page.getByRole("timer")).toHaveText("01:30");
  await expect(page.locator(".timer").getByRole("button", { name: "90s", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Campos compactos: altura de input normal, nunca quadradão.
  const heights = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".set-input")].map(
      (el) => el.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  expect(Math.max(...heights)).toBeLessThanOrEqual(56);

  // Série e queda numa linha só: reps e carga lado a lado, alinhados.
  const alignment = await page.evaluate(() => {
    const reps = document.querySelector<HTMLElement>(
      '[aria-label="Repetições da queda 1 da série 1"]')!.getBoundingClientRect();
    const load = document.querySelector<HTMLElement>(
      '[aria-label="Carga da queda 1 da série 1"]')!.getBoundingClientRect();
    const setReps = document.querySelector<HTMLElement>(
      '[aria-label="Repetições da série 1"]')!.getBoundingClientRect();
    return { sameRow: Math.abs(reps.top - load.top) < 2, aligned: Math.abs(reps.left - setReps.left) < 2 };
  });
  expect(alignment).toEqual({ sameRow: true, aligned: true });
  await expectNoHorizontalOverflow(page, "registro com queda aberta");
  // Fechar o modal volta exatamente para o mesmo lugar da lista.
  await page.getByRole("button", { name: "Fechar registro" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".timer")).toBeHidden();
  await page.waitForTimeout(200);
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(2);

  // PWA: manifest válido, ícones respondendo e service worker registrado.
  const pwa = await page.evaluate(async () => {
    const manifest = await (await fetch("/manifest.webmanifest")).json();
    const iconsOk = await Promise.all(
      manifest.icons.map(async (icon: { src: string }) => (await fetch(icon.src)).ok));
    const registration = await navigator.serviceWorker.ready;
    return {
      name: manifest.name, display: manifest.display, startUrl: manifest.start_url,
      scope: manifest.scope, iconsOk, swActive: Boolean(registration.active),
    };
  });
  expect(pwa.name).toBe("BulkLab");
  expect(pwa.display).toBe("standalone");
  expect(pwa.startUrl).toBe("/");
  expect(pwa.scope).toBe("/");
  expect(pwa.iconsOk.every(Boolean)).toBe(true);
  expect(pwa.swActive).toBe(true);
});
