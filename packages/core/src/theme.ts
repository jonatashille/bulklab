// Tema do app: Sistema (segue o aparelho), Claro ou Escuro.

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_LABELS: Record<ThemePreference, string> = {
  system: "sistema",
  light: "claro",
  dark: "escuro",
};

/**
 * Um ícone só no menu, mudando a cada toque (pedido de Jonatas em
 * 27/12/2026): claro (sol) → escuro (lua) → sistema (sol+lua) → claro…
 */
export function nextThemePreference(current: ThemePreference): ThemePreference {
  if (current === "light") return "dark";
  if (current === "dark") return "system";
  return "light";
}

/** Valor salvo inválido ou ausente volta para Sistema. */
export function parseThemePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" || value === "system"
    ? value
    : "system";
}

/** Tema efetivo: escolha manual vence; Sistema segue o aparelho. */
export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "light" || preference === "dark") return preference;
  return systemPrefersDark ? "dark" : "light";
}
