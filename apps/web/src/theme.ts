import {
  parseThemePreference, resolveTheme,
  type ResolvedTheme, type ThemePreference,
} from "@bulklab/core";

const STORAGE_KEY = "bulklab-theme";
const THEME_COLORS: Record<ResolvedTheme, string> = {
  dark: "#0b0f0c",
  light: "#f3f7f3",
};

export function loadThemePreference(): ThemePreference {
  try {
    return parseThemePreference(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function saveThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, preference);
  } catch { /* aparelho sem armazenamento: vale só nesta sessão */ }
}

const systemDark = (): boolean =>
  window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Aplica o tema efetivo: atributo no html + cor da barra do navegador. */
export function applyTheme(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference, systemDark());
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[resolved]);
  return resolved;
}

/**
 * Reage à troca do tema do sistema enquanto a preferência for Sistema.
 * Retorna a função para parar de ouvir.
 */
export function watchSystemTheme(
  getPreference: () => ThemePreference,
): () => void {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (getPreference() === "system") applyTheme("system");
  };
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
