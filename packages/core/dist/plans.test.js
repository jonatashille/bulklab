import { describe, expect, it } from "vitest";
import { canStartPlan, dayFocusLabel, groupSize, isModelPlan, isPlanNameTaken, normalizePlanName, orderPlansActiveFirst, parseWeeksOpenPreference, canDeletePlan, canEditPlan, canPublishAsModel, canToggleModelVisibility, canViewPlan, isGlobalModel, modelAuthorLabel, planHasTraining, planListSection, weekdayLabel, suggestModelName, suggestUniquePlanName, planWarnings, prescriptionLabel, renumberWeeks, restLabel, techniqueAppliesToSet, techniqueParamDefaults, techniqueRecordFields, techniqueTagLabel, weeksOpenPreferenceValue, withTechniqueParamDefaults, validateGroup, validatePrescription, validateTechniques, } from "./plans.js";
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
describe("etiqueta curta da técnica com escopo", () => {
    const named = (name, params = {}, scope = "exercise", setIndex = null) => ({
        techniqueId: 1, name, kind: "estrutura", scope, setIndex, params,
    });
    it("drop-set: quedas, pausa e escopo, com padrão completado", () => {
        expect(techniqueTagLabel(named("Drop-Set", {}, "last_set")))
            .toBe("Drop-Set · 1 queda · sem pausa · só a última série");
        expect(techniqueTagLabel(named("Rest-Pause", { drops: 2, pauseSec: 15 })))
            .toBe("Rest-Pause · 2 quedas · pausa 15s · exercício inteiro");
        expect(techniqueTagLabel(named("Drop-Set", { drops: 0, pauseSec: 0 })))
            .toBe("Drop-Set · exercício inteiro");
    });
    it("cluster, escada, pico e no-stop ganham o detalhe deles", () => {
        expect(techniqueTagLabel(named("Cluster")))
            .toBe("Cluster · blocos de 3 reps · 10s entre blocos · exercício inteiro");
        expect(techniqueTagLabel(named("Tensão Progressiva", { ladderSteps: 4 })))
            .toBe("Tensão Progressiva · escada até o degrau 4 · 1s por degrau · exercício inteiro");
        expect(techniqueTagLabel(named("Tensão Progressiva", { ladderSteps: 0, ladderStepSec: 2 })))
            .toBe("Tensão Progressiva · escada livre · 2s por degrau · exercício inteiro");
        expect(techniqueTagLabel(named("Contração de Pico", { holdSec: 3 })))
            .toBe("Contração de Pico · segurar 3s no pico · exercício inteiro");
        expect(techniqueTagLabel(named("Contração de Pico", { holdSec: 0 })))
            .toBe("Contração de Pico · exercício inteiro");
        expect(techniqueTagLabel(named("No-Stop")))
            .toBe("No-Stop · alterna os lados · exercício inteiro");
    });
    it("escopo de uma série mostra o número dela", () => {
        expect(techniqueTagLabel(named("Cluster", {}, "set", 2)))
            .toContain("· série 2");
        expect(techniqueTagLabel(named("Cluster", {}, "set", null)))
            .toContain("· uma série");
    });
});
describe("foco do dia derivado dos grupos musculares", () => {
    it("foco muscular de verdade permanece", () => {
        expect(dayFocusLabel("Tríceps, costas e lombar", ["Peitoral"]))
            .toBe("Tríceps, costas e lombar");
    });
    it("foco que só repete o dia vira os grupos, sem repetir", () => {
        expect(dayFocusLabel("Terça-feira na planilha original", ["Peitoral", "Ombro", "Peitoral", "Abdômen", null, " ", undefined]))
            .toBe("Peitoral, Ombro e Abdômen");
        expect(dayFocusLabel("Segunda-feira", ["Bíceps", "Tríceps"]))
            .toBe("Bíceps e Tríceps");
        expect(dayFocusLabel("", ["Peitoral"])).toBe("Peitoral");
        expect(dayFocusLabel(null, [])).toBe("");
        expect(dayFocusLabel(undefined, [null])).toBe("");
    });
});
describe("preferência da grade de semanas", () => {
    it("só 'open' abre; primeira vez nasce recolhida", () => {
        expect(parseWeeksOpenPreference("open")).toBe(true);
        expect(parseWeeksOpenPreference("closed")).toBe(false);
        expect(parseWeeksOpenPreference(null)).toBe(false);
        expect(parseWeeksOpenPreference("qualquer")).toBe(false);
        expect(weeksOpenPreferenceValue(true)).toBe("open");
        expect(weeksOpenPreferenceValue(false)).toBe("closed");
    });
});
describe("planilha em uso primeiro na lista", () => {
    const plans = [{ id: "a" }, { id: "b" }, { id: "c" }];
    it("ativa sobe para o primeiro lugar, resto na ordem", () => {
        expect(orderPlansActiveFirst(plans, "c").map((p) => p.id)).toEqual(["c", "a", "b"]);
        expect(orderPlansActiveFirst(plans, "a").map((p) => p.id)).toEqual(["a", "b", "c"]);
    });
    it("sem ativa ou fora da lista, ordem não muda e não muta a original", () => {
        expect(orderPlansActiveFirst(plans, null).map((p) => p.id)).toEqual(["a", "b", "c"]);
        expect(orderPlansActiveFirst(plans, "z").map((p) => p.id)).toEqual(["a", "b", "c"]);
        orderPlansActiveFirst(plans, "c");
        expect(plans.map((p) => p.id)).toEqual(["a", "b", "c"]);
    });
});
describe("gestão de planilhas: nome único", () => {
    it("normaliza pontas, espaços, caixa e acentos", () => {
        expect(normalizePlanName("  Protocol   Black ")).toBe("protocol black");
        expect(normalizePlanName("Prótocol Black")).toBe("protocol black");
        expect(normalizePlanName("TENSÃO\tProgressiva")).toBe("tensao progressiva");
        expect(normalizePlanName("   ")).toBe("");
    });
    it("nome tomado compara normalizado contra as outras planilhas", () => {
        const existing = ["Protocol Black", "Treino de Pernas"];
        expect(isPlanNameTaken("protocol  black", existing)).toBe(true);
        expect(isPlanNameTaken(" Prótocol Black ", existing)).toBe(true);
        expect(isPlanNameTaken("Protocol Black 2", existing)).toBe(false);
        expect(isPlanNameTaken("Nova", [])).toBe(false);
        expect(isPlanNameTaken("", [""])).toBe(true);
        expect(isPlanNameTaken("", existing)).toBe(false);
    });
    it("sugestão livre é o desejado limpo; tomado ganha sufixo 2, 3…", () => {
        expect(suggestUniquePlanName("  Minha   Planilha ", ["Outra"]))
            .toBe("Minha Planilha");
        expect(suggestUniquePlanName("Protocol Black", ["protocol black"]))
            .toBe("Protocol Black 2");
        expect(suggestUniquePlanName("Protocol Black", ["Protocol Black", "Protocol Black 2", "prótocol black 3"]))
            .toBe("Protocol Black 4");
        // Sufixo pula só o que está tomado, sem renumerar o desejado.
        expect(suggestUniquePlanName("Protocol Black 2", ["Protocol Black", "Protocol Black 2"]))
            .toBe("Protocol Black 2 2");
    });
    it("desejado vazio sugere nome utilizável, com sufixo se preciso", () => {
        expect(suggestUniquePlanName("", [])).toBe("Planilha");
        expect(suggestUniquePlanName("   ", ["planilha"])).toBe("Planilha 2");
    });
});
describe("gestão de planilhas: modelo não inicia, própria sim", () => {
    it("isModelPlan separa modelo de própria", () => {
        expect(isModelPlan({ kind: "model" })).toBe(true);
        expect(isModelPlan({ kind: "own" })).toBe(false);
    });
    it("só própria, disponível e não arquivada pode iniciar", () => {
        expect(canStartPlan({ kind: "own", availability: "available", archivedAt: null }))
            .toBe(true);
        expect(canStartPlan({ kind: "own", availability: "available" })).toBe(true);
        expect(canStartPlan({ kind: "model", availability: "available", archivedAt: null }))
            .toBe(false);
        expect(canStartPlan({ kind: "own", availability: "unavailable", archivedAt: null }))
            .toBe(false);
        expect(canStartPlan({
            kind: "own", availability: "available",
            archivedAt: "2026-12-28T12:00:00Z",
        })).toBe(false);
        expect(canStartPlan({
            kind: "model", availability: "unavailable",
            archivedAt: "2026-12-28T12:00:00Z",
        })).toBe(false);
    });
});
describe("planListSection", () => {
    it("planilha com treino nunca some de Minhas, mesmo modelo/arquivada", () => {
        expect(planListSection({ kind: "model", archivedAt: null }, true)).toBe("own");
        expect(planListSection({ kind: "own", archivedAt: "2026-12-28" }, true)).toBe("own");
        expect(planListSection({ kind: "model", archivedAt: "2026-12-28" }, true)).toBe("own");
    });
    it("sem treino, vale o tipo", () => {
        expect(planListSection({ kind: "model", archivedAt: null }, false)).toBe("my-model");
        expect(planListSection({ kind: "own", archivedAt: "2026-12-28" }, false)).toBe("archived");
        expect(planListSection({ kind: "own", archivedAt: null }, false)).toBe("own");
    });
});
describe("planHasTraining", () => {
    it("execução pausada zerada não é treino (modelo em branco)", () => {
        expect(planHasTraining([{ status: "paused", recordCount: 0 }])).toBe(false);
        expect(planHasTraining([{ status: "archived", recordCount: 0 }])).toBe(false);
        expect(planHasTraining([])).toBe(false);
    });
    it("registro ou execução ativa/concluída é treino", () => {
        expect(planHasTraining([{ status: "paused", recordCount: 15 }])).toBe(true);
        expect(planHasTraining([{ status: "active", recordCount: 0 }])).toBe(true);
        expect(planHasTraining([{ status: "completed", recordCount: 0 }])).toBe(true);
    });
});
describe("weekdayLabel", () => {
    it("dia da semana bate com a data real do registro", () => {
        // 27/12/2026 é domingo e 28/12/2026 é segunda-feira
        // (America/Sao_Paulo): o rótulo vem da data, não da planilha.
        expect(weekdayLabel("2026-12-27")).toBe("Domingo");
        expect(weekdayLabel("2026-12-28")).toBe("Segunda-feira");
        expect(weekdayLabel("2027-01-01")).toBe("Sexta-feira");
    });
});
describe("canDeletePlan", () => {
    it("própria sem execução em uso pode excluir, mesmo com histórico", () => {
        expect(canDeletePlan({ kind: "own", deletedAt: null }, false)).toBe(true);
    });
    it("já excluída e em uso não excluem; modelo do dono exclui", () => {
        expect(canDeletePlan({ kind: "model", deletedAt: null }, false)).toBe(true);
        expect(canDeletePlan({ kind: "own", deletedAt: "2026-12-28" }, false)).toBe(false);
        expect(canDeletePlan({ kind: "own", deletedAt: null }, true)).toBe(false);
    });
    it("excluída some das listas mesmo com treino", () => {
        expect(planListSection({ kind: "own", archivedAt: null, deletedAt: "2026-12-28" }, true)).toBe("hidden");
    });
});
describe("modelo pessoal × global", () => {
    const mine = { ownerId: "eu" };
    const theirs = { ownerId: "amigo" };
    it("global é só modelo com visibilidade global", () => {
        expect(isGlobalModel({ kind: "model", visibility: "global" })).toBe(true);
        expect(isGlobalModel({ kind: "model", visibility: "personal" })).toBe(false);
        expect(isGlobalModel({ kind: "model", visibility: null })).toBe(false);
        expect(isGlobalModel({ kind: "own", visibility: "global" })).toBe(false);
    });
    it("outra pessoa só vê modelo global vivo; dono vê tudo dele", () => {
        const global = { kind: "model", visibility: "global", ...theirs };
        expect(canViewPlan(global, "eu")).toBe(true);
        expect(canViewPlan({ ...global, visibility: "personal" }, "eu")).toBe(false);
        expect(canViewPlan({ kind: "own", visibility: "personal", ...theirs }, "eu")).toBe(false);
        expect(canViewPlan({ ...global, archivedAt: "2026-12-29" }, "eu")).toBe(false);
        expect(canViewPlan({ ...global, deletedAt: "2026-12-29" }, "eu")).toBe(false);
        expect(canViewPlan({ kind: "own", visibility: "personal", ...mine }, "eu")).toBe(true);
        expect(canViewPlan({ kind: "model", visibility: "personal" }, "eu")).toBe(true);
    });
    it("só o dono edita, inclusive o próprio modelo", () => {
        expect(canEditPlan({ kind: "model", ...mine }, "eu")).toBe(true);
        expect(canEditPlan({ kind: "own", ...mine }, "eu")).toBe(true);
        expect(canEditPlan({ kind: "model", ...theirs }, "eu")).toBe(false);
        expect(canEditPlan({ kind: "model", archivedAt: "2026-12-29", ...mine }, "eu")).toBe(false);
        expect(canEditPlan({ kind: "model", deletedAt: "2026-12-29", ...mine }, "eu")).toBe(false);
    });
    it("só o dono alterna o global e publica a própria como modelo", () => {
        expect(canToggleModelVisibility({ kind: "model", ...mine }, "eu")).toBe(true);
        expect(canToggleModelVisibility({ kind: "model", ...theirs }, "eu")).toBe(false);
        expect(canToggleModelVisibility({ kind: "own", ...mine }, "eu")).toBe(false);
        expect(canToggleModelVisibility({ kind: "model", deletedAt: "2026-12-29", ...mine }, "eu")).toBe(false);
        expect(canPublishAsModel({ kind: "own", ...mine }, "eu")).toBe(true);
        expect(canPublishAsModel({ kind: "own", ...theirs }, "eu")).toBe(false);
        expect(canPublishAsModel({ kind: "model", ...mine }, "eu")).toBe(false);
        expect(canPublishAsModel({ kind: "own", deletedAt: "2026-12-29", ...mine }, "eu")).toBe(false);
    });
    it("assinatura só no global, com o nome limpo", () => {
        expect(modelAuthorLabel({
            kind: "model", visibility: "global", authorName: "  Jonatas   Hille ",
        })).toBe("por Jonatas Hille");
        expect(modelAuthorLabel({
            kind: "model", visibility: "personal", authorName: "Jonatas Hille",
        })).toBeNull();
        expect(modelAuthorLabel({
            kind: "model", visibility: "global", authorName: "  ",
        })).toBeNull();
        expect(modelAuthorLabel({ kind: "model", visibility: "global" })).toBeNull();
    });
    it("nome ao publicar ganha (modelo) e foge de duplicado do dono", () => {
        expect(suggestModelName("Protocol Black - Jonatas", [])).toBe("Protocol Black - Jonatas (modelo)");
        expect(suggestModelName("Base", ["Base (modelo)"])).toBe("Base (modelo) 2");
        expect(suggestModelName("  ", [])).toBe("Planilha (modelo)");
    });
    it("seções: meus modelos, globais de outros, pessoal de outro some", () => {
        expect(planListSection({ kind: "model", visibility: "personal", ...mine }, false, "eu")).toBe("my-model");
        expect(planListSection({ kind: "model", visibility: "global", ...mine }, false, "eu")).toBe("my-model");
        expect(planListSection({ kind: "model", visibility: "global", ...theirs }, false, "eu")).toBe("global-model");
        expect(planListSection({ kind: "model", visibility: "personal", ...theirs }, false, "eu")).toBe("hidden");
        expect(planListSection({ kind: "own", visibility: "personal", ...theirs }, true, "eu")).toBe("hidden");
    });
    it("excluir modelo é do dono; de outro, nunca", () => {
        expect(canDeletePlan({ kind: "model", ...mine }, false, "eu")).toBe(true);
        expect(canDeletePlan({ kind: "model", ...theirs }, false, "eu")).toBe(false);
    });
});
