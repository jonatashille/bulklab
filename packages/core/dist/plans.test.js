import { describe, expect, it } from "vitest";
import { displayDayFocus, groupSize, isOriginalSheetDayFocus, parsePrescribedReps, planWarnings, prescriptionLabel, renumberWeeks, restLabel, shortDayLabel, techniqueAppliesToSet, techniqueParamDefaults, techniqueRecordFields, techniqueShortLabel, withTechniqueParamDefaults, validateGroup, validatePrescription, validateTechniques, } from "./plans.js";
const tech = (id, kind, scope = "exercise", setIndex = null) => ({ techniqueId: id, name: `T${id}`, kind, scope, setIndex, params: {} });
describe("validateTechniques", () => {
    it("aceita até 3 técnicas com 1 estrutural", () => {
        expect(validateTechniques([tech(1, "estrutura"), tech(2, "execucao"), tech(3, "intensidade")])).toEqual([]);
    });
    it("recusa mais de 3 e duas estruturais", () => {
        const errors = validateTechniques([tech(1, "estrutura"), tech(2, "estrutura"), tech(3, "execucao"), tech(4, "intensidade")]);
        expect(errors).toContain("No máximo 3 técnicas por exercício.");
        expect(errors).toContain("Só uma técnica estrutural por vez.");
    });
    it("recusa repetida e escopo de série sem número", () => {
        expect(validateTechniques([tech(1, "execucao"), tech(1, "execucao")])).toContain("Técnica repetida no mesmo exercício.");
        expect(validateTechniques([tech(1, "estrutura", "set")])).toEqual(["Informe em qual série vale T1."]);
        expect(validateTechniques([tech(1, "estrutura", "set", 2)])).toEqual([]);
        expect(validateTechniques([tech(1, "estrutura", "last_set")])).toEqual([]);
    });
});
describe("validatePrescription", () => {
    it("séries nulas são permitidas no rascunho, inválidas não", () => {
        expect(validatePrescription({ sets: null, repsLabel: "", techniques: [] })).toEqual([]);
        expect(validatePrescription({ sets: 0, repsLabel: "", techniques: [] })).toHaveLength(1);
        expect(validatePrescription({ sets: 3, repsLabel: "8-12", techniques: [] })).toEqual([]);
    });
});
describe("planWarnings", () => {
    it("avisa semana vazia, dia vazio e exercício sem séries, sem bloquear", () => {
        const warnings = planWarnings([
            { weekNumber: 1, days: [] },
            { weekNumber: 2, days: [
                    { dayKey: "seg", items: [], ownItems: [] },
                    { dayKey: "qua", items: [{ sets: null, repsLabel: "", techniques: [] }], ownItems: [] },
                    { dayKey: "sex", items: [], ownItems: [{}] },
                ] },
        ]);
        expect(warnings).toHaveLength(3);
        expect(planWarnings([{ weekNumber: 1, days: [{ dayKey: "xyz", items: [], ownItems: [] }] }])[0]).toContain("xyz");
        expect(validatePrescription({ sets: 2.5, repsLabel: "", techniques: [] })).toHaveLength(1);
        expect(planWarnings([])).toEqual(["A planilha ainda não tem semanas."]);
        expect(planWarnings([{ weekNumber: 1, days: [{ dayKey: "dom", items: [{ sets: 3, repsLabel: "10", techniques: [] }], ownItems: [] }] }])).toEqual([]);
    });
});
describe("rótulos e agrupamento", () => {
    it("descanso e prescrição", () => {
        expect(restLabel(60, 90)).toBe("descanso 60–90s");
        expect(restLabel(60, 60)).toBe("descanso 60s");
        expect(restLabel(null, 90)).toBe("descanso 90s");
        expect(restLabel(null, null)).toBeNull();
        expect(prescriptionLabel({ sets: 3, repsLabel: "NO REPS", restMin: 60, restMax: 90 })).toBe("3 série(s) · NO REPS · descanso 60–90s");
        expect(prescriptionLabel({ sets: null, repsLabel: "", restMin: null, restMax: null })).toBe("");
    });
    it("dia curto, foco muscular e foco que só repete a planilha original", () => {
        expect(shortDayLabel("seg")).toBe("Segunda");
        expect(shortDayLabel("sab")).toBe("Sábado");
        expect(shortDayLabel("xyz")).toBe("xyz");
        expect(isOriginalSheetDayFocus("Terça-feira na planilha original")).toBe(true);
        expect(isOriginalSheetDayFocus("Sábado na planilha original")).toBe(true);
        expect(isOriginalSheetDayFocus("Peito")).toBe(false);
        expect(displayDayFocus("Pernas", ["Quadríceps"])).toBe("Pernas");
        expect(displayDayFocus("Terça-feira na planilha original", ["Peitoral", "Peitoral", "Deltoide", ""])).toBe("Peitoral e Deltoide");
        expect(displayDayFocus("", ["Peitoral", "Deltoide", "Abdômen"])).toBe("Peitoral, Deltoide e Abdômen");
        expect(displayDayFocus("Segunda-feira na planilha original", [])).toBe("");
        expect(displayDayFocus("  ", ["Costas"])).toBe("Costas");
    });
    it("lê a prescrição de reps para sugerir série e queda", () => {
        expect(parsePrescribedReps("12", 4).sets).toEqual([12, 12, 12, 12]);
        expect(parsePrescribedReps("12/8/8/6", 4).sets).toEqual([12, 8, 8, 6]);
        expect(parsePrescribedReps("12/8/6", 4).sets).toEqual([12, 8, 6, 6]);
        expect(parsePrescribedReps("10/10/10/Falha", 4).sets).toEqual([10, 10, 10, null]);
        expect(parsePrescribedReps("10+10", 3)).toEqual({ sets: [10, 10, 10], drops: [10] });
        expect(parsePrescribedReps("10 + Falha", 2)).toEqual({ sets: [10, 10], drops: [null] });
        expect(parsePrescribedReps("4+8+12", 1).drops).toEqual([8, 12]);
        expect(parsePrescribedReps("8-12", 4).sets).toEqual([8, 8, 8, 8]);
        expect(parsePrescribedReps("8-12", 2).sets).toEqual([8, 12]);
        expect(parsePrescribedReps("12-10-8", 3).sets).toEqual([12, 10, 8]);
        expect(parsePrescribedReps("10 a 12", 2).sets).toEqual([10, 10]);
        expect(parsePrescribedReps("30s", null).sets).toEqual([30]);
        expect(parsePrescribedReps("NO REPS", 2).sets).toEqual([null, null]);
        expect(parsePrescribedReps("Falha", 1).sets).toEqual([null]);
        expect(parsePrescribedReps("", 2).sets).toEqual([null, null]);
        expect(parsePrescribedReps("20min", 1).sets).toEqual([null]);
        expect(parsePrescribedReps("sem numero", 1).sets).toEqual([null]);
        expect(parsePrescribedReps("10/abc", 2).sets).toEqual([10, 10]);
        expect(parsePrescribedReps("+10", 1)).toEqual({ sets: [null], drops: [10] });
    });
    it("etiqueta curta da técnica", () => {
        expect(techniqueShortLabel("Falha Concêntrica", null, null, "exercise")).toBe("Falha Concêntrica");
        expect(techniqueShortLabel("Drop-Set", 0, 0, null)).toBe("Drop-Set");
        expect(techniqueShortLabel("Drop-Set", 1, 0, "exercise")).toBe("Drop-Set · 1 queda · sem pausa");
        expect(techniqueShortLabel("Drop-Set", 1, 0, "last_set")).toBe("Drop-Set · 1 queda · sem pausa · só a última série");
        expect(techniqueShortLabel("Rest-Pause 10s", 2, 10, "set")).toBe("Rest-Pause 10s · 2 quedas · pausa de 10s · uma série");
    });
    it("bi/tri-set e renumeração", () => {
        expect(groupSize("bi-set")).toBe(2);
        expect(groupSize("tri-set")).toBe(3);
        expect(validateGroup("bi-set", 2)).toEqual([]);
        expect(validateGroup("tri-set", 2)).toHaveLength(1);
        expect(validateGroup("bi-set", 3)).toHaveLength(1);
        expect(renumberWeeks([{ weekNumber: 1 }, { weekNumber: 1 }, { weekNumber: 3 }]).map((w) => w.weekNumber)).toEqual([1, 2, 3]);
    });
});
describe("técnica na série (⚠️)", () => {
    it("exercício inteiro vale em todas as séries", () => {
        const t = tech(1, "execucao", "exercise");
        expect([1, 2, 3].map((n) => techniqueAppliesToSet(t, n, 3))).toEqual([true, true, true]);
    });
    it("só a última série", () => {
        const t = tech(1, "estrutura", "last_set");
        expect([1, 2, 3].map((n) => techniqueAppliesToSet(t, n, 3))).toEqual([false, false, true]);
        expect(techniqueAppliesToSet(t, 1, 1)).toBe(true);
    });
    it("uma série específica, pelo número", () => {
        const t = tech(1, "estrutura", "set", 2);
        expect([1, 2, 3].map((n) => techniqueAppliesToSet(t, n, 3))).toEqual([false, true, false]);
        expect(techniqueAppliesToSet(tech(1, "estrutura", "set", null), 1, 3)).toBe(false);
    });
});
describe("padrão de parâmetros da técnica", () => {
    it("Drop-Set nasce com 1 queda e 0s de pausa", () => {
        expect(techniqueParamDefaults("Drop-Set")).toEqual({ drops: 1, pauseSec: 0 });
        expect(withTechniqueParamDefaults({ name: "Drop-Set", params: {} }).params)
            .toEqual({ drops: 1, pauseSec: 0 });
    });
    it("mantém os padrões das outras estruturais com quedas", () => {
        expect(withTechniqueParamDefaults({ name: "Rest-Pause", params: {} }).params)
            .toEqual({ drops: 2, pauseSec: 15 });
        expect(withTechniqueParamDefaults({ name: "Rest-Pause 10s", params: {} }).params)
            .toEqual({ drops: 2, pauseSec: 10 });
        expect(withTechniqueParamDefaults({ name: "1 Rest", params: {} }).params)
            .toEqual({ drops: 1, pauseSec: 15 });
    });
    it("não sobrescreve valor ajustado, inclusive zero, e completa só o que falta", () => {
        expect(withTechniqueParamDefaults({ name: "Drop-Set", params: { drops: 3, pauseSec: 20 } }).params)
            .toEqual({ drops: 3, pauseSec: 20 });
        expect(withTechniqueParamDefaults({ name: "Drop-Set", params: { drops: 0 } }).params)
            .toEqual({ drops: 0, pauseSec: 0 });
        expect(withTechniqueParamDefaults({ name: "Drop-Set", params: { drops: null, pauseSec: null } }).params)
            .toEqual({ drops: 1, pauseSec: 0 });
    });
    it("técnica sem padrão de quedas fica como está", () => {
        const t = { name: "Contração de Pico", params: { holdSec: 3 } };
        expect(techniqueParamDefaults(t.name)).toBeNull();
        expect(withTechniqueParamDefaults(t)).toBe(t);
    });
});
describe("padrão de Cluster e Tensão Progressiva", () => {
    it("Cluster nasce com blocos de 3 e 10s entre blocos", () => {
        expect(techniqueParamDefaults("Cluster")).toEqual({ blockReps: 3, blockRestSec: 10 });
        expect(withTechniqueParamDefaults({ name: "Cluster", params: {} }).params)
            .toEqual({ blockReps: 3, blockRestSec: 10 });
    });
    it("Tensão Progressiva nasce com 1s por degrau, sem degrau prescrito", () => {
        expect(techniqueParamDefaults("Tensão Progressiva")).toEqual({ ladderStepSec: 1 });
        expect(techniqueParamDefaults("tensao progressiva")).toEqual({ ladderStepSec: 1 });
        expect(withTechniqueParamDefaults({ name: "Tensão Progressiva", params: {} }).params)
            .toEqual({ ladderStepSec: 1 });
    });
    it("completa só o que falta, sem sobrescrever o ajustado", () => {
        expect(withTechniqueParamDefaults({ name: "Cluster", params: { blockReps: 5 } }).params)
            .toEqual({ blockReps: 5, blockRestSec: 10 });
        expect(withTechniqueParamDefaults({ name: "Cluster", params: { blockReps: 0, blockRestSec: 0 } }).params)
            .toEqual({ blockReps: 0, blockRestSec: 0 });
        expect(withTechniqueParamDefaults({ name: "Cluster", params: { blockReps: null, blockRestSec: "10" } }).params)
            .toEqual({ blockReps: 3, blockRestSec: 10 });
        expect(withTechniqueParamDefaults({ name: "Tensão Progressiva", params: { ladderSteps: 6 } }).params)
            .toEqual({ ladderSteps: 6, ladderStepSec: 1 });
        expect(withTechniqueParamDefaults({ name: "Tensão Progressiva", params: { ladderStepSec: 2 } }).params)
            .toEqual({ ladderStepSec: 2 });
    });
});
describe("campos do registro por técnica combinada", () => {
    let nextId = 100;
    const named = (name, params = {}, scope = "exercise", setIndex = null) => ({
        techniqueId: nextId++, name, kind: "estrutura", scope, setIndex, params,
    });
    it("sem técnica, nenhum campo próprio", () => {
        expect(techniqueRecordFields([])).toEqual({ drops: null, otherSide: false, ladder: null, cluster: null });
        expect(techniqueRecordFields([named("Contração de Pico", { holdSec: 3 })])).toEqual({ drops: null, otherSide: false, ladder: null, cluster: null });
    });
    it("quedas vêm da técnica com drops nos parâmetros, com escopo dela", () => {
        const fields = techniqueRecordFields([
            named("Drop-Set", { drops: 2, pauseSec: 0 }, "last_set"),
        ]);
        expect(fields.drops).toEqual({ count: 2, pauseSec: 0, scope: "last_set", setIndex: null });
        expect(fields.otherSide).toBe(false);
        expect(fields.ladder).toBeNull();
        expect(fields.cluster).toBeNull();
    });
    it("combinada não perde campo: No-Stop dá outro lado e Rest-Pause, as quedas", () => {
        const fields = techniqueRecordFields([
            named("No-Stop"),
            named("Rest-Pause", { drops: 2, pauseSec: 15 }, "set", 2),
        ]);
        expect(fields.otherSide).toBe(true);
        expect(fields.drops).toEqual({ count: 2, pauseSec: 15, scope: "set", setIndex: 2 });
    });
    it("params vazio completa o padrão da técnica de quedas", () => {
        expect(techniqueRecordFields([named("Drop-Set")]).drops).toEqual({ count: 1, pauseSec: 0, scope: "exercise", setIndex: null });
        expect(techniqueRecordFields([named("1 Rest", { drops: 3 })]).drops).toEqual({ count: 3, pauseSec: 15, scope: "exercise", setIndex: null });
        // Técnica qualquer com drops nos parâmetros também abre quedas.
        expect(techniqueRecordFields([named("Outra", { drops: 2 })]).drops).toEqual({ count: 2, pauseSec: 0, scope: "exercise", setIndex: null });
    });
    it("drops zerado ou inválido não abre quedas", () => {
        expect(techniqueRecordFields([named("Drop-Set", { drops: 0, pauseSec: 0 })]).drops)
            .toBeNull();
        expect(techniqueRecordFields([named("Outra", { drops: "2" })]).drops).toBeNull();
    });
    it("No-Stop reconhece variações de nome", () => {
        expect(techniqueRecordFields([named("No-Stop")]).otherSide).toBe(true);
        expect(techniqueRecordFields([named("no stop")]).otherSide).toBe(true);
        expect(techniqueRecordFields([named("NoStop")]).otherSide).toBe(true);
        expect(techniqueRecordFields([named("No-Stopper")]).otherSide).toBe(false);
    });
    it("Tensão Progressiva abre a escada com degrau prescrito e s/degrau", () => {
        expect(techniqueRecordFields([
            named("Tensão Progressiva", { ladderSteps: 6, ladderStepSec: 2 }),
        ]).ladder).toEqual({ prescribedStep: 6, stepSec: 2 });
        // Sem prescrição: escada livre (0) e 1s por degrau.
        expect(techniqueRecordFields([named("Tensão Progressiva")]).ladder)
            .toEqual({ prescribedStep: 0, stepSec: 1 });
        expect(techniqueRecordFields([
            named("tensao progressiva", { ladderSteps: "6", ladderStepSec: null }),
        ]).ladder).toEqual({ prescribedStep: 0, stepSec: 1 });
    });
    it("Cluster abre blocos com padrão 3 reps e 10s, com escopo dele", () => {
        expect(techniqueRecordFields([
            named("Cluster", { blockReps: 4, blockRestSec: 20 }, "set", 3),
        ]).cluster).toEqual({ blockReps: 4, blockRestSec: 20, scope: "set", setIndex: 3 });
        expect(techniqueRecordFields([named("Cluster")]).cluster).toEqual({ blockReps: 3, blockRestSec: 10, scope: "exercise", setIndex: null });
        expect(techniqueRecordFields([
            named("Cluster", { blockReps: null, blockRestSec: "10" }),
        ]).cluster).toEqual({ blockReps: 3, blockRestSec: 10, scope: "exercise", setIndex: null });
    });
    it("todas combinadas: cada campo vem da sua técnica", () => {
        const fields = techniqueRecordFields([
            named("No-Stop"),
            named("Drop-Set", { drops: 1, pauseSec: 0 }, "last_set"),
            named("Tensão Progressiva", { ladderSteps: 5 }),
            named("Cluster", { blockReps: 3, blockRestSec: 10 }),
        ]);
        expect(fields).toEqual({
            drops: { count: 1, pauseSec: 0, scope: "last_set", setIndex: null },
            otherSide: true,
            ladder: { prescribedStep: 5, stepSec: 1 },
            cluster: { blockReps: 3, blockRestSec: 10, scope: "exercise", setIndex: null },
        });
    });
});
