import { expect, test } from "@playwright/test";

test("tela inicial mostra logo, convite e botão de login", async ({ page }) => {
  // Sem o script do Google, vale a reserva por redirect — é ela que
  // este cenário confere, sem depender de rede externa.
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.abort());
  await page.goto("/");
  await expect(page.getByRole("img", { name: "BulkLab" })).toBeVisible();
  await expect(page.getByText("O acesso é só por convite aprovado.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
});
