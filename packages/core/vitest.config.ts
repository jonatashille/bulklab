import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/access.ts", "src/catalog.ts", "src/plans.ts", "src/execution.ts", "src/record-display.ts", "src/theme.ts", "src/rest-timer.ts", "src/history.ts", "src/audit.ts", "src/notifications.ts", "src/muscle-icon.ts", "src/effort.ts"],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
