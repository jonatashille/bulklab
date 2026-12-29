import { describe, expect, it } from "vitest";
import { EXERCISE_RECORD_FIELDS, PLAN_RECORD_FIELDS, RECORD_FIELDS, defaultPlanRecordDisplay, defaultRecordDisplay, exerciseRecordDisplayOverrides, planRecordDisplayOverrides, resolveRecordDisplay, } from "./record-display.js";
const tech = (name, kind, params = {}) => ({
    techniqueId: 1, name, kind, scope: "exercise", setIndex: null, params,
});
describe("padrão derivado da técnica", () => {
    it("sem técnica: só o essencial, vídeo e exercício extra ao dia", () => {
        // Vídeo e adicionar exercício ao dia nascem ligados (29/12/2026).
        // O resto continua desligado.
        const config = defaultRecordDisplay([], "Supino Reto");
        expect(config.exerciseVideo).toBe(true);
        expect(config.techniqueVideo).toBe(true);
        expect(config.extraExercise).toBe(true);
        expect(RECORD_FIELDS
            .filter((f) => f !== "exerciseVideo" && f !== "techniqueVideo"
            && f !== "extraExercise")
            .every((f) => config[f] === false)).toBe(true);
    });
    it("drop-set mostra a descrição; adicionar queda nasce desligado", () => {
        // As quedas prescritas sempre aparecem no registro (não dependem
        // deste campo); `drops` controla só o botão de adicionar queda.
        const config = defaultRecordDisplay([tech("Drop-Set", "estrutura", { drops: 1, pauseSec: 0 })], "Tríceps Pulley");
        expect(config.drops).toBe(false);
        expect(config.techniqueInfo).toBe(true);
        expect(config.comment).toBe(false);
        expect(config.exerciseVideo).toBe(true);
        expect(config.techniqueVideo).toBe(true);
        expect(config.editTechniques).toBe(false);
    });
    it("técnica estrutural sem quedas também não liga adicionar queda", () => {
        const config = defaultRecordDisplay([tech("Isometria", "estrutura")], "Prancha");
        expect(config.drops).toBe(false);
        expect(config.techniqueInfo).toBe(true);
    });
    it("técnica de execução mostra a descrição, sem quedas", () => {
        const config = defaultRecordDisplay([tech("Contração de Pico", "execucao")], "Rosca Direta");
        expect(config.techniqueInfo).toBe(true);
        expect(config.drops).toBe(false);
        expect(config.techniqueVideo).toBe(true);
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
    it("No-Stop libera o outro lado, mesmo combinada e sem nome unilateral", () => {
        expect(defaultRecordDisplay([tech("No-Stop", "execucao")], "Rosca Direta").otherSide)
            .toBe(true);
        expect(defaultRecordDisplay([tech("Drop-Set", "estrutura", { drops: 1, pauseSec: 0 }), tech("no stop", "execucao")], "Rosca Direta").otherSide).toBe(true);
        expect(defaultRecordDisplay([tech("Contração de Pico", "execucao")], "Rosca Direta").otherSide)
            .toBe(false);
        // Derivado da técnica: salvar sem mexer não gera desvio no exercício.
        const techniques = [tech("No-Stop", "execucao")];
        const config = resolveRecordDisplay(techniques, null, null, "Rosca Direta");
        expect(config.otherSide).toBe(true);
        expect(exerciseRecordDisplayOverrides(config, techniques, "Rosca Direta")).toEqual({});
    });
});
describe("níveis da configuração", () => {
    it("campos de planilha e de exercício não se misturam nem repetem", () => {
        expect(PLAN_RECORD_FIELDS).toEqual([
            "exerciseVideo", "techniqueVideo", "techniqueInfo", "comment",
            "personalRecord", "lastSuggestion", "restHint", "copyPrevious",
            "extraSet", "extraExercise",
        ]);
        expect(EXERCISE_RECORD_FIELDS).toEqual([
            "editTechniques", "drops", "otherSide", "warmup",
        ]);
        expect(new Set(RECORD_FIELDS).size).toBe(RECORD_FIELDS.length);
        expect(RECORD_FIELDS).not.toContain("addSet");
    });
});
describe("configuração em dois níveis", () => {
    it("campo de planilha vem da planilha; campo de exercício, do exercício", () => {
        const techniques = [tech("Drop-Set", "estrutura", { drops: 2 })];
        const config = resolveRecordDisplay(techniques, { comment: true, exerciseVideo: true, extraSet: true }, { drops: false, editTechniques: true }, "Tríceps Pulley");
        expect(config.comment).toBe(true);
        expect(config.exerciseVideo).toBe(true);
        expect(config.extraSet).toBe(true);
        expect(config.drops).toBe(false);
        expect(config.editTechniques).toBe(true);
        // Ligar no exercício libera o botão de adicionar queda.
        expect(resolveRecordDisplay(techniques, null, { drops: true }).drops).toBe(true);
        expect(config.techniqueInfo).toBe(true);
    });
    it("vídeo nasce ligado, mas desligar na planilha esconde o botão", () => {
        const techniques = [tech("Drop-Set", "estrutura", { drops: 1 })];
        const padrao = resolveRecordDisplay(techniques, null, null, "Supino");
        expect(padrao.exerciseVideo).toBe(true);
        expect(padrao.techniqueVideo).toBe(true);
        const desligado = resolveRecordDisplay(techniques, { exerciseVideo: false, techniqueVideo: false }, null, "Supino");
        expect(desligado.exerciseVideo).toBe(false);
        expect(desligado.techniqueVideo).toBe(false);
        // Desligar difere do padrão, então é salvo como desvio e volta.
        expect(planRecordDisplayOverrides({
            ...defaultPlanRecordDisplay(), exerciseVideo: false,
        })).toEqual({ exerciseVideo: false });
    });
    it("adicionar exercício ao dia nasce ligado e a planilha pode desligar", () => {
        expect(resolveRecordDisplay([], null, null, "Supino").extraExercise).toBe(true);
        expect(defaultPlanRecordDisplay().extraExercise).toBe(true);
        expect(resolveRecordDisplay([], { extraExercise: false }, null).extraExercise)
            .toBe(false);
        expect(planRecordDisplayOverrides({
            ...defaultPlanRecordDisplay(), extraExercise: false,
        })).toEqual({ extraExercise: false });
    });
    it("planilha pode desligar a descrição da técnica", () => {
        const techniques = [tech("Drop-Set", "estrutura", { drops: 1 })];
        expect(resolveRecordDisplay(techniques, { techniqueInfo: false }, null).techniqueInfo)
            .toBe(false);
    });
    it("sem configuração salva, vale o padrão (planilha migrada/execução antiga)", () => {
        expect(resolveRecordDisplay([], null, null, "Supino Reto").comment).toBe(false);
        expect(resolveRecordDisplay([], undefined, undefined, "Supino Reto").drops).toBe(false);
    });
    it("valor salvo inválido é ignorado", () => {
        const config = resolveRecordDisplay([], { comment: "sim" }, { drops: 1 }, "Supino");
        expect(config.comment).toBe(false);
        expect(config.drops).toBe(false);
    });
    it("legado por exercício em campo de planilha vale até a planilha configurar", () => {
        const legacy = { comment: true, exerciseVideo: true };
        const migrated = resolveRecordDisplay([], null, legacy, "Supino");
        expect(migrated.comment).toBe(true);
        expect(migrated.exerciseVideo).toBe(true);
        const overridden = resolveRecordDisplay([], { comment: false }, legacy, "Supino");
        expect(overridden.comment).toBe(false);
        expect(overridden.exerciseVideo).toBe(true);
    });
    it("legado 'adicionar série' vira série extra, salvo configuração da planilha", () => {
        expect(resolveRecordDisplay([], null, { addSet: true }, "Supino").extraSet).toBe(true);
        expect(resolveRecordDisplay([], { extraSet: false }, { addSet: true }, "Supino").extraSet)
            .toBe(false);
        expect(resolveRecordDisplay([], null, { addSet: false }, "Supino").extraSet).toBe(false);
    });
    it("salva na planilha só o que difere do padrão dela", () => {
        expect(planRecordDisplayOverrides(defaultPlanRecordDisplay())).toEqual({});
        expect(planRecordDisplayOverrides({
            ...defaultPlanRecordDisplay(), comment: true, techniqueInfo: false,
        })).toEqual({ comment: true, techniqueInfo: false });
    });
    it("salva no exercício só campo de exercício que difere do padrão", () => {
        const techniques = [tech("Rest-Pause", "estrutura", { drops: 2, pauseSec: 10 })];
        const config = resolveRecordDisplay(techniques, null, null, "Leg Press 45°");
        expect(exerciseRecordDisplayOverrides(config, techniques, "Leg Press 45°")).toEqual({});
        const changed = { ...config, comment: true, drops: true, warmup: true };
        expect(exerciseRecordDisplayOverrides(changed, techniques, "Leg Press 45°"))
            .toEqual({ drops: true, warmup: true });
    });
});
