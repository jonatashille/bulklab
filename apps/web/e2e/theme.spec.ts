import { expect, test } from "@playwright/test";

// Tema claro/escuro/sistema com Supabase mockado: escolha no menu ☰,
// persistência no aparelho, reação à troca do sistema e tela legível
// (sem overflow) nos dois temas.
test("tema: sistema, claro e escuro pelo menu", async ({ page }) => {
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
  await expect(page.getByRole("heading", { name: "Planilhas" })).toBeVisible();
  expect(await theme()).toBe("light");
  expect(await overflow()).toBeLessThanOrEqual(0);

  // Escolhe Escuro no menu: aplica, salva e sobrevive ao recarregar.
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Escuro", exact: true }).click();
  expect(await theme()).toBe("dark");
  const darkBg = await background();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Planilhas" })).toBeVisible();
  expect(await theme()).toBe("dark");

  // Escolhe Claro: fundo muda de verdade e continua sem overflow.
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Claro", exact: true }).click();
  expect(await theme()).toBe("light");
  expect(await background()).not.toBe(darkBg);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: "Claro", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Volta para Sistema e troca o sistema: o app acompanha na hora.
  await page.getByRole("button", { name: "Sistema", exact: true }).click();
  expect(await theme()).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(theme).toBe("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(theme).toBe("light");
});
