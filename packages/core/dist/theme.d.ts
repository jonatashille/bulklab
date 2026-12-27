export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export declare const THEME_LABELS: Record<ThemePreference, string>;
/**
 * Um ícone só no menu, mudando a cada toque (pedido de Jonatas em
 * 27/12/2026): claro (sol) → escuro (lua) → sistema (sol+lua) → claro…
 */
export declare function nextThemePreference(current: ThemePreference): ThemePreference;
/** Valor salvo inválido ou ausente volta para Sistema. */
export declare function parseThemePreference(value: unknown): ThemePreference;
/** Tema efetivo: escolha manual vence; Sistema segue o aparelho. */
export declare function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme;
