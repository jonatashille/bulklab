import { expect, test } from "@playwright/test";

// Tema num ícone só em Perfil (sol/lua/sol+lua, ciclando a cada
// toque), com Supabase mockado: persistência no aparelho, reação à
// troca do sistema e tela legível (sem overflow) nos dois temas.
test("tema: ícone único cicla claro, escuro e sistema", async ({ page }) => {
  const email = "teste@example.com";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "x", refresh_token: "y",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: "00000000-0000-0000-0000-000000000001", email, aud: "authenticated", role: "authenticated" },
      }),
    ] as const,
  );
  await page.route("**/rest/v1/*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));

  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const background = () => page.evaluate(
    () => getComputedStyle(document.body).backgroundColor);
  const overflow = () => page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth);

  // Sistema claro no aparelho: abre claro, sem escolha salva.
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true })).toBeVisible();
  expect(await theme()).toBe("light");
  expect(await overflow()).toBeLessThanOrEqual(0);

  // Um ícone só, sem texto Sistema/Claro/Escuro: abre em sistema
  // (sol+lua) e cada toque cicla claro → escuro → sistema.
  await page.locator(".area-nav").getByRole("button", { name: "Perfil" }).click();
  const toggle = page.locator(".theme-toggle");
  await expect(toggle).toHaveCount(1);
  await expect(toggle).toHaveAttribute("data-theme-preference", "system");
  await expect(page.getByRole("button", { name: "Escuro", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Claro", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sistema", exact: true })).toHaveCount(0);

  // Toque 1: claro (sol).
  await toggle.click();
  await expect(toggle).toHaveAttribute("data-theme-preference", "light");
  await expect(toggle).toHaveAttribute("aria-label", /Tema atual: claro\. Toque para tema escuro\./);
  expect(await theme()).toBe("light");
  expect(await overflow()).toBeLessThanOrEqual(0);

  // Toque 2: escuro (lua). Aplica, salva e sobrevive ao recarregar.
  await toggle.click();
  await expect(toggle).toHaveAttribute("data-theme-preference", "dark");
  expect(await theme()).toBe("dark");
  const darkBg = await background();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true })).toBeVisible();
  expect(await theme()).toBe("dark");
  expect(await background()).toBe(darkBg);
  await page.locator(".area-nav").getByRole("button", { name: "Perfil" }).click();
  await expect(page.locator(".theme-toggle"))
    .toHaveAttribute("data-theme-preference", "dark");

  // Toque 3: sistema (sol+lua); trocar o sistema move o app na hora.
  await page.locator(".theme-toggle").click();
  await expect(page.locator(".theme-toggle"))
    .toHaveAttribute("data-theme-preference", "system");
  expect(await theme()).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(theme).toBe("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(theme).toBe("light");
});
