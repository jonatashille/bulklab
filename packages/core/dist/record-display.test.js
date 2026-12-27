import { describe, expect, it } from "vitest";
import { RECORD_FIELDS, defaultRecordDisplay, recordDisplayOverrides, resolveRecordDisplay, } from "./record-display.js";
const tech = (name, kind, params = {}) => ({
    techniqueId: 1, name, kind, scope: "exercise", setIndex: null, params,
});
describe("padrão derivado da técnica", () => {
    it("sem técnica: só o essencial, tudo desligado", () => {
        const config = defaultRecordDisplay([], "Supino Reto");
        expect(RECORD_FIELDS.every((f) => config[f] === false)).toBe(true);
    });
    it("drop-set/rest-pause com quedas já mostram as quedas e a descrição", () => {
        const config = defaultRecordDisplay([tech("Drop-Set", "estrutura", { drops: 1, pauseSec: 0 })], "Tríceps Pulley");
        expect(config.drops).toBe(true);
        expect(config.techniqueInfo).toBe(true);
        expect(config.comment).toBe(false);
        expect(config.exerciseVideo).toBe(false);
        expect(config.editTechniques).toBe(false);
    });
    it("técnica estrutural sem quedas não liga as quedas", () => {
        const config = defaultRecordDisplay([tech("Isometria", "estrutura")], "Prancha");
        expect(config.drops).toBe(false);
        expect(config.techniqueInfo).toBe(true);
    });
    it("técnica de execução mostra a descrição, sem quedas", () => {
        const config = defaultRecordDisplay([tech("Contração de Pico", "execucao")], "Rosca Direta");
        expect(config.techniqueInfo).toBe(true);
        expect(config.drops).toBe(false);
        expect(config.techniqueVideo).toBe(false);
    });
    it("Aquecer Antes libera o aquecimento", () => {
        const config = defaultRecordDisplay([tech("Aquecer Antes", "item_proprio")], "Agachamento Livre");
        expect(config.warmup).toBe(true);
    });
    it("exercício unilateral/alternado libera o outro lado", () => {
        expect(defaultRecordDisplay([], "Rosca Unilateral de Costas para a Polia").otherSide).toBe(true);
        expect(defaultRecordDisplay([], "Elevação Frontal Alternada").otherSide).toBe(true);
        expect(defaultRecordDisplay([], "Supino Reto").otherSide).toBe(false);
    });
});
describe("configuração salva por exercício", () => {
    it("desvio salvo vence o padrão, nos dois sentidos", () => {
        const techniques = [tech("Drop-Set", "estrutura", { drops: 2 })];
        const config = resolveRecordDisplay(techniques, { drops: false, comment: true, exerciseVideo: true }, "Tríceps Pulley");
        expect(config.drops).toBe(false);
        expect(config.comment).toBe(true);
        expect(config.exerciseVideo).toBe(true);
        expect(config.techniqueInfo).toBe(true);
    });
    it("sem configuração salva, vale o padrão (planilha migrada/execução antiga)", () => {
        expect(resolveRecordDisplay([], null, "Supino Reto").comment).toBe(false);
        expect(resolveRecordDisplay([], undefined, "Supino Reto").drops).toBe(false);
    });
    it("valor salvo inválido é ignorado", () => {
        const config = resolveRecordDisplay([], { comment: "sim" }, "Supino");
        expect(config.comment).toBe(false);
    });
    it("salva só o que difere do padrão", () => {
        const techniques = [tech("Rest-Pause", "estrutura", { drops: 2, pauseSec: 10 })];
        const config = resolveRecordDisplay(techniques, null, "Leg Press 45°");
        expect(recordDisplayOverrides(config, techniques, "Leg Press 45°")).toEqual({});
        const changed = { ...config, comment: true, drops: false };
        expect(recordDisplayOverrides(changed, techniques, "Leg Press 45°"))
            .toEqual({ comment: true, drops: false });
    });
});
