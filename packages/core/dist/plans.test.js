import { describe, expect, it } from "vitest";
import { groupSize, planWarnings, prescriptionLabel, renumberWeeks, restLabel, techniqueAppliesToSet, techniqueParamDefaults, withTechniqueParamDefaults, validateGroup, validatePrescription, validateTechniques, } from "./plans.js";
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
