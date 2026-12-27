export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export declare const THEME_PREFERENCES: {
    value: ThemePreference;
    label: string;
}[];
/** Valor salvo inválido ou ausente volta para Sistema. */
export declare function parseThemePreference(value: unknown): ThemePreference;
/** Tema efetivo: escolha manual vence; Sistema segue o aparelho. */
export declare function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme;
