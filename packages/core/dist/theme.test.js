import { describe, expect, it } from "vitest";
import { parseThemePreference, resolveTheme } from "./theme.js";
describe("tema", () => {
    it("escolha manual vence o sistema", () => {
        expect(resolveTheme("light", true)).toBe("light");
        expect(resolveTheme("dark", false)).toBe("dark");
    });
    it("sistema segue o aparelho", () => {
        expect(resolveTheme("system", true)).toBe("dark");
        expect(resolveTheme("system", false)).toBe("light");
    });
    it("valor salvo inválido volta para sistema", () => {
        expect(parseThemePreference("light")).toBe("light");
        expect(parseThemePreference("dark")).toBe("dark");
        expect(parseThemePreference("system")).toBe("system");
        expect(parseThemePreference(null)).toBe("system");
        expect(parseThemePreference("azul")).toBe("system");
        expect(parseThemePreference(42)).toBe("system");
    });
});
