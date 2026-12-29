import { expect, test, type Page } from "@playwright/test";

// Botão oficial do Google (28/12/2026): GIS renderiza o botão na
// página e devolve um ID token; o app troca por sessão via
// signInWithIdToken, com nonce (hash para o Google, cru para o
// Supabase). Sem o script do Google, o login por redirect continua
// como reserva. Aqui GIS e Supabase são de mentira.

const FAKE_GIS = `
  window.google = { accounts: { id: {
    initialize: (config) => { window.__gisConfig = config; },
    renderButton: (parent, options) => {
      window.__gisButtonOptions = options;
      const button = document.createElement("button");
      button.textContent = "Continuar com Google";
      button.onclick = () =>
        window.__gisConfig.callback({ credential: "id-token-de-teste" });
      parent.appendChild(button);
    },
  } } };
`;

async function mockSupabaseSignedOut(page: Page) {
  await page.route("**/rest/v1/*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({
      json: { email: "pessoa@example.com", status: "approved" },
    }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/is_app_admin", (route) =>
    route.fulfill({ json: false }));
}

test("botão do Google entra via signInWithIdToken com nonce", async ({ page }) => {
  let tokenBody: Record<string, unknown> | null = null;
  await mockSupabaseSignedOut(page);
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({ body: FAKE_GIS, contentType: "application/javascript" }));
  await page.route("**/auth/v1/token*", async (route) => {
    tokenBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      json: {
        access_token: "token-de-teste",
        refresh_token: "refresh-de-teste",
        expires_in: 3600,
        token_type: "bearer",
        user: {
          id: "00000000-0000-0000-0000-000000000001",
          email: "pessoa@example.com",
          aud: "authenticated",
          role: "authenticated",
          user_metadata: {},
        },
      },
    });
  });

  await page.goto("/");
  const googleButton = page.getByTestId("google-signin-button")
    .getByRole("button", { name: "Continuar com Google" });
  await expect(googleButton).toBeVisible();
  // A reserva por redirect fica acessível ao lado do botão oficial.
  await expect(page.getByRole("button", {
    name: "Problemas com o botão? Entrar de outro jeito",
  })).toBeVisible();

  const gisConfig = await page.evaluate(() => {
    const config = (window as unknown as {
      __gisConfig: { client_id: string; nonce: string; ux_mode: string };
    }).__gisConfig;
    return {
      clientId: config.client_id, nonce: config.nonce, uxMode: config.ux_mode,
    };
  });
  expect(gisConfig.clientId).toBe(
    "cliente-de-teste.apps.googleusercontent.com");
  expect(gisConfig.uxMode).toBe("popup");
  // Google recebe o hash SHA-256 do nonce, em hex.
  expect(gisConfig.nonce).toMatch(/^[0-9a-f]{64}$/);

  await googleButton.click();
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true }))
    .toBeVisible();
  expect(tokenBody).toMatchObject({
    provider: "google",
    id_token: "id-token-de-teste",
  });
  // Supabase recebe o nonce cru, diferente do hash dado ao Google.
  const rawNonce = (tokenBody as unknown as { nonce: string }).nonce;
  expect(rawNonce).toBeTruthy();
  expect(rawNonce).not.toBe(gisConfig.nonce);
});

test("sem o script do Google, a reserva por redirect entra", async ({ page }) => {
  await mockSupabaseSignedOut(page);
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.abort());
  await page.route("**/auth/v1/authorize*", (route) =>
    route.fulfill({
      body: "<h1>Escolha a conta</h1>", contentType: "text/html",
    }));

  await page.goto("/");
  const fallback = page.getByRole("button", { name: "Entrar com Google" });
  await expect(fallback).toBeVisible();
  await expect(page.getByTestId("google-signin-button")).toHaveCount(0);

  await fallback.click();
  await expect(page.getByRole("heading", { name: "Escolha a conta" }))
    .toBeVisible();
  expect(page.url()).toContain("/auth/v1/authorize");
  expect(page.url()).toContain("provider=google");
});
