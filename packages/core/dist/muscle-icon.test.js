import { describe, expect, it } from "vitest";
import { muscleIconKey, muscleIconPath } from "./muscle-icon.js";
// Os 14 grupos reais do seed do catálogo, um desenho para cada um.
const CATALOG_GROUPS = [
    ["Abdômen", "abdomen"],
    ["Aeróbio", "aerobio"],
    ["Antebraço", "antebraco"],
    ["Bíceps", "biceps"],
    ["Costas", "costas"],
    ["Funcional", "funcional"],
    ["Glúteos", "gluteos"],
    ["Manguito", "manguito"],
    ["Ombro", "ombro"],
    ["Panturrilha", "panturrilha"],
    ["Peitoral", "peitoral"],
    ["Posterior", "posterior"],
    ["Quadríceps", "quadriceps"],
    ["Tríceps", "triceps"],
];
describe("muscleIconKey", () => {
    it("cada grupo do catálogo tem o desenho dele na folha", () => {
        for (const [group, key] of CATALOG_GROUPS) {
            expect(muscleIconKey(group)).toBe(key);
        }
    });
    it("ignora acento, caixa e espaço em volta", () => {
        expect(muscleIconKey("BÍCEPS")).toBe("biceps");
        expect(muscleIconKey("  quadriceps ")).toBe("quadriceps");
        expect(muscleIconKey("Gluteos")).toBe("gluteos");
    });
    it("sinônimos claros caem no desenho do grupo", () => {
        expect(muscleIconKey("Funcional & Fortalecimento")).toBe("funcional");
        expect(muscleIconKey("Alongamento")).toBe("funcional");
        expect(muscleIconKey("Cardio")).toBe("aerobio");
        expect(muscleIconKey("Peito")).toBe("peitoral");
        expect(muscleIconKey("Manguito Rotador")).toBe("manguito");
        expect(muscleIconKey("Ombros")).toBe("ombro");
        expect(muscleIconKey("Panturrilhas")).toBe("panturrilha");
    });
    it("sem grupo ou grupo fora da folha usa o haltere genérico", () => {
        expect(muscleIconKey(null)).toBe("generico");
        expect(muscleIconKey(undefined)).toBe("generico");
        expect(muscleIconKey("")).toBe("generico");
        expect(muscleIconKey("Trapézio")).toBe("generico");
        expect(muscleIconKey("Corpo inteiro")).toBe("generico");
    });
});
describe("muscleIconPath", () => {
    it("aponta para a máscara pública do desenho", () => {
        expect(muscleIconPath("biceps")).toBe("/icons/grupos/biceps.png");
        expect(muscleIconPath("generico")).toBe("/icons/grupos/generico.png");
    });
});
