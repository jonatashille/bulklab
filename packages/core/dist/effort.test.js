import { describe, expect, it } from "vitest";
import { EFFORT_LABELS, averageRating, countedEfforts, dayIsReadOnly, effortGroupKey, shouldPromptEffort, validScaleValue, } from "./effort.js";
describe("esforço percebido e avaliação (30/12/2026)", () => {
    it("rótulos da escala de 1 a 5", () => {
        expect(EFFORT_LABELS).toEqual({
            1: "Tranquilo", 2: "Leve", 3: "Moderado", 4: "Puxado", 5: "Morte",
        });
    });
    it("só inteiro de 1 a 5 é valor válido", () => {
        expect([1, 2, 3, 4, 5].map(validScaleValue)).toEqual([1, 2, 3, 4, 5]);
        for (const bad of [0, 6, 2.5, null, undefined, "4", Number.NaN]) {
            expect(validScaleValue(bad)).toBeNull();
        }
    });
    it("modal abre ao concluir exercício sozinho ou o conjunto inteiro", () => {
        expect(shouldPromptEffort({
            groupStatuses: ["done"], savedStatuses: ["done"],
        })).toBe(true);
        // Bi-set: só quando o último conclui (os dois encerrados).
        expect(shouldPromptEffort({
            groupStatuses: ["done", "done"], savedStatuses: ["done"],
        })).toBe(true);
        expect(shouldPromptEffort({
            groupStatuses: ["done", "in_progress"], savedStatuses: ["done"],
        })).toBe(false);
        expect(shouldPromptEffort({
            groupStatuses: ["done", null], savedStatuses: ["done"],
        })).toBe(false);
        // Um feito e o outro pulado: conjunto encerrado, pergunta igual.
        expect(shouldPromptEffort({
            groupStatuses: ["done", "skipped"], savedStatuses: ["skipped"],
        })).toBe(true);
        // Tudo pulado ou nada gravado: não pergunta.
        expect(shouldPromptEffort({
            groupStatuses: ["skipped"], savedStatuses: ["skipped"],
        })).toBe(false);
        expect(shouldPromptEffort({
            groupStatuses: ["skipped", "skipped"], savedStatuses: ["skipped"],
        })).toBe(false);
        expect(shouldPromptEffort({
            groupStatuses: [], savedStatuses: ["done"],
        })).toBe(false);
        expect(shouldPromptEffort({
            groupStatuses: ["done"], savedStatuses: [],
        })).toBe(false);
        expect(shouldPromptEffort({
            groupStatuses: ["in_progress"], savedStatuses: ["in_progress"],
        })).toBe(false);
    });
    it("chave do conjunto amarra dia e grupo; sozinho não tem chave", () => {
        expect(effortGroupKey("dia-1", "bi-1")).toBe("dia-1:bi-1");
        expect(effortGroupKey("dia-1", null)).toBeNull();
        expect(effortGroupKey("dia-1", "")).toBeNull();
    });
    it("estatística conta o conjunto uma vez só", () => {
        expect(countedEfforts([
            { id: "a", effort: 4, effortGroupKey: "dia:bi" },
            { id: "b", effort: 4, effortGroupKey: "dia:bi" },
            { id: "c", effort: 2, effortGroupKey: null },
            { id: "d", effort: null, effortGroupKey: null },
            { id: "e", effort: 9, effortGroupKey: null },
            { id: "f", effort: 5, effortGroupKey: "dia:tri" },
            { id: "g", effort: 3, effortGroupKey: "dia:tri" },
        ])).toEqual([4, 2, 5]);
        expect(countedEfforts([])).toEqual([]);
    });
    it("média de avaliações ignora dia sem avaliação", () => {
        expect(averageRating([5, 4, null, undefined, 0])).toBe(4.5);
        expect(averageRating([4, 4, 5])).toBe(4.3);
        expect(averageRating([3])).toBe(3);
        expect(averageRating([])).toBeNull();
        expect(averageRating([null, undefined])).toBeNull();
    });
    it("dia encerrado é somente leitura", () => {
        expect(dayIsReadOnly("pending")).toBe(false);
        expect(dayIsReadOnly("completed")).toBe(true);
        expect(dayIsReadOnly("skipped")).toBe(true);
        expect(dayIsReadOnly("incomplete")).toBe(true);
    });
});
