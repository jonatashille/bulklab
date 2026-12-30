import { expect, test, type Page } from "@playwright/test";

// Notificações (30/12/2026) com Supabase e Web Push simulados:
// Perfil -> Notificações, ativar pede permissão só ali, assina o
// aparelho, salva horário, envia teste e desativar cancela a
// assinatura deste aparelho. O envio de verdade é do Worker
// agendado (testado na API); aqui é a tela e o contrato dela.

interface FakeState {
  preference: {
    daily_training_enabled: boolean;
    daily_training_time: string;
    timezone: string;
  } | null;
  subscriptions: string[];
  deleted: string[];
  testCalls: number;
  testFailures: number;
  testFailureStatus?: number;
}

async function signIn(page: Page, state: FakeState) {
  const email = "dono@example.com";
  await page.addInitScript(
    ([key, session]) => {
      window.localStorage.setItem(key, session);
      // Web Push simulado: permissão concedida ao pedir, assinatura
      // fixa deste aparelho.
      let subscription: unknown = null;
      const makeSubscription = () => ({
        endpoint: "https://push.example.com/aparelho-1",
        toJSON: () => ({
          endpoint: "https://push.example.com/aparelho-1",
          keys: { p256dh: "chave-publica-do-aparelho", auth: "segredo-auth" },
        }),
        unsubscribe: async () => {
          subscription = null;
          return true;
        },
      });
      const registration = {
        pushManager: {
          getSubscription: async () => subscription,
          subscribe: async () => {
            subscription = makeSubscription();
            return subscription;
          },
        },
        update: async () => undefined,
      };
      Object.defineProperty(window, "Notification", {
        configurable: true,
        value: {
          permission: "default",
          requestPermission: async () => "granted",
        },
      });
      Object.defineProperty(window, "PushManager", {
        configurable: true, value: function PushManager() { /* mock */ },
      });
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          controller: null,
          ready: Promise.resolve(registration),
          register: async () => registration,
          addEventListener: () => undefined,
        },
      });
    },
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: {
          id: "00000000-0000-0000-0000-000000000001", email,
          aud: "authenticated", role: "authenticated",
          user_metadata: { full_name: "Dono Teste" },
        },
      }),
    ] as const,
  );
  await page.route("**/rest/v1/*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/is_app_admin", (route) =>
    route.fulfill({ json: true }));
  await page.route("**/rest/v1/rpc/register_first_access", (route) =>
    route.fulfill({ json: true }));
  await page.route("**/rest/v1/notification_preferences*", (route) =>
    route.fulfill({ json: state.preference }));
  await page.route(
    "**/rest/v1/rpc/save_notification_preferences",
    async (route) => {
      const body = route.request().postDataJSON() as {
        p_enabled: boolean; p_time: string; p_timezone: string;
      };
      state.preference = {
        daily_training_enabled: body.p_enabled,
        daily_training_time: `${body.p_time}:00`,
        timezone: body.p_timezone,
      };
      await route.fulfill({ json: state.preference });
    },
  );
  await page.route(
    "**/rest/v1/rpc/register_push_subscription",
    async (route) => {
      const body = route.request().postDataJSON() as { p_endpoint: string };
      if (!state.subscriptions.includes(body.p_endpoint)) {
        state.subscriptions.push(body.p_endpoint);
      }
      await route.fulfill({
        json: "00000000-0000-0000-0000-000000000002",
      });
    },
  );
  await page.route(
    "**/rest/v1/rpc/delete_push_subscription",
    async (route) => {
      const body = route.request().postDataJSON() as { p_endpoint: string };
      state.deleted.push(body.p_endpoint);
      state.subscriptions = state.subscriptions
        .filter((endpoint) => endpoint !== body.p_endpoint);
      await route.fulfill({ json: true });
    },
  );
  await page.route("**/push/public-key", (route) =>
    route.fulfill({ json: { publicKey: "chave-vapid-publica" } }));
  await page.route("**/push/test", (route) => {
    state.testCalls += 1;
    if (state.testFailures > 0) {
      state.testFailures -= 1;
      return route.fulfill({
        status: 502,
        json: {
          sent: 0, total: 1,
          statuses: [state.testFailureStatus ?? 410],
          error: "A assinatura deste aparelho expirou.",
        },
      });
    }
    return route.fulfill({ json: { sent: 1, total: 1, statuses: [201] } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".area-nav")
    .getByRole("button", { name: "Perfil" }).click();
}

test("ativar, horário, teste e desativar notificações", async ({ page }) => {
  const state: FakeState = {
    preference: null, subscriptions: [], deleted: [],
    testCalls: 0, testFailures: 0,
  };
  await signIn(page, state);

  await page.getByRole("button", { name: "Notificações" }).click();
  await expect(page.getByRole("heading", { name: "Notificações" }))
    .toBeVisible();
  const toggle = page.getByLabel(/Treino do dia/);
  await expect(toggle).not.toBeChecked();
  await expect(page.getByLabel("Horário do aviso")).toHaveValue("06:00");

  // Ativar: permissão, assinatura deste aparelho e preferência.
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByText("Ativado neste aparelho")).toBeVisible();
  expect(state.subscriptions)
    .toEqual(["https://push.example.com/aparelho-1"]);
  expect(state.preference?.daily_training_enabled).toBe(true);
  expect(state.preference?.daily_training_time).toBe("06:00:00");
  expect(state.preference?.timezone).toBeTruthy();

  // Horário novo salva na hora.
  await page.getByLabel("Horário do aviso").fill("05:30");
  await expect(page.getByText("Horário do aviso: 05:30.")).toBeVisible();
  expect(state.preference?.daily_training_time).toBe("05:30:00");

  // Botão de teste chama a API com o token do usuário.
  await page.getByRole("button", {
    name: "Enviar notificação de teste",
  }).click();
  await expect(page.getByText(/Teste enviado/)).toBeVisible();
  expect(state.testCalls).toBe(1);

  // Desativar desliga a conta e cancela a assinatura do aparelho.
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText(/desativadas/)).toBeVisible();
  expect(state.preference?.daily_training_enabled).toBe(false);
  expect(state.deleted).toEqual(["https://push.example.com/aparelho-1"]);
  expect(state.subscriptions).toEqual([]);
});

test("preferência já ativada abre ligada neste aparelho", async ({ page }) => {
  const state: FakeState = {
    preference: {
      daily_training_enabled: true,
      daily_training_time: "07:15:00",
      timezone: "America/Sao_Paulo",
    },
    subscriptions: [],
    deleted: [],
    testCalls: 0,
    testFailures: 0,
  };
  await signIn(page, state);
  await page.getByRole("button", { name: "Notificações" }).click();
  await expect(page.getByLabel(/Treino do dia/)).toBeChecked();
  await expect(page.getByLabel("Horário do aviso")).toHaveValue("07:15");
  // Conta ativada, aparelho ainda não: botão para ativar aqui.
  await expect(page.getByRole("button", { name: "Ativar neste aparelho" }))
    .toBeVisible();
  await page.getByRole("button", { name: "Ativar neste aparelho" }).click();
  await expect(page.getByText("Ativado neste aparelho")).toBeVisible();
  expect(state.subscriptions)
    .toEqual(["https://push.example.com/aparelho-1"]);
});

test("assinatura expirada no teste assina de novo e repete sozinha",
  async ({ page }) => {
    const state: FakeState = {
      preference: null, subscriptions: [], deleted: [],
      testCalls: 0, testFailures: 1,
    };
    await signIn(page, state);
    await page.getByRole("button", { name: "Notificações" }).click();
    await page.getByLabel(/Treino do dia/).click();
    await expect(page.getByText("Ativado neste aparelho")).toBeVisible();

    // Primeiro envio volta 410 (expirada): a tela assina outra
    // vez neste aparelho e repete o teste sem a pessoa fazer nada.
    await page.getByRole("button", {
      name: "Enviar notificação de teste",
    }).click();
    await expect(page.getByText(/Teste enviado/)).toBeVisible();
    expect(state.testCalls).toBe(2);
    expect(state.subscriptions)
      .toEqual(["https://push.example.com/aparelho-1"]);
  });

test("chave divergente no teste assina de novo e repete sozinha",
  async ({ page }) => {
    const state: FakeState = {
      preference: null, subscriptions: [], deleted: [],
      testCalls: 0, testFailures: 1, testFailureStatus: 403,
    };
    await signIn(page, state);
    await page.getByRole("button", { name: "Notificações" }).click();
    await page.getByLabel(/Treino do dia/).click();
    await expect(page.getByText("Ativado neste aparelho")).toBeVisible();

    // Primeiro envio volta 403 (assinatura de chave antiga): a
    // tela assina outra vez com a chave atual e repete o teste.
    await page.getByRole("button", {
      name: "Enviar notificação de teste",
    }).click();
    await expect(page.getByText(/Teste enviado/)).toBeVisible();
    expect(state.testCalls).toBe(2);
  });
