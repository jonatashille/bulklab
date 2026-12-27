// Tema do app: Sistema (segue o aparelho), Claro ou Escuro.
export const THEME_PREFERENCES = [
    { value: "system", label: "Sistema" },
    { value: "light", label: "Claro" },
    { value: "dark", label: "Escuro" },
];
/** Valor salvo inválido ou ausente volta para Sistema. */
export function parseThemePreference(value) {
    return value === "light" || value === "dark" || value === "system"
        ? value
        : "system";
}
/** Tema efetivo: escolha manual vence; Sistema segue o aparelho. */
export function resolveTheme(preference, systemPrefersDark) {
    if (preference === "light" || preference === "dark")
        return preference;
    return systemPrefersDark ? "dark" : "light";
}
