import { expect, test, type Page } from "@playwright/test";

// Tela própria de Convites (28/12/2026): no Perfil só a entrada,
// formulário e registros na tela de Convites, só para o dono;
// convite já aprovado, duplicado barrado, revogar com
// confirmação e convidado comum sem ver nem a entrada. O banco
// decide (RPCs); aqui o Supabase é de mentira, como nos outros
// cenários.

interface FakeInvite {
  email: string;
  status: string;
  created_at: string;
  has_entered: boolean;
  is_admin: boolean;
}

async function signIn(page: Page, email: string, isAdmin: boolean) {
  const invites: FakeInvite[] = [
    {
      email: "dono@example.com", status: "approved",
      created_at: "2026-12-25T12:00:00Z", has_entered: true,
      is_admin: true,
    },
    {
      email: "parceiro@example.com", status: "approved",
      created_at: "2026-12-28T12:00:00Z", has_entered: false,
      is_admin: false,
    },
  ];
  await page.addInitScript(
    ([key, session]) => window.localStorage.setItem(key, session),
    [
      "sb-example-auth-token",
      JSON.stringify({
        access_token: "fake",
        refresh_token: "fake",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: {
          id: "00000000-0000-0000-0000-000000000001", email,
          aud: "authenticated", role: "authenticated",
        },
      }),
    ] as const,
  );
  await page.route("**/rest/v1/*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/invites*", (route) =>
    route.fulfill({ json: { email, status: "approved" } }));
  await page.route("**/rest/v1/rpc/import_seed_plans", (route) =>
    route.fulfill({ body: "0", contentType: "application/json" }));
  await page.route("**/rest/v1/rpc/is_app_admin", (route) =>
    route.fulfill({ json: isAdmin }));
  await page.route("**/rest/v1/rpc/list_invites", (route) =>
    route.fulfill({ json: invites }));
  await page.route("**/rest/v1/rpc/invite_user", async (route) => {
    const body = route.request().postDataJSON() as { p_email: string };
    invites.push({
      email: body.p_email, status: "approved",
      created_at: "2026-12-28T22:00:00Z", has_entered: false,
      is_admin: false,
    });
    await route.fulfill({ json: body.p_email });
  });
  await page.route("**/rest/v1/rpc/revoke_invite", async (route) => {
    const body = route.request().postDataJSON() as { p_email: string };
    const target = invites.find((invite) => invite.email === body.p_email);
    if (target) target.status = "revoked";
    await route.fulfill({ json: body.p_email });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".area-nav")
    .getByRole("button", { name: "Perfil" }).click();
}

test("dono abre Convites pelo Perfil, convida, duplicado barra e revogar funciona", async ({ page }) => {
  await signIn(page, "dono@example.com", true);
  // Perfil limpo: só a entrada, sem formulário nem lista aqui.
  await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Convites" })).toHaveCount(0);
  await expect(page.getByLabel("E-mail de quem vai entrar")).toHaveCount(0);
  await page.getByRole("button", { name: "Convites" }).click();
  await expect(page.getByRole("heading", { name: "Convites" })).toBeVisible();
  const section = page.getByRole("region", { name: "Convites" });
  await expect(section).toBeVisible();
  await expect(section.getByText("parceiro@example.com")).toBeVisible();
  await expect(section.getByText(/aguardando entrar/)).toBeVisible();
  await expect(section.getByText(/já entrou · dono/)).toBeVisible();
  // O dono não tem botão de revogar a si mesmo.
  await expect(section.getByRole("button", { name: "Revogar" }))
    .toHaveCount(1);

  // Duplicado, em outra caixa: barrado com mensagem clara.
  await section.getByLabel("E-mail de quem vai entrar")
    .fill("PARCEIRO@example.com");
  await section.getByRole("button", { name: "Convidar" }).click();
  await expect(section.getByText("Este e-mail já tem convite."))
    .toBeVisible();

  // E-mail inválido também barra antes de chamar o banco.
  await section.getByLabel("E-mail de quem vai entrar").fill("sem-arroba");
  await section.getByRole("button", { name: "Convidar" }).click();
  await expect(section.getByText("Digite um e-mail válido para convidar."))
    .toBeVisible();

  // Convite novo entra na lista como aguardando entrar.
  await section.getByLabel("E-mail de quem vai entrar")
    .fill("Novo@Example.com");
  await section.getByRole("button", { name: "Convidar" }).click();
  await expect(section.getByText(/Convite criado para novo@example\.com/))
    .toBeVisible();
  await expect(section.locator(".invites-email", { hasText: "novo@example.com" })).toBeVisible();

  // Revogar pede confirmação e marca revogado na lista.
  page.once("dialog", (dialog) => void dialog.accept());
  await section.locator(".invites-item", { hasText: "parceiro@example.com" })
    .getByRole("button", { name: "Revogar" }).click();
  await expect(section.getByText(/Acesso de parceiro@example\.com revogado/))
    .toBeVisible();
  await expect(section.locator(".invites-item",
    { hasText: "parceiro@example.com" }).getByText(/revogado/))
    .toBeVisible();

  // Voltar cai no Perfil, de novo só com a entrada.
  await page.getByRole("button", { name: "‹ Perfil" }).click();
  await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Convites" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Convites" })).toBeVisible();
});

test("convidado comum não vê nem a entrada de convites", async ({ page }) => {
  await signIn(page, "parceiro@example.com", false);
  await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Convites" }))
    .toHaveCount(0);
  await expect(page.getByRole("region", { name: "Convites" }))
    .toHaveCount(0);
  await expect(page.getByRole("button", { name: "Convidar" }))
    .toHaveCount(0);
});
