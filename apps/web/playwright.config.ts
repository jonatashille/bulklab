import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  // No CI, o reporter do GitHub anota a falha no check (dá para ler
  // o motivo sem abrir o log) e a lista continua no log do job.
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,
  use: { baseURL: "http://localhost:4173" },
  webServer: {
    command: "npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
