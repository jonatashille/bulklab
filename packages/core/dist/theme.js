// Tema do app: Sistema (segue o aparelho), Claro ou Escuro.
export const THEME_LABELS = {
    system: "sistema",
    light: "claro",
    dark: "escuro",
};
/**
 * Um ícone só no menu, mudando a cada toque (pedido de Jonatas em
 * 27/12/2026): claro (sol) → escuro (lua) → sistema (sol+lua) → claro…
 */
export function nextThemePreference(current) {
    if (current === "light")
        return "dark";
    if (current === "dark")
        return "system";
    return "light";
}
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
