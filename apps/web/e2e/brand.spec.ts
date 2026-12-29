import { expect, test } from "@playwright/test";

// Marca em traço (28/12/2026): hexágono + haltere sem quadrado
// preto, verde escuro no claro e verde menta no escuro; ícone do
// PWA na versão escura (fundo escuro, traço menta).

test("marca em traço acompanha o tema, sem logo.png na tela", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const mark = page.locator(".login-brand .logo-mark");
  await expect(mark).toBeVisible();
  await expect(page.getByRole("img", { name: "BulkLab" })).toBeVisible();
  await expect(page.locator('img[src="/logo.png"]')).toHaveCount(0);
  // Claro: verde escuro (--accent #176b3a).
  await expect(mark).toHaveCSS("color", "rgb(23, 107, 58)");

  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator(".login-brand .logo-mark")).toBeVisible();
  // Escuro: verde menta (--accent #b8f0cd).
  await expect(page.locator(".login-brand .logo-mark"))
    .toHaveCSS("color", "rgb(184, 240, 205)");
});

test("manifest: ícones escuros novos respondendo nos tamanhos certos", async ({ page }) => {
  await page.goto("/");
  const icons = await page.evaluate(async () => {
    const manifest = await (await fetch("/manifest.webmanifest")).json();
    const checked = [];
    for (const icon of manifest.icons) {
      const res = await fetch(icon.src);
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const corner = [...ctx.getImageData(2, 2, 1, 1).data];
      // Conta pixels verde-menta do traço no ícone inteiro.
      const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let mint = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 150 && data[i + 1] > 210 && data[i + 2] > 170) mint++;
      }
      checked.push({
        src: icon.src, sizes: icon.sizes, purpose: icon.purpose,
        ok: res.ok, width: bitmap.width, height: bitmap.height,
        corner, mint,
      });
    }
    return checked;
  });
  expect(icons.map((i) => [i.src, i.sizes, i.purpose])).toEqual([
    ["/icons/icon-192.png", "192x192", "any"],
    ["/icons/icon-maskable-192.png", "192x192", "maskable"],
    ["/icons/icon-512.png", "512x512", "any"],
    ["/icons/icon-maskable-512.png", "512x512", "maskable"],
  ]);
  for (const icon of icons) {
    expect(icon.ok).toBe(true);
    expect(`${icon.width}x${icon.height}`).toBe(icon.sizes);
    // Fundo escuro do tema (#0b0f0c) e traço menta presente.
    expect(icon.corner.slice(0, 3)).toEqual([11, 15, 12]);
    expect(icon.mint).toBeGreaterThan(100);
  }
  // Favicon e apple-touch-icon apontam para o ícone novo.
  await expect(page.locator('link[rel="icon"]'))
    .toHaveAttribute("href", "/icons/icon-192.png");
  await expect(page.locator('link[rel="apple-touch-icon"]'))
    .toHaveAttribute("href", "/icons/icon-192.png");
});

test("logado: marca no topo, na coluna larga e reserva do Perfil", async ({ page }) => {
  const email = "teste@example.com";
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "token-de-teste", refresh_token: "refresh-de-teste",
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

  // Celular: marca em traço no topo, sem imagem da marca antiga.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Planilhas", exact: true })).toBeVisible();
  await expect(page.locator(".app-header .logo-mark")).toBeVisible();
  await expect(page.locator('img[src="/logo.png"]')).toHaveCount(0);

  // Perfil sem foto do Google: reserva é a marca em traço.
  await page.locator(".area-nav").getByRole("button", { name: "Perfil" }).click();
  await expect(page.locator(".account-head .logo-mark")).toBeVisible();

  // Tela larga: coluna com marca + nome, uma vez só.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator(".area-nav-brand .logo-mark")).toBeVisible();
  await expect(page.locator(".area-nav-brand .brand-name")).toHaveText("BulkLab");
  await expect(page.locator(".area-nav-brand .logo-mark")).toHaveCount(1);
});
