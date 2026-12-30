import { describe, expect, it } from "vitest";
import { addDays, applySyncOps, applyTechniqueStructure, chooseActiveExecution, cleanSets, clusterReading, copyPreviousSeries, canAddExtraExercise, celebrationLevel, countedSets, displayDayKey, dayAutoCompletes, dequeueOp, enqueueOp, ensureOtherSidePerSet, extraExerciseReopensDay, toggleExtraTechnique, initialSets, initialTrainingDay, orderSyncOps, resolveTrainingExecution, isExecutionFinished, isRecordComplete, isRecordConcluded, isWeekClosed, isWeekUnlocked, ladderMetric, ladderShownSteps, ladderTotal, lastRecordFor, maxLoad, nextOp, openWeek, personalRecord, plannedDate, pushWeek, recordSaveStatus, syncErrorMessage, syncOpDependsOn, seriesNumberForRow, setDividerAfter, sortExecutionDays, setsReps, setsVolume, skipWeek, swapDays, trainingFocusTarget, techniqueAppliesToRow, techniqueComboKey, weekSummary, } from "./execution.js";
const day = (id, weekNumber, status, planned = "2026-12-28") => ({ id, weekNumber, dayKey: "seg", plannedDate: planned, status });
const set = (partial) => ({ kind: "normal", reps: null, loadKg: null, drops: [], ...partial });
describe("datas planejadas", () => {
    it("semana 1 cai nos dias da semana a partir do início", () => {
        // 2026-12-27 é domingo.
        expect(plannedDate("2026-12-27", 1, "dom")).toBe("2026-12-27");
        expect(plannedDate("2026-12-27", 1, "seg")).toBe("2026-12-28");
        expect(plannedDate("2026-12-27", 1, "sex")).toBe("2027-01-01");
        expect(plannedDate("2026-12-27", 2, "dom")).toBe("2027-01-03");
        expect(plannedDate("2026-12-30", 1, "seg")).toBe("2027-01-04");
    });
    it("addDays atravessa mês e ano", () => {
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    });
});
describe("semana aberta e bloqueio", () => {
    const days = [day("a", 1, "completed"), day("b", 1, "pending"), day("c", 2, "pending")];
    it("semana aberta é a primeira com pendente", () => {
        expect(openWeek(days)).toBe(1);
        expect(isWeekUnlocked(days, 1)).toBe(true);
        expect(isWeekUnlocked(days, 2)).toBe(false);
        expect(isWeekClosed(days, 1)).toBe(false);
    });
    it("fechar a semana libera a seguinte", () => {
        const closed = [day("a", 1, "completed"), day("b", 1, "skipped"), day("c", 2, "pending")];
        expect(openWeek(closed)).toBe(2);
        expect(isWeekUnlocked(closed, 2)).toBe(true);
        expect(isWeekClosed(closed, 1)).toBe(true);
        expect(isWeekClosed(closed, 3)).toBe(false);
        expect(isExecutionFinished(closed)).toBe(false);
    });
    it("tudo encerrado conclui a execução", () => {
        const done = [day("a", 1, "completed"), day("b", 2, "incomplete")];
        expect(openWeek(done)).toBeNull();
        expect(isWeekUnlocked(done, 2)).toBe(true);
        expect(isExecutionFinished(done)).toBe(true);
        expect(isExecutionFinished([])).toBe(false);
    });
});
describe("dia inicial ao abrir o app", () => {
    const days = [
        day("a", 1, "completed", "2026-12-28"),
        day("b", 1, "pending", "2026-12-29"),
        day("c", 1, "pending", "2026-12-30"),
        day("d", 2, "pending", "2027-01-04"),
    ];
    it("abre no treino planejado para hoje", () => {
        expect(initialTrainingDay(days, "2026-12-29")?.id).toBe("b");
    });
    it("hoje já encerrado ou sem treino: próximo pendente da semana aberta", () => {
        expect(initialTrainingDay(days, "2026-12-28")?.id).toBe("b");
        const gap = [day("a", 1, "pending", "2026-12-28"), day("c", 1, "pending", "2026-12-30")];
        expect(initialTrainingDay(gap, "2026-12-29")?.id).toBe("c");
    });
    it("pendentes atrasados: abre no primeiro pendente", () => {
        expect(initialTrainingDay(days, "2027-01-02")?.id).toBe("b");
    });
    it("sem pendente, null", () => {
        expect(initialTrainingDay([day("a", 1, "completed")], "2026-12-28")).toBeNull();
        expect(initialTrainingDay([], "2026-12-28")).toBeNull();
    });
});
describe("foco no card Agora", () => {
    it("chegada e volta da folha focam o exercício atual", () => {
        expect(trainingFocusTarget("arrival", "pending", "item-3"))
            .toEqual({ kind: "current", itemId: "item-3" });
        expect(trainingFocusTarget("editor-saved", "pending", "item-4"))
            .toEqual({ kind: "current", itemId: "item-4" });
    });
    it("dia encerrado ou sem Agora fica no topo do dia", () => {
        for (const status of ["completed", "skipped", "incomplete", null]) {
            expect(trainingFocusTarget("arrival", status, "item-3"))
                .toEqual({ kind: "top" });
        }
        expect(trainingFocusTarget("editor-saved", "pending", null))
            .toEqual({ kind: "top" });
    });
    it("navegação manual e atualização de dados não puxam a tela", () => {
        expect(trainingFocusTarget("manual", "pending", "item-3")).toBeNull();
        expect(trainingFocusTarget("data-refresh", "pending", "item-3"))
            .toBeNull();
    });
});
describe("pular, empurrar e trocar dias", () => {
    it("pular mexe só nos pendentes da semana", () => {
        const days = [day("a", 1, "completed"), day("b", 1, "pending"), day("c", 2, "pending")];
        const out = skipWeek(days, 1);
        expect(out.map((d) => d.status)).toEqual(["completed", "skipped", "pending"]);
    });
    it("empurrar atrasa pendentes da semana e das seguintes, sem pular", () => {
        const days = [
            day("a", 1, "completed", "2026-12-28"),
            day("b", 1, "pending", "2026-12-29"),
            day("c", 2, "pending", "2027-01-04"),
        ];
        const out = pushWeek(days, 1);
        expect(out.map((d) => d.plannedDate)).toEqual(["2026-12-28", "2027-01-05", "2027-01-11"]);
        expect(out.map((d) => d.status)).toEqual(["completed", "pending", "pending"]);
        expect(out[1].weekNumber).toBe(1);
    });
    it("troca de dias troca as datas planejadas", () => {
        const days = [day("a", 1, "pending", "2026-12-28"), day("b", 1, "pending", "2026-12-29"), day("c", 1, "pending", "2026-12-30")];
        const out = swapDays(days, "a", "b");
        expect(out[0].plannedDate).toBe("2026-12-29");
        expect(out[1].plannedDate).toBe("2026-12-28");
        expect(out[2].plannedDate).toBe("2026-12-30");
        expect(swapDays(days, "a", "a")).toBe(days);
        expect(swapDays(days, "a", "zzz")).toBe(days);
    });
});
describe("ordem de exibição com troca de dias", () => {
    // Semana de 20/12/2026 (domingo) com troca seg↔ter e qui↔sex:
    // segunda cai o treino de terça, terça o de segunda, quinta o de
    // sexta e sexta o de quinta (caso real de 29/12/2026).
    const swapped = [
        { id: "sex", weekNumber: 1, dayKey: "sex", plannedDate: "2026-12-24", status: "completed" },
        { id: "ter", weekNumber: 1, dayKey: "ter", plannedDate: "2026-12-21", status: "completed" },
        { id: "dom", weekNumber: 1, dayKey: "dom", plannedDate: "2026-12-20", status: "completed" },
        { id: "qui", weekNumber: 1, dayKey: "qui", plannedDate: "2026-12-25", status: "skipped" },
        { id: "seg", weekNumber: 1, dayKey: "seg", plannedDate: "2026-12-22", status: "completed" },
        { id: "qua", weekNumber: 1, dayKey: "qua", plannedDate: "2026-12-23", status: "completed" },
        { id: "s2-ter", weekNumber: 2, dayKey: "ter", plannedDate: "2026-12-28", status: "completed" },
        { id: "s2-seg", weekNumber: 2, dayKey: "seg", plannedDate: "2026-12-29", status: "pending" },
    ];
    it("rótulo exibido é o dia da semana da data planejada, não o da planilha", () => {
        expect(displayDayKey(swapped[1])).toBe("seg");
        expect(displayDayKey(swapped[4])).toBe("ter");
        expect(displayDayKey(swapped[0])).toBe("qui");
        expect(displayDayKey(swapped[3])).toBe("sex");
        expect(displayDayKey(swapped[2])).toBe("dom");
    });
    it("fileira sai Dom, Seg, Ter, Qua, Qui, Sex com o treino trocado em cada dia", () => {
        const out = sortExecutionDays(swapped);
        expect(out.map((d) => displayDayKey(d))).toEqual(["dom", "seg", "ter", "qua", "qui", "sex", "seg", "ter"]);
        // O treino em cada posição continua sendo o trocado.
        expect(out.map((d) => d.id)).toEqual(["dom", "ter", "seg", "qua", "sex", "qui", "s2-ter", "s2-seg"]);
        expect(swapped[0].id).toBe("sex"); // não muta a entrada
    });
    it("sem troca, ordem é a da semana; desempate por data e id", () => {
        const days = [
            { id: "b", weekNumber: 1, dayKey: "seg", plannedDate: "2026-12-28", status: "pending" },
            { id: "a", weekNumber: 1, dayKey: "seg", plannedDate: "2026-12-28", status: "pending" },
            { id: "c", weekNumber: 1, dayKey: "dom", plannedDate: "2026-12-27", status: "pending" },
        ];
        expect(sortExecutionDays(days).map((d) => d.id)).toEqual(["c", "a", "b"]);
        expect(sortExecutionDays([])).toEqual([]);
    });
});
describe("volume, séries e carga máxima", () => {
    const sets = [
        set({ kind: "warmup", reps: 10, loadKg: 20 }),
        set({ reps: 8, loadKg: 100, drops: [{ reps: 6, loadKg: 80, pauseSec: 0 }] }),
        set({ kind: "other_side", reps: 8, loadKg: 100 }),
        set({ kind: "extra", reps: 5, loadKg: 60 }),
        set({ reps: 12, loadKg: null }), // peso corporal
        set({ reps: null, loadKg: 50 }),
    ];
    it("volume soma válidas com drops, outro lado e extras; fora aquecimento e peso corporal", () => {
        expect(setsVolume(sets)).toBe(8 * 100 + 6 * 80 + 8 * 100 + 5 * 60);
    });
    it("séries contadas excluem aquecimento e em branco", () => {
        expect(countedSets(sets)).toBe(4);
    });
    it("reps feitas somam válidas com drops, outro lado, extras e peso corporal; fora aquecimento", () => {
        expect(setsReps(sets)).toBe(8 + 6 + 8 + 5 + 12);
        expect(setsReps([])).toBe(0);
        expect(setsReps([set({ kind: "warmup", reps: 10 })])).toBe(0);
        expect(setsReps([set({ reps: 5, drops: [{ reps: null, loadKg: 10, pauseSec: 0 }] })])).toBe(5);
    });
    it("carga máxima ignora aquecimento", () => {
        expect(maxLoad(sets)).toBe(100);
        expect(maxLoad([set({ reps: 10, loadKg: null })])).toBeNull();
        expect(maxLoad([])).toBeNull();
    });
});
describe("combinação exata de técnicas", () => {
    it("chave ordena e deduplica", () => {
        expect(techniqueComboKey([3, 1, 3])).toBe("1+3");
        expect(techniqueComboKey([])).toBe("");
    });
    const records = [
        { exerciseId: 1, techniqueIds: [2], recordedOn: "2026-12-20", sets: [set({ reps: 8, loadKg: 90 })] },
        { exerciseId: 1, techniqueIds: [2], recordedOn: "2026-12-24", sets: [set({ reps: 8, loadKg: 95 })] },
        { exerciseId: 1, techniqueIds: [], recordedOn: "2026-12-25", sets: [set({ reps: 8, loadKg: 120 })] },
        { exerciseId: 2, techniqueIds: [2], recordedOn: "2026-12-26", sets: [set({ reps: 8, loadKg: 200 })] },
    ];
    it("última vez é da mesma combinação, mesmo de outra planilha", () => {
        expect(lastRecordFor(records, 1, [2])?.recordedOn).toBe("2026-12-24");
        expect(lastRecordFor(records, 1, [9])).toBeNull();
    });
    it("máxima é por combinação", () => {
        expect(personalRecord(records, 1, [2])).toBe(95);
        expect(personalRecord(records, 1, [])).toBe(120);
        expect(personalRecord(records, 3, [])).toBeNull();
    });
});
describe("séries iniciais e limpeza", () => {
    it("pré-preenche prescritas com quedas só onde a técnica vale", () => {
        const last = initialSets({ prescribedSets: 3, drops: 1, pauseSec: 0, scope: "last_set", setIndex: null });
        expect(last).toHaveLength(3);
        expect(last[0].drops).toHaveLength(0);
        expect(last[2].drops).toEqual([{ reps: null, loadKg: null, pauseSec: 0 }]);
        const all = initialSets({ prescribedSets: 2, drops: 2, pauseSec: 15, scope: "exercise", setIndex: null });
        expect(all.every((s) => s.drops.length === 2 && s.drops[0].pauseSec === 15)).toBe(true);
        const one = initialSets({ prescribedSets: 4, drops: 1, pauseSec: 10, scope: "set", setIndex: 2 });
        expect(one.map((s) => s.drops.length)).toEqual([0, 1, 0, 0]);
        expect(initialSets({ prescribedSets: null, drops: 0, pauseSec: 0, scope: null, setIndex: null })).toHaveLength(1);
    });
    it("outro lado nasce embaixo de cada série, com as quedas da série", () => {
        const sets = initialSets({
            prescribedSets: 3, drops: 1, pauseSec: 0, scope: "last_set", setIndex: null, otherSide: true,
        });
        expect(sets.map((x) => x.kind)).toEqual(["normal", "other_side", "normal", "other_side", "normal", "other_side"]);
        expect(sets[4].drops).toHaveLength(1); // série 3 com queda
        expect(sets[5].drops).toEqual([{ reps: null, loadKg: null, pauseSec: 0 }]); // outro lado da 3 também
        expect(sets[1].drops).toHaveLength(0);
    });
    it("registro antigo: outro lado único vai para a 1ª série e as demais ganham linha em branco", () => {
        const old = [
            set({ reps: 10, loadKg: 20 }), set({ reps: 9, loadKg: 20 }), set({ reps: 8, loadKg: 20 }),
            set({ kind: "other_side", reps: 10, loadKg: 20 }),
        ];
        const out = ensureOtherSidePerSet(old);
        expect(out.map((x) => x.kind)).toEqual(["normal", "other_side", "normal", "other_side", "normal", "other_side"]);
        expect(out[1]).toMatchObject({ reps: 10, loadKg: 20 }); // gravado preservado na série 1
        expect(out[3].reps).toBeNull();
        expect(out[5].reps).toBeNull();
        // Idempotente e sem perder outro lado além das séries.
        expect(ensureOtherSidePerSet(out)).toEqual(out);
        const extra = ensureOtherSidePerSet([
            set({ reps: 10, loadKg: 20 }),
            set({ kind: "other_side", reps: 10, loadKg: 20 }),
            set({ kind: "other_side", reps: 9, loadKg: 20 }),
        ]);
        expect(extra).toHaveLength(3);
        expect(extra[2]).toMatchObject({ kind: "other_side", reps: 9 });
        // Outro lado antigo sem queda ganha a queda prescrita da série.
        const withDrop = ensureOtherSidePerSet([
            set({ reps: 8, loadKg: 20, drops: [{ reps: 6, loadKg: 15, pauseSec: 0 }] }),
            set({ kind: "other_side", reps: 8, loadKg: 20 }),
        ]);
        expect(withDrop[1].drops).toEqual([{ reps: null, loadKg: null, pauseSec: 0 }]);
        // Aquecimento fica onde está; extra também ganha outro lado.
        const withExtra = ensureOtherSidePerSet([
            set({ kind: "warmup", reps: 10, loadKg: 10 }),
            set({ reps: 10, loadKg: 20 }),
            set({ kind: "extra", reps: 6, loadKg: 20 }),
        ]);
        expect(withExtra.map((x) => x.kind)).toEqual(["warmup", "normal", "other_side", "extra", "other_side"]);
    });
    it("divisor: descanso só entre séries, nunca entre um lado e o outro", () => {
        // Série → outro lado dela: sem descanso e sem linha.
        expect(setDividerAfter("normal", "other_side")).toBe("none");
        expect(setDividerAfter("extra", "other_side")).toBe("none");
        // Outro lado → próxima série: divisor com descanso.
        expect(setDividerAfter("other_side", "normal")).toBe("rest");
        expect(setDividerAfter("normal", "normal")).toBe("rest");
        expect(setDividerAfter("normal", "extra")).toBe("rest");
        expect(setDividerAfter("other_side", "extra")).toBe("rest");
        // Depois do aquecimento, só a linha divisória.
        expect(setDividerAfter("warmup", "normal")).toBe("plain");
        // Último bloco: nada embaixo.
        expect(setDividerAfter("normal", null)).toBe("none");
        expect(setDividerAfter("other_side", null)).toBe("none");
    });
    it("limpeza remove série prescrita não feita e queda em branco", () => {
        const cleaned = cleanSets([
            set({ reps: 8, loadKg: 100, drops: [{ reps: null, loadKg: null, pauseSec: 0 }] }),
            set({}),
            set({ reps: null, loadKg: null, drops: [{ reps: 6, loadKg: 80, pauseSec: 15 }] }),
        ]);
        expect(cleaned).toHaveLength(2);
        expect(cleaned[0].drops).toHaveLength(0);
        expect(cleaned[1].drops).toHaveLength(1);
    });
});
describe("fila offline", () => {
    const op = (id, rowId, kind = "upsert") => ({ id, table: "records", kind, row: { id: rowId }, queuedAt: 1 });
    it("upsert novo substitui o pendente do mesmo registro", () => {
        let queue = enqueueOp([], op("1", "a"));
        queue = enqueueOp(queue, op("2", "b"));
        queue = enqueueOp(queue, op("3", "a"));
        expect(queue.map((q) => q.id)).toEqual(["2", "3"]);
        expect(nextOp(queue)?.id).toBe("2");
        queue = dequeueOp(queue, "2");
        expect(nextOp(queue)?.id).toBe("3");
    });
    it("delete remove upsert pendente e entra na fila", () => {
        const queue = enqueueOp([op("1", "a")], op("2", "a", "delete"));
        expect(queue.map((q) => q.id)).toEqual(["2"]);
        expect(nextOp([])).toBeNull();
    });
    it("pendentes aplicados sobre o servidor não somem da tela ao recarregar", () => {
        // Incidente 29/12/2026: fila travada + recarregar = servidor
        // vencia e o registro não sincronizado sumia da tela.
        const server = [
            { id: "a", status: "pending" },
            { id: "c", status: "pending" },
        ];
        const queue = [
            { id: "1", table: "days", kind: "upsert",
                row: { id: "a", status: "completed" }, queuedAt: 1 },
            { id: "2", table: "records", kind: "upsert",
                row: { id: "r1", status: "done" }, queuedAt: 2 },
            { id: "3", table: "days", kind: "upsert",
                row: { id: "b", status: "pending" }, queuedAt: 3 },
            { id: "4", table: "days", kind: "delete",
                row: { id: "b" }, queuedAt: 4 },
        ];
        expect(applySyncOps("days", server, queue)).toEqual([
            { id: "a", status: "completed" },
            { id: "c", status: "pending" },
        ]);
        expect(applySyncOps("records", [], queue)).toEqual([
            { id: "r1", status: "done" },
        ]);
        expect(applySyncOps("days", server, [])).toEqual(server);
    });
});
describe("grade de semanas", () => {
    it("resumo: semana atual, restantes, término e estado de cada semana", () => {
        // Semana 1 fechada, 2 aberta, 3 futura com dias, 4 vazia na planilha.
        const days = [
            day("a", 1, "completed", "2026-12-28"),
            day("b", 2, "pending", "2027-01-04"),
            day("c", 3, "pending", "2027-01-11"),
        ];
        const summary = weekSummary(days, 4);
        expect(summary.total).toBe(4);
        expect(summary.current).toBe(2);
        expect(summary.remaining).toBe(2);
        expect(summary.cells.map((c) => c.state)).toEqual(["completed", "current", "future", "empty"]);
        // Termina na semana final (domingo a sábado), mesmo ela sendo vazia.
        expect(summary.endsOn).toEqual({ start: "2027-01-17", end: "2027-01-23" });
    });
    it("tudo fechado: está na última e não falta nenhuma", () => {
        const days = [day("a", 1, "completed", "2026-12-28"), day("b", 2, "skipped", "2027-01-04")];
        const summary = weekSummary(days, 2);
        expect(summary.current).toBe(2);
        expect(summary.remaining).toBe(0);
        expect(summary.cells.map((c) => c.state)).toEqual(["completed", "completed"]);
        expect(summary.endsOn).toEqual({ start: "2027-01-03", end: "2027-01-09" });
    });
    it("sem dias nem semanas: resumo vazio", () => {
        expect(weekSummary([], 0)).toEqual({ total: 0, current: 0, remaining: 0, endsOn: null, cells: [] });
    });
});
describe("copiar série anterior inteira", () => {
    it("copia os dois lados e as quedas da série anterior de uma vez", () => {
        const sets = [
            set({ kind: "warmup", reps: 10, loadKg: 10 }),
            set({ reps: 10, loadKg: 20, drops: [{ reps: 6, loadKg: 15, pauseSec: 0 }] }),
            set({ kind: "other_side", reps: 9, loadKg: 20, drops: [{ reps: 5, loadKg: 15, pauseSec: 0 }] }),
            set({ reps: null, loadKg: null, drops: [{ reps: null, loadKg: null, pauseSec: 0 }] }),
            set({ kind: "other_side", reps: null, loadKg: null, drops: [{ reps: null, loadKg: null, pauseSec: 0 }] }),
        ];
        // Tanto faz tocar a partir da série ou do outro lado dela.
        for (const target of [3, 4]) {
            const out = copyPreviousSeries(sets, target);
            expect(out[3]).toMatchObject({ reps: 10, loadKg: 20 });
            expect(out[3].drops).toEqual([{ reps: 6, loadKg: 15, pauseSec: 0 }]);
            expect(out[4]).toMatchObject({ reps: 9, loadKg: 20 });
            expect(out[4].drops).toEqual([{ reps: 5, loadKg: 15, pauseSec: 0 }]);
            expect(out[0]).toEqual(sets[0]); // aquecimento intacto
        }
    });
    it("primeira série e aquecimento não copiam nada", () => {
        const sets = [set({ kind: "warmup", reps: 10, loadKg: 10 }), set({ reps: 10, loadKg: 20 })];
        expect(copyPreviousSeries(sets, 1)).toBe(sets);
        expect(copyPreviousSeries(sets, 0)).toBe(sets);
    });
    it("extra copia da série anterior; linha sem correspondente fica como está", () => {
        const sets = [
            set({ reps: 10, loadKg: 20 }),
            set({ kind: "extra", reps: null, loadKg: null }),
            set({ kind: "other_side", reps: 7, loadKg: 18 }),
        ];
        const out = copyPreviousSeries(sets, 1);
        expect(out[1]).toMatchObject({ reps: 10, loadKg: 20 });
        expect(out[2]).toMatchObject({ reps: 7, loadKg: 18 }); // anterior sem outro lado
        const afterExtra = copyPreviousSeries([
            set({ kind: "extra", reps: 6, loadKg: 22 }), set({ reps: null, loadKg: null }),
        ], 1);
        expect(afterExtra[1]).toMatchObject({ reps: 6, loadKg: 22 });
    });
});
describe("estado do registro", () => {
    it("encerrado é feito ou pulado; em andamento não", () => {
        expect(isRecordConcluded("done")).toBe(true);
        expect(isRecordConcluded("skipped")).toBe(true);
        expect(isRecordConcluded("in_progress")).toBe(false);
    });
    const drop = (reps, loadKg) => ({ reps, loadKg, pauseSec: 0 });
    it("completo: normais, outro lado e quedas com reps e carga", () => {
        expect(isRecordComplete([
            set({ reps: 8, loadKg: 100, drops: [drop(6, 80)] }),
            set({ kind: "other_side", reps: 8, loadKg: 100, drops: [drop(5, 80)] }),
            set({ reps: 7, loadKg: 100 }),
        ], false)).toBe(true);
    });
    it("peso corporal dispensa carga, inclusive nas quedas", () => {
        expect(isRecordComplete([
            set({ reps: 12, loadKg: null, drops: [drop(8, null)] }),
            set({ kind: "other_side", reps: 11, loadKg: null }),
        ], true)).toBe(true);
        // Com carga anotada também vale.
        expect(isRecordComplete([set({ reps: 12, loadKg: 10 })], true)).toBe(true);
    });
    it("série normal ou outro lado faltando reps/carga bloqueia", () => {
        expect(isRecordComplete([set({ reps: null, loadKg: 100 })], false)).toBe(false);
        expect(isRecordComplete([set({ reps: 8, loadKg: null })], false)).toBe(false);
        expect(isRecordComplete([
            set({ reps: 8, loadKg: 100 }),
            set({ kind: "other_side", reps: null, loadKg: null }),
        ], false)).toBe(false);
        expect(isRecordComplete([
            set({ reps: 8, loadKg: 100 }),
            set({ kind: "other_side", reps: 8, loadKg: null }),
        ], false)).toBe(false);
    });
    it("queda em branco ou parcial bloqueia", () => {
        expect(isRecordComplete([
            set({ reps: 8, loadKg: 100, drops: [drop(null, null)] }),
        ], false)).toBe(false);
        expect(isRecordComplete([
            set({ reps: 8, loadKg: 100, drops: [drop(6, null)] }),
        ], false)).toBe(false);
        expect(isRecordComplete([
            set({ reps: 8, loadKg: 100 }),
            set({ kind: "other_side", reps: 8, loadKg: 100, drops: [drop(null, 80)] }),
        ], false)).toBe(false);
    });
    it("aquecimento e extra em branco não bloqueiam", () => {
        expect(isRecordComplete([
            set({ kind: "warmup" }),
            set({ reps: 8, loadKg: 100 }),
            set({ kind: "extra", drops: [drop(null, null)] }),
        ], false)).toBe(true);
    });
    it("aquecimento e extra parcialmente preenchidos bloqueiam", () => {
        const normal = set({ reps: 8, loadKg: 100 });
        expect(isRecordComplete([set({ kind: "warmup", reps: 10 }), normal], false)).toBe(false);
        expect(isRecordComplete([set({ kind: "warmup", loadKg: 20 }), normal], false)).toBe(false);
        expect(isRecordComplete([normal, set({ kind: "extra", reps: 5 })], false)).toBe(false);
        expect(isRecordComplete([normal, set({ kind: "extra", loadKg: 60 })], false)).toBe(false);
        // Extra preenchida com queda em branco, e extra em branco com queda feita.
        expect(isRecordComplete([
            normal, set({ kind: "extra", reps: 5, loadKg: 60, drops: [drop(null, null)] }),
        ], false)).toBe(false);
        expect(isRecordComplete([
            normal, set({ kind: "extra", drops: [drop(4, 40)] }),
        ], false)).toBe(false);
        // Peso corporal: extra só com carga (sem reps) também é parcial.
        expect(isRecordComplete([
            set({ reps: 12 }), set({ kind: "extra", loadKg: 10 }),
        ], true)).toBe(false);
    });
    it("aquecimento e extra inteiros preenchidos não bloqueiam", () => {
        expect(isRecordComplete([
            set({ kind: "warmup", reps: 10, loadKg: 20 }),
            set({ reps: 8, loadKg: 100 }),
            set({ kind: "extra", reps: 5, loadKg: 60, drops: [drop(4, 40)] }),
        ], false)).toBe(true);
        // Peso corporal: aquecimento só com reps está inteiro.
        expect(isRecordComplete([
            set({ kind: "warmup", reps: 10 }), set({ reps: 12 }),
        ], true)).toBe(true);
    });
    it("sem série normal é incompleto, mesmo com o resto feito", () => {
        expect(isRecordComplete([], false)).toBe(false);
        expect(isRecordComplete([set({ kind: "other_side", reps: 8, loadKg: 100 })], false)).toBe(false);
        expect(isRecordComplete([set({ kind: "extra", reps: 5, loadKg: 60 })], false)).toBe(false);
        expect(isRecordComplete([set({ kind: "warmup", reps: 10, loadKg: 20 })], false)).toBe(false);
    });
    it("salvar: conclui na mão ou por estar completo; senão em andamento", () => {
        const complete = [set({ reps: 8, loadKg: 100 })];
        const incomplete = [set({ reps: 8, loadKg: null })];
        expect(recordSaveStatus(incomplete, false, true)).toBe("done");
        expect(recordSaveStatus(complete, false, true)).toBe("done");
        expect(recordSaveStatus(complete, false, false)).toBe("done");
        expect(recordSaveStatus(incomplete, false, false)).toBe("in_progress");
        expect(recordSaveStatus([set({ reps: 12 })], true, false)).toBe("done");
    });
});
describe("dia fecha sozinho", () => {
    const records = [
        { planItemId: "a", status: "done" },
        { planItemId: "b", status: "skipped" },
    ];
    it("pendente com todos os itens encerrados fecha", () => {
        expect(dayAutoCompletes("pending", ["a", "b"], records)).toBe(true);
        // Registro de item fora do dia não interfere.
        expect(dayAutoCompletes("pending", ["a"], records)).toBe(true);
    });
    it("item sem registro ou em andamento não fecha", () => {
        expect(dayAutoCompletes("pending", ["a", "c"], records)).toBe(false);
        expect(dayAutoCompletes("pending", ["a", "b"], [
            records[0], { planItemId: "b", status: "in_progress" },
        ])).toBe(false);
        expect(dayAutoCompletes("pending", ["a"], [])).toBe(false);
    });
    it("dia sem itens ou já encerrado não fecha sozinho", () => {
        expect(dayAutoCompletes("pending", [], records)).toBe(false);
        expect(dayAutoCompletes("completed", ["a", "b"], records)).toBe(false);
        expect(dayAutoCompletes("skipped", ["a", "b"], records)).toBe(false);
        expect(dayAutoCompletes("incomplete", ["a", "b"], records)).toBe(false);
    });
});
describe("exercício extra ao fim do dia", () => {
    it("flag ligada e semana aberta: pendente e concluído recebem", () => {
        expect(canAddExtraExercise({ enabled: true, weekUnlocked: true, dayStatus: "pending" })).toBe(true);
        expect(canAddExtraExercise({ enabled: true, weekUnlocked: true, dayStatus: "completed" })).toBe(true);
        expect(extraExerciseReopensDay("completed")).toBe(true);
        expect(extraExerciseReopensDay("pending")).toBe(false);
    });
    it("flag desligada, semana bloqueada ou dia pulado/incompleto: não", () => {
        expect(canAddExtraExercise({ enabled: false, weekUnlocked: true, dayStatus: "pending" })).toBe(false);
        expect(canAddExtraExercise({ enabled: true, weekUnlocked: false, dayStatus: "pending" })).toBe(false);
        expect(canAddExtraExercise({ enabled: true, weekUnlocked: true, dayStatus: "skipped" })).toBe(false);
        expect(canAddExtraExercise({ enabled: true, weekUnlocked: true, dayStatus: "incomplete" })).toBe(false);
        expect(extraExerciseReopensDay("skipped")).toBe(false);
    });
    it("extra conta para fechar o dia como item do dia", () => {
        const records = [
            { planItemId: "a", status: "done" },
            { planItemId: "extra-1", status: "done" },
        ];
        expect(dayAutoCompletes("pending", ["a", "extra-1"], records)).toBe(true);
        expect(dayAutoCompletes("pending", ["a", "extra-1"], [records[0]])).toBe(false);
    });
    it("apagar extra offline tira o registro pendente dele da fila", () => {
        const extra = {
            id: "extra", table: "execution_extra_exercises", kind: "upsert",
            row: { id: "extra-1" }, queuedAt: 1,
        };
        const record = {
            id: "registro", table: "execution_records", kind: "upsert",
            row: { id: "rec-1", extra_exercise_id: "extra-1" }, queuedAt: 2,
        };
        const other = {
            id: "outro", table: "execution_records", kind: "upsert",
            row: { id: "rec-2", plan_item_id: "a" }, queuedAt: 3,
        };
        const del = {
            id: "del-extra", table: "execution_extra_exercises", kind: "delete",
            row: { id: "extra-1" }, queuedAt: 4,
        };
        expect(enqueueOp([extra, record, other], del).map((q) => q.id))
            .toEqual(["outro", "del-extra"]);
    });
});
describe("técnica do exercício extra", () => {
    const tech = (techniqueId, name, kind, params = {}) => ({
        techniqueId, name, kind, scope: "exercise", setIndex: null, params,
    });
    const dropSet = tech(4, "Drop-Set", "estrutura");
    const cluster = tech(2, "Cluster", "estrutura");
    const noStop = tech(8, "No-Stop", "estrutura");
    const pico = tech(1, "Contração de Pico", "execucao");
    const tensao = tech(9, "Tensão Progressiva", "execucao");
    const lenta = tech(20, "Excêntrica Lenta", "execucao");
    it("escolhe, combina até 3 e tocar de novo tira", () => {
        let result = toggleExtraTechnique([], dropSet);
        expect(result).toEqual({ techniques: [dropSet], error: null });
        result = toggleExtraTechnique(result.techniques, pico);
        result = toggleExtraTechnique(result.techniques, tensao);
        expect(result.techniques).toHaveLength(3);
        expect(result.error).toBeNull();
        result = toggleExtraTechnique(result.techniques, pico);
        expect(result.techniques.map((t) => t.name))
            .toEqual(["Drop-Set", "Tensão Progressiva"]);
        expect(result.error).toBeNull();
    });
    it("segunda estrutural e quarta técnica não aplicam e avisam", () => {
        const current = [dropSet];
        expect(toggleExtraTechnique(current, cluster)).toEqual({
            techniques: current, error: "Só uma técnica estrutural por vez.",
        });
        const three = [dropSet, pico, tensao];
        expect(toggleExtraTechnique(three, lenta)).toEqual({
            techniques: three, error: "No máximo 3 técnicas por exercício.",
        });
    });
    it("Drop-Set monta queda em cada série preservando o digitado", () => {
        const sets = [
            set({ kind: "warmup", reps: 15, loadKg: 10 }),
            set({ reps: 12, loadKg: 20 }),
            set({ reps: null, loadKg: null }),
            set({ kind: "extra", reps: 8, loadKg: 18 }),
        ];
        const { sets: out, removed } = applyTechniqueStructure(sets, [dropSet]);
        expect(removed).toEqual([]);
        expect(out[0].drops).toEqual([]); // aquecimento intocado
        expect(out[1]).toMatchObject({ reps: 12, loadKg: 20 });
        expect(out[1].drops).toEqual([{ reps: null, loadKg: null, pauseSec: 0 }]);
        expect(out[2].drops).toHaveLength(1);
        expect(out[3].drops).toHaveLength(1);
    });
    it("trocar Drop-Set por 1 Rest muda a pausa da queda em branco", () => {
        const sets = [set({
                reps: 12, loadKg: 20,
                drops: [{ reps: null, loadKg: null, pauseSec: 0 }],
            }), set({
                reps: 10, loadKg: 20,
                drops: [{ reps: 6, loadKg: 14, pauseSec: 0 }],
            })];
        const umRest = tech(5, "1 Rest", "estrutura");
        const { sets: out } = applyTechniqueStructure(sets, [umRest]);
        expect(out[0].drops[0].pauseSec).toBe(15);
        // Queda já feita mantém a pausa registrada.
        expect(out[1].drops[0]).toEqual({ reps: 6, loadKg: 14, pauseSec: 0 });
    });
    it("Rest-Pause monta 2 quedas; voltar ao Drop-Set tira o excedente em branco", () => {
        const restPause = tech(7, "Rest-Pause", "estrutura");
        const mounted = applyTechniqueStructure([set({ reps: 12, loadKg: 20 })], [restPause]).sets;
        expect(mounted[0].drops).toEqual([
            { reps: null, loadKg: null, pauseSec: 15 },
            { reps: null, loadKg: null, pauseSec: 15 },
        ]);
        const back = applyTechniqueStructure(mounted, [dropSet]);
        expect(back.sets[0].drops).toEqual([{ reps: null, loadKg: null, pauseSec: 0 }]);
        expect(back.removed).toEqual(["quedas em branco"]);
        // Excedente preenchido não sai.
        const filled = [set({
                reps: 12, loadKg: 20,
                drops: [
                    { reps: 8, loadKg: 20, pauseSec: 15 },
                    { reps: 6, loadKg: 20, pauseSec: 15 },
                ],
            })];
        expect(applyTechniqueStructure(filled, [dropSet]).sets[0].drops)
            .toHaveLength(2);
    });
    it("tirar a técnica remove queda em branco e mantém a preenchida", () => {
        const sets = [
            set({ reps: 12, loadKg: 20, drops: [{ reps: null, loadKg: null, pauseSec: 0 }] }),
            set({ reps: 10, loadKg: 20, drops: [{ reps: 6, loadKg: 14, pauseSec: 0 }] }),
            set({ reps: 9, loadKg: 20 }),
        ];
        const { sets: out, removed } = applyTechniqueStructure(sets, []);
        expect(out[0].drops).toEqual([]);
        expect(out[1].drops).toEqual([{ reps: 6, loadKg: 14, pauseSec: 0 }]);
        expect(out[2].drops).toEqual([]);
        expect(removed).toEqual(["quedas em branco"]);
        // Sem nada para tirar, nenhum aviso.
        expect(applyTechniqueStructure([set({ reps: 9, loadKg: 20 })], []))
            .toEqual({ sets: [set({ reps: 9, loadKg: 20 })], removed: [] });
    });
    it("No-Stop monta outro lado por série; tirar remove só o em branco", () => {
        const sets = [set({ reps: 12, loadKg: 20 }), set({ reps: null, loadKg: null })];
        const mounted = applyTechniqueStructure(sets, [noStop]).sets;
        expect(mounted.map((s) => s.kind))
            .toEqual(["normal", "other_side", "normal", "other_side"]);
        mounted[1] = { ...mounted[1], reps: 11, loadKg: 20 };
        const back = applyTechniqueStructure(mounted, []);
        expect(back.sets.map((s) => s.kind))
            .toEqual(["normal", "other_side", "normal"]);
        expect(back.sets[1]).toMatchObject({ reps: 11, loadKg: 20 });
        expect(back.removed).toEqual(["outro lado em branco"]);
    });
    it("outro lado com escada ou queda digitada não sai ao tirar o No-Stop", () => {
        const sets = [
            set({ reps: 12, loadKg: 20 }),
            set({ kind: "other_side", reps: null, loadKg: null,
                ladder: { step: 0, partial: 2 } }),
            set({ reps: 10, loadKg: 20 }),
            set({ kind: "other_side", reps: null, loadKg: null,
                drops: [{ reps: 5, loadKg: 10, pauseSec: 0 }] }),
        ];
        const { sets: out, removed } = applyTechniqueStructure(sets, []);
        expect(out).toHaveLength(4);
        expect(removed).toEqual([]);
    });
    it("outro lado do exercício unilateral fica mesmo sem No-Stop", () => {
        const sets = [
            set({ reps: 12, loadKg: 20 }),
            set({ kind: "other_side", reps: null, loadKg: null }),
        ];
        const { sets: out, removed } = applyTechniqueStructure(sets, [pico], { keepOtherSide: true });
        expect(out.map((s) => s.kind)).toEqual(["normal", "other_side"]);
        expect(removed).toEqual([]);
    });
    it("escada removida vira total de reps; escada em branco só sai", () => {
        const sets = [
            set({ reps: 8, loadKg: 20, ladder: { step: 3, partial: 2 } }),
            set({ reps: null, loadKg: 20, ladder: { step: 0, partial: 0 } }),
            set({ reps: 10, loadKg: 20 }),
        ];
        const { sets: out, removed } = applyTechniqueStructure(sets, [pico]);
        expect(out[0].reps).toBe(8);
        expect(out[0].ladder).toBeUndefined();
        expect(out[1].reps).toBeNull();
        expect(out[1].ladder).toBeUndefined();
        expect(out[2]).toEqual(set({ reps: 10, loadKg: 20 }));
        expect(removed).toEqual(["escada (total de reps mantido)"]);
        // Com a Tensão Progressiva escolhida, a escada fica.
        const kept = applyTechniqueStructure(sets, [tensao]);
        expect(kept.sets[0].ladder).toEqual({ step: 3, partial: 2 });
        expect(kept.removed).toEqual([]);
    });
    it("Cluster e técnica de execução não mudam a estrutura", () => {
        const sets = [set({ reps: 16, loadKg: 60 }), set({ reps: null, loadKg: null })];
        expect(applyTechniqueStructure(sets, [cluster]))
            .toEqual({ sets, removed: [] });
        expect(applyTechniqueStructure(sets, [pico]))
            .toEqual({ sets, removed: [] });
    });
});
describe("celebração de conclusão", () => {
    const base = {
        dayWasPending: true, hasDoneRecord: true,
        weekWasClosed: false, weekNowClosed: false,
        executionWasFinished: false, executionNowFinished: false,
    };
    it("dia comum celebra o dia", () => {
        expect(celebrationLevel(base)).toBe("day");
    });
    it("fechar a semana celebra a semana; fechar a planilha, a planilha", () => {
        expect(celebrationLevel({ ...base, weekNowClosed: true })).toBe("week");
        expect(celebrationLevel({
            ...base, weekNowClosed: true, executionNowFinished: true,
        })).toBe("plan");
    });
    it("semana/planilha já fechadas antes não sobem o nível", () => {
        expect(celebrationLevel({
            ...base, weekWasClosed: true, weekNowClosed: true,
            executionWasFinished: true, executionNowFinished: true,
        })).toBe("day");
    });
    it("dia já encerrado ou sem exercício feito não celebra", () => {
        expect(celebrationLevel({ ...base, dayWasPending: false })).toBeNull();
        expect(celebrationLevel({ ...base, hasDoneRecord: false })).toBeNull();
    });
});
describe("escada da Tensão Progressiva", () => {
    it("total soma os degraus fechados mais o parcial", () => {
        expect(ladderTotal(3, 2)).toBe(8); // 1+2+3+2
        expect(ladderTotal(1, 0)).toBe(1);
        expect(ladderTotal(5, 0)).toBe(15);
        expect(ladderTotal(0, 0)).toBe(0);
        expect(ladderTotal(0, 2)).toBe(2); // sem degrau fechado, só o parcial
        expect(ladderTotal(-2, 1)).toBe(1);
    });
    it("métrica é o degrau alcançado mais a fração do próximo", () => {
        expect(ladderMetric(3, 2)).toBe(3.5); // parcial 2 de 4
        expect(ladderMetric(3, 0)).toBe(3);
        expect(ladderMetric(1, 1)).toBe(1.5);
        expect(ladderMetric(0, 0)).toBe(0);
        expect(ladderMetric(-1, 0)).toBe(0);
    });
    it("degraus mostrados: o maior entre prescrito e feito, no mínimo 1", () => {
        expect(ladderShownSteps(5, 3)).toBe(5);
        expect(ladderShownSteps(3, 5)).toBe(5);
        expect(ladderShownSteps(0, 0)).toBe(1); // escada livre nasce com 1
        expect(ladderShownSteps(null, 0)).toBe(1);
        expect(ladderShownSteps(undefined, 4)).toBe(4);
    });
    it("copiar série anterior copia também a escada", () => {
        const sets = [
            set({ reps: 8, loadKg: 20, ladder: { step: 3, partial: 2 } }),
            set({ reps: null, loadKg: null, ladder: { step: 0, partial: 0 } }),
            set({ reps: null, loadKg: null }),
        ];
        const out = copyPreviousSeries(sets, 1);
        expect(out[1].ladder).toEqual({ step: 3, partial: 2 });
        expect(out[1].ladder).not.toBe(sets[0].ladder); // cópia, não referência
        // Série anterior sem escada limpa a escada da copiada.
        const cleared = copyPreviousSeries([
            set({ reps: 10, loadKg: 20 }),
            set({ reps: null, loadKg: null, ladder: { step: 2, partial: 1 } }),
        ], 1);
        expect(cleared[1].ladder).toBeUndefined();
    });
});
describe("leitura de Cluster", () => {
    it("blocos inteiros mais onde quebrou", () => {
        expect(clusterReading(16, 3)).toEqual({ blocks: 5, remainder: 1, label: "5 blocos de 3 + 1 onde quebrou", shortLabel: "= 5 blocos de 3 + 1" });
        expect(clusterReading(17, 3)).toEqual({ blocks: 5, remainder: 2, label: "5 blocos de 3 + 2 onde quebrou", shortLabel: "= 5 blocos de 3 + 2" });
    });
    it("fechando exato, sem resto; singular com 1 bloco", () => {
        expect(clusterReading(15, 3)).toEqual({ blocks: 5, remainder: 0, label: "5 blocos de 3", shortLabel: "= 5 blocos de 3" });
        expect(clusterReading(3, 3)).toEqual({ blocks: 1, remainder: 0, label: "1 bloco de 3", shortLabel: "= 1 bloco de 3" });
        expect(clusterReading(4, 3)).toEqual({ blocks: 1, remainder: 1, label: "1 bloco de 3 + 1 onde quebrou", shortLabel: "= 1 bloco de 3 + 1" });
    });
    it("sem fechar o primeiro bloco", () => {
        expect(clusterReading(2, 3)).toEqual({ blocks: 0, remainder: 2, label: "0 blocos de 3 + 2 onde quebrou", shortLabel: "= 0 blocos de 3 + 2" });
    });
    it("inválido não tem leitura", () => {
        expect(clusterReading(null, 3)).toBeNull();
        expect(clusterReading(0, 3)).toBeNull();
        expect(clusterReading(-5, 3)).toBeNull();
        expect(clusterReading(Number.NaN, 3)).toBeNull();
        expect(clusterReading(16, 0)).toBeNull();
        expect(clusterReading(16, -1)).toBeNull();
        expect(clusterReading(16, Number.NaN)).toBeNull();
    });
});
describe("técnica na série extra", () => {
    const kinds = ["warmup", "normal", "other_side", "normal", "other_side",
        "extra", "other_side", "extra"];
    it("número da série de cada linha, extra depois das prescritas", () => {
        expect(kinds.map((_, i) => seriesNumberForRow([...kinds], i)))
            .toEqual([null, 1, 1, 2, 2, 3, 3, 4]);
        expect(seriesNumberForRow(["other_side"], 0)).toBeNull();
    });
    it("extra e outro lado dela herdam técnica do exercício e da última série", () => {
        const exercise = { scope: "exercise", setIndex: null };
        const last = { scope: "last_set", setIndex: null };
        expect(techniqueAppliesToRow(exercise, "extra", 3, 2)).toBe(true);
        expect(techniqueAppliesToRow(exercise, "other_side", 3, 2)).toBe(true);
        expect(techniqueAppliesToRow(last, "extra", 3, 2)).toBe(true);
        expect(techniqueAppliesToRow(last, "other_side", 3, 2)).toBe(true);
    });
    it("técnica de série específica só vale na extra de mesmo número", () => {
        expect(techniqueAppliesToRow({ scope: "set", setIndex: 2 }, "extra", 3, 2)).toBe(false);
        expect(techniqueAppliesToRow({ scope: "set", setIndex: 3 }, "extra", 3, 2)).toBe(true);
    });
    it("série prescrita segue o escopo; aquecimento e órfão nunca", () => {
        const last = { scope: "last_set", setIndex: null };
        expect(techniqueAppliesToRow(last, "normal", 1, 2)).toBe(false);
        expect(techniqueAppliesToRow(last, "normal", 2, 2)).toBe(true);
        expect(techniqueAppliesToRow(last, "other_side", 2, 2)).toBe(true);
        expect(techniqueAppliesToRow({ scope: "exercise", setIndex: null }, "warmup", null, 2)).toBe(false);
        expect(techniqueAppliesToRow({ scope: "exercise", setIndex: null }, "other_side", null, 2)).toBe(false);
    });
});
describe("execução ativa determinística", () => {
    it("só ativa abre; pausada, concluída e arquivada nunca", () => {
        const executions = [
            { id: "p", status: "paused" },
            { id: "c", status: "completed" },
            { id: "x", status: "archived" },
        ];
        expect(chooseActiveExecution(executions)).toBeNull();
        expect(resolveTrainingExecution(executions)).toBeNull();
        expect(chooseActiveExecution([])).toBeNull();
        const withActive = [...executions, { id: "a", status: "active" }];
        expect(chooseActiveExecution(withActive)?.id).toBe("a");
        expect(resolveTrainingExecution(withActive)?.id).toBe("a");
    });
    it("cache com mais de uma ativa: a mais recente por updatedAt vence", () => {
        const executions = [
            { id: "velha", status: "active", updatedAt: "2026-12-20T10:00:00Z" },
            { id: "nova", status: "active", updatedAt: "2026-12-28T10:00:00Z" },
            { id: "meio", status: "active", updatedAt: "2026-12-25T10:00:00Z" },
        ];
        expect(chooseActiveExecution(executions)?.id).toBe("nova");
        // Mesma escolha em qualquer ordem de entrada.
        expect(chooseActiveExecution([...executions].reverse())?.id).toBe("nova");
    });
    it("sem updatedAt cai para createdAt; aceita snake_case do banco", () => {
        expect(chooseActiveExecution([
            { id: "a", status: "active", created_at: "2026-12-01T10:00:00Z" },
            { id: "b", status: "active", created_at: "2026-12-10T10:00:00Z" },
        ])?.id).toBe("b");
        expect(chooseActiveExecution([
            { id: "a", status: "active", createdAt: "2026-12-10T10:00:00Z" },
            { id: "b", status: "active", updated_at: "2026-12-05T10:00:00Z" },
        ])?.id).toBe("a");
        // Sem data nenhuma perde para quem tem data.
        expect(chooseActiveExecution([
            { id: "sem-data", status: "active" },
            { id: "com-data", status: "active", updatedAt: "2026-12-01T10:00:00Z" },
        ])?.id).toBe("com-data");
    });
    it("empate de updatedAt desempata por createdAt e depois menor id", () => {
        const sameUpdate = "2026-12-28T10:00:00Z";
        expect(chooseActiveExecution([
            { id: "a", status: "active", updatedAt: sameUpdate, createdAt: "2026-12-01T10:00:00Z" },
            { id: "b", status: "active", updatedAt: sameUpdate, createdAt: "2026-12-05T10:00:00Z" },
        ])?.id).toBe("b");
        expect(chooseActiveExecution([
            { id: "b", status: "active", updatedAt: sameUpdate },
            { id: "a", status: "active", updatedAt: sameUpdate },
        ])?.id).toBe("a");
        expect(chooseActiveExecution([
            { id: "b", status: "active" },
            { id: "a", status: "active" },
        ])?.id).toBe("a");
    });
});
describe("fila offline: pausar antes de ativar outra", () => {
    const execOp = (id, rowId, status) => ({
        id, table: "executions", kind: "upsert",
        row: { id: rowId, status }, queuedAt: 1,
    });
    const otherOp = (id, table = "execution_days") => ({
        id, table, kind: "upsert", row: { id: `row-${id}` }, queuedAt: 1,
    });
    it("retomar B enfileirado antes de pausar A envia a pausa primeiro", () => {
        const queue = [execOp("b-ativa", "B", "active"), execOp("a-pausada", "A", "paused")];
        expect(orderSyncOps(queue).map((q) => q.id)).toEqual(["a-pausada", "b-ativa"]);
        // Fila antiga persistida também drena na ordem segura.
        expect(nextOp(queue)?.id).toBe("a-pausada");
        expect(nextOp(dequeueOp(queue, "a-pausada"))?.id).toBe("b-ativa");
    });
    it("enqueueOp já devolve a fila ordenada, sem quebrar substituição", () => {
        let queue = enqueueOp([], execOp("b-ativa", "B", "active"));
        queue = enqueueOp(queue, execOp("a-pausada", "A", "paused"));
        expect(queue.map((q) => q.id)).toEqual(["a-pausada", "b-ativa"]);
        // Trocar de ideia: B volta a pausada e substitui a ativação dela.
        queue = enqueueOp(queue, execOp("b-pausada", "B", "paused"));
        expect(queue.map((q) => q.id)).toEqual(["a-pausada", "b-pausada"]);
    });
    it("concluir/arquivar A também libera antes de ativar B", () => {
        for (const status of ["completed", "archived"]) {
            const queue = [execOp("b", "B", "active"), execOp("a", "A", status)];
            expect(orderSyncOps(queue).map((q) => q.id)).toEqual(["a", "b"]);
        }
    });
    it("delete de outra execução libera o lugar; delete da mesma, não", () => {
        const del = (id, rowId) => ({
            id, table: "executions", kind: "delete", row: { id: rowId }, queuedAt: 1,
        });
        expect(orderSyncOps([execOp("b", "B", "active"), del("del-a", "A")])
            .map((q) => q.id)).toEqual(["del-a", "b"]);
        // Apagar a própria B depois de ativá-la continua depois (estado final).
        expect(orderSyncOps([execOp("b", "B", "active"), del("del-b", "B")])
            .map((q) => q.id)).toEqual(["b", "del-b"]);
        // Delete via enqueue remove o upsert pendente da mesma execução.
        const queue = enqueueOp([execOp("a", "A", "active"), execOp("b", "B", "active")], del("del-a", "A"));
        expect(queue.map((q) => q.id)).toEqual(["del-a", "b"]);
    });
    it("movimento mínimo: resto mantém a ordem, dias da nova depois dela", () => {
        const queue = [
            otherOp("plano", "plans"),
            execOp("b-ativa", "B", "active"),
            otherOp("dia-b"),
            otherOp("registro-b", "execution_records"),
            execOp("a-pausada", "A", "paused"),
            otherOp("depois"),
        ];
        expect(orderSyncOps(queue).map((q) => q.id)).toEqual([
            "plano", "a-pausada", "b-ativa", "dia-b", "registro-b", "depois",
        ]);
    });
    it("várias que liberam mantêm a ordem entre si antes da ativação", () => {
        const queue = [
            execOp("c-ativa", "C", "active"),
            execOp("a-pausada", "A", "paused"),
            execOp("b-arquivada", "B", "archived"),
        ];
        expect(orderSyncOps(queue).map((q) => q.id))
            .toEqual(["a-pausada", "b-arquivada", "c-ativa"]);
    });
    it("sem ativação na frente, nada muda; mesma execução não se ultrapassa", () => {
        const queue = [execOp("a-pausada", "A", "paused"), execOp("b-ativa", "B", "active")];
        expect(orderSyncOps(queue).map((q) => q.id)).toEqual(["a-pausada", "b-ativa"]);
        // Fila crua com ativar e depois pausar a MESMA execução: ordem original.
        const same = [execOp("b-ativa", "B", "active"), execOp("b-pausada", "B", "paused")];
        expect(orderSyncOps(same).map((q) => q.id)).toEqual(["b-ativa", "b-pausada"]);
        // Upsert de execução sem status conhecido não libera lugar nenhum.
        const unknown = {
            id: "sem-status", table: "executions", kind: "upsert",
            row: { id: "A" }, queuedAt: 1,
        };
        expect(orderSyncOps([execOp("b", "B", "active"), unknown]).map((q) => q.id))
            .toEqual(["b", "sem-status"]);
        expect(orderSyncOps([])).toEqual([]);
    });
});
describe("fila offline: pai antes do filho (FK do extra)", () => {
    const op = (id, table, row, kind = "upsert") => ({ id, table, kind, row, queuedAt: 1 });
    it("fila antiga presa: registro do extra antes do extra reordena", () => {
        // Incidente 30/12/2026: salvar o registro re-enfileirava o
        // extra depois dele e a FK travava a fila inteira.
        const queue = [
            op("registro-extra", "execution_records", { id: "rec-1", execution_day_id: "dia-1", extra_exercise_id: "extra-1" }),
            op("extra", "execution_extra_exercises", { id: "extra-1", execution_day_id: "dia-1" }),
            op("depois", "execution_records", { id: "rec-2", execution_day_id: "dia-1", plan_item_id: "item-1" }),
        ];
        expect(orderSyncOps(queue).map((q) => q.id))
            .toEqual(["extra", "registro-extra", "depois"]);
        expect(nextOp(queue)?.id).toBe("extra");
    });
    it("enqueue na ordem do salvar (registro, depois extra) já ordena", () => {
        let queue = enqueueOp([], op("extra-v1", "execution_extra_exercises", { id: "extra-1", execution_day_id: "dia-1", techniques: [] }));
        queue = enqueueOp(queue, op("registro", "execution_records", { id: "rec-1", execution_day_id: "dia-1", extra_exercise_id: "extra-1" }));
        // Técnica salva junto substitui o extra e iria para o fim.
        queue = enqueueOp(queue, op("extra-v2", "execution_extra_exercises", { id: "extra-1", execution_day_id: "dia-1", techniques: [{ name: "Drop-Set" }] }));
        expect(queue.map((q) => q.id)).toEqual(["extra-v2", "registro"]);
    });
    it("execução antes do dia, dia antes de registro/extra/próprio", () => {
        const queue = [
            op("registro", "execution_records", { id: "rec-1", execution_day_id: "dia-1", plan_item_id: "item-1" }),
            op("dia", "execution_days", { id: "dia-1", execution_id: "exec-1" }),
            op("execucao", "executions", { id: "exec-1", status: "active" }),
            op("proprio", "execution_own_items", { id: "own-1", execution_day_id: "dia-1" }),
        ];
        expect(orderSyncOps(queue).map((q) => q.id))
            .toEqual(["execucao", "dia", "registro", "proprio"]);
    });
    it("dependência só entre upserts que apontam um para o outro", () => {
        const extra = op("extra", "execution_extra_exercises", { id: "extra-1" });
        const record = op("registro", "execution_records", { id: "rec-1", extra_exercise_id: "extra-1" });
        expect(syncOpDependsOn(record, extra)).toBe(true);
        expect(syncOpDependsOn(extra, record)).toBe(false);
        expect(syncOpDependsOn(record, record)).toBe(false);
        expect(syncOpDependsOn(op("del", "execution_records", { id: "rec-1" }, "delete"), extra)).toBe(false);
        expect(syncOpDependsOn(record, op("del-extra", "execution_extra_exercises", { id: "extra-1" }, "delete")))
            .toBe(false);
        expect(syncOpDependsOn(op("outro", "execution_records", { id: "rec-2", extra_exercise_id: null }), extra)).toBe(false);
        expect(syncOpDependsOn(op("sem-ref", "personal_record_resets", { id: "r-1" }), extra)).toBe(false);
    });
    it("motivo legível, sem nome de constraint", () => {
        expect(syncErrorMessage('insert or update on table "execution_records" violates foreign key '
            + 'constraint "execution_records_extra_exercise_id_fkey"'))
            .toBe("um exercício extra ainda não chegou ao servidor");
        expect(syncErrorMessage("violates foreign key constraint x"))
            .toBe("uma alteração depende de outra que ainda não subiu");
        expect(syncErrorMessage("duplicate key value violates unique constraint"))
            .toBe("o servidor já tem um registro igual");
        expect(syncErrorMessage("new row violates row-level security policy"))
            .toBe("o servidor não autorizou esta alteração");
        expect(syncErrorMessage("Failed to fetch"))
            .toBe("sem conexão com o servidor");
        expect(syncErrorMessage("qualquer outra coisa"))
            .toBe("o servidor recusou uma alteração");
    });
});
