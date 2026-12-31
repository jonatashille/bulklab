import { describe, expect, it } from "vitest";
import { chartPoints, comboLabel, comboOptions, countsAfterReset, exerciseHistory, exerciseMaximumSummaries, filterByCombo, filterHistoryDaySummaries, historyDaySummaries, historyMaximum, historyPeriodSummary, historyVolume, historyWeekSummary, isHistoryRecord, latestReset, planCompletionSummary, recordComboKey, recordMetric, volumeByMuscleGroup, } from "./history.js";
const set = (partial) => ({
    kind: "normal", reps: null, loadKg: null, drops: [], ...partial,
});
let seq = 0;
const record = (partial) => {
    seq += 1;
    return {
        id: `r${seq}`, exerciseId: 1, status: "done", dayStatus: "completed",
        recordedOn: "2026-12-20", recordedAt: "2026-12-20T12:00:00.000Z",
        techniques: [], sets: [set({ reps: 10, loadKg: 50 })],
        comment: "", muscleGroup: "Peitoral", modality: "musculação",
        ...partial,
    };
};
const pico = { id: 2, name: "Contração de Pico" };
const drop = { id: 5, name: "Drop-Set" };
describe("o que conta como feito", () => {
    it("done fora de dia pulado conta; em andamento, pulado e dia pulado não", () => {
        expect(isHistoryRecord(record({}))).toBe(true);
        expect(isHistoryRecord(record({ dayStatus: "incomplete" }))).toBe(true);
        expect(isHistoryRecord(record({ dayStatus: "pending" }))).toBe(true);
        expect(isHistoryRecord(record({ status: "in_progress" }))).toBe(false);
        expect(isHistoryRecord(record({ status: "skipped" }))).toBe(false);
        expect(isHistoryRecord(record({ dayStatus: "skipped" }))).toBe(false);
    });
    it("histórico do exercício entre planilhas, recente → antigo, com desempate", () => {
        const old = record({ id: "a", recordedOn: "2026-12-18" });
        const sameDayEarly = record({
            id: "b", recordedOn: "2026-12-20", recordedAt: "2026-12-20T08:00:00.000Z",
        });
        const sameDayLate = record({
            id: "c", recordedOn: "2026-12-20", recordedAt: "2026-12-20T18:00:00.000Z",
        });
        const tieA = record({ id: "d", recordedOn: "2026-12-19" });
        const tieB = record({ id: "e", recordedOn: "2026-12-19" });
        const other = record({ id: "f", exerciseId: 2, recordedOn: "2026-12-21" });
        const inProgress = record({ id: "g", status: "in_progress", recordedOn: "2026-12-22" });
        const history = exerciseHistory([old, sameDayEarly, sameDayLate, tieA, tieB, other, inProgress], 1);
        expect(history.map((r) => r.id)).toEqual(["c", "b", "e", "d", "a"]);
    });
});
describe("combinação exata de técnicas", () => {
    it("chave e rótulo: sem técnica, uma e combinadas ordenadas", () => {
        expect(recordComboKey(record({}))).toBe("");
        expect(comboLabel([])).toBe("Sem técnica");
        expect(recordComboKey(record({ techniques: [drop, pico] }))).toBe("2+5");
        expect(comboLabel([drop, pico])).toBe("⚠️ Contração de Pico + Drop-Set");
        expect(comboLabel([pico])).toBe("⚠️ Contração de Pico");
    });
    it("opções da mais recente para a antiga, com contagem", () => {
        const records = [
            record({ recordedOn: "2026-12-18", techniques: [] }),
            record({ recordedOn: "2026-12-21", techniques: [pico] }),
            record({ recordedOn: "2026-12-20", techniques: [] }),
            record({ recordedOn: "2026-12-19", techniques: [pico, drop] }),
        ];
        expect(comboOptions(records)).toEqual([
            { key: "2", label: "⚠️ Contração de Pico", count: 1, latestOn: "2026-12-21" },
            { key: "", label: "Sem técnica", count: 2, latestOn: "2026-12-20" },
            { key: "2+5", label: "⚠️ Contração de Pico + Drop-Set", count: 1, latestOn: "2026-12-19" },
        ]);
        expect(comboOptions([])).toEqual([]);
    });
    it("filtro pela combinação exata; null traz todas", () => {
        const records = [
            record({ id: "a", techniques: [] }),
            record({ id: "b", techniques: [pico] }),
            record({ id: "c", techniques: [pico, drop] }),
        ];
        expect(filterByCombo(records, null)).toBe(records);
        expect(filterByCombo(records, "2").map((r) => r.id)).toEqual(["b"]);
        expect(filterByCombo(records, "").map((r) => r.id)).toEqual(["a"]);
        expect(filterByCombo(records, "9")).toEqual([]);
    });
});
describe("métrica do registro", () => {
    it("maior carga sem aquecimento, incluindo queda", () => {
        const metric = recordMetric(record({
            sets: [
                set({ kind: "warmup", reps: 15, loadKg: 100 }),
                set({ reps: 10, loadKg: 60, drops: [{ reps: 8, loadKg: 45, pauseSec: 0 }] }),
                set({ kind: "other_side", reps: 9, loadKg: 62.5 }),
            ],
        }));
        expect(metric).toEqual({ value: 62.5, unit: "kg", label: "62,5 kg" });
    });
    it("escada pelo degrau alcançado, acima da carga", () => {
        const metric = recordMetric(record({
            techniques: [{ id: 7, name: "Tensão Progressiva" }],
            sets: [
                set({ kind: "warmup", reps: 10, loadKg: 20, ladder: { step: 9, partial: 0 } }),
                set({ reps: 12, loadKg: 20, ladder: { step: 4, partial: 2 } }),
                set({ reps: 6, loadKg: 20, ladder: { step: 3, partial: 0 } }),
                set({ reps: 10, loadKg: 20 }),
            ],
        }));
        expect(metric).toEqual({ value: 4.4, unit: "degrau", label: "degrau 4,4" });
    });
    it("escada sem degrau fechado cai para a carga", () => {
        const metric = recordMetric(record({
            sets: [set({ reps: 1, loadKg: 30, ladder: { step: 0, partial: 1 } })],
        }));
        expect(metric).toEqual({ value: 30, unit: "kg", label: "30 kg" });
    });
    it("cluster pelo maior total de reps da série (nome ou parâmetro)", () => {
        const byName = recordMetric(record({
            techniques: [{ id: 3, name: "Cluster" }],
            sets: [set({ reps: 15, loadKg: 40 }), set({ reps: 21, loadKg: 40 })],
        }));
        expect(byName).toEqual({ value: 21, unit: "reps", label: "21 reps" });
        const byParams = recordMetric(record({
            techniques: [{ id: 3, name: "Blocos", params: { blockReps: 3 } }],
            sets: [set({ reps: 12, loadKg: 40 })],
        }));
        expect(byParams?.value).toBe(12);
        expect(recordMetric(record({
            techniques: [{ id: 3, name: "Cluster" }],
            sets: [set({ reps: null, loadKg: 40 })],
        }))).toBeNull();
    });
    it("peso corporal por reps, tempo por segundos, sem carga por reps", () => {
        expect(recordMetric(record({
            modality: "peso corporal",
            sets: [set({ reps: 12 }), set({ reps: 15, loadKg: 10 })],
        }))).toEqual({ value: 15, unit: "reps", label: "15 reps" });
        expect(recordMetric(record({
            modality: "tempo", sets: [set({ reps: 45 })],
        }))).toEqual({ value: 45, unit: "s", label: "45 s" });
        expect(recordMetric(record({
            modality: null, sets: [set({ reps: 8 })],
        }))).toEqual({ value: 8, unit: "reps", label: "8 reps" });
    });
    it("sem série válida não tem métrica", () => {
        expect(recordMetric(record({ sets: [] }))).toBeNull();
        expect(recordMetric(record({
            sets: [set({ kind: "warmup", reps: 10, loadKg: 20 })],
        }))).toBeNull();
        expect(recordMetric(record({
            modality: "peso corporal", sets: [set({ reps: null })],
        }))).toBeNull();
    });
    it("pontos do gráfico em ordem cronológica, sem os sem métrica", () => {
        const records = [
            record({ id: "new", recordedOn: "2026-12-22", sets: [set({ reps: 8, loadKg: 70 })] }),
            record({ id: "old", recordedOn: "2026-12-18", sets: [set({ reps: 8, loadKg: 60 })] }),
            record({ id: "blank", recordedOn: "2026-12-20", sets: [] }),
        ];
        const points = chartPoints(records);
        expect(points.map((p) => p.record.id)).toEqual(["old", "new"]);
        expect(points.map((p) => p.metric.value)).toEqual([60, 70]);
    });
});
describe("máxima e reset", () => {
    const resets = [
        { exerciseId: 1, comboKey: "2", resetAt: "2026-12-19T00:00:00.000Z" },
        { exerciseId: 1, comboKey: "2", resetAt: "2026-12-21T00:00:00.000Z" },
        { exerciseId: 1, comboKey: "", resetAt: "2026-12-22T00:00:00.000Z" },
        { exerciseId: 2, comboKey: "2", resetAt: "2026-12-23T00:00:00.000Z" },
    ];
    it("reset vigente é o mais recente da combinação", () => {
        expect(latestReset(resets, 1, "2")?.resetAt).toBe("2026-12-21T00:00:00.000Z");
        expect(latestReset(resets, 1, "5")).toBeNull();
    });
    it("sem reset tudo conta; com reset só depois dele", () => {
        const before = record({ recordedAt: "2026-12-20T12:00:00.000Z" });
        const after = record({ recordedAt: "2026-12-22T12:00:00.000Z" });
        const reset = latestReset(resets, 1, "2");
        expect(countsAfterReset(before, null)).toBe(true);
        expect(countsAfterReset(before, reset)).toBe(false);
        expect(countsAfterReset(after, reset)).toBe(true);
    });
    it("máxima mostra o registro; empate fica com o mais antigo", () => {
        const records = [
            record({ id: "a", recordedOn: "2026-12-18", sets: [set({ reps: 8, loadKg: 80 })] }),
            record({ id: "b", recordedOn: "2026-12-20", sets: [set({ reps: 8, loadKg: 80 })] }),
            record({ id: "c", recordedOn: "2026-12-22", sets: [set({ reps: 8, loadKg: 75 })] }),
        ];
        const max = historyMaximum(records, null);
        expect(max?.metric.value).toBe(80);
        expect(max?.record.id).toBe("a");
    });
    it("reset corta a máxima antiga sem apagar histórico", () => {
        const records = [
            record({
                id: "old", recordedOn: "2026-12-18",
                recordedAt: "2026-12-18T12:00:00.000Z",
                sets: [set({ reps: 8, loadKg: 100 })],
            }),
            record({
                id: "new", recordedOn: "2026-12-22",
                recordedAt: "2026-12-22T12:00:00.000Z",
                sets: [set({ reps: 8, loadKg: 70 })],
            }),
        ];
        const reset = { exerciseId: 1, comboKey: "", resetAt: "2026-12-21T00:00:00.000Z" };
        expect(historyMaximum(records, reset)?.record.id).toBe("new");
        expect(historyMaximum(records, {
            ...reset, resetAt: "2026-12-23T00:00:00.000Z",
        })).toBeNull();
        expect(historyMaximum([], null)).toBeNull();
    });
});
describe("lista de máximas por exercício", () => {
    const exercises = [
        { id: 1, name: "Supino Reto" },
        { id: 2, name: "Agachamento" },
        { id: 3, name: "Supino Reto" },
        { id: 4, name: "Sem Registro" },
    ];
    it("só quem tem registro feito, ordenado pelo nome, com máxima e combinações", () => {
        const records = [
            record({
                id: "s1", exerciseId: 1, recordedOn: "2026-12-18",
                recordedAt: "2026-12-18T12:00:00.000Z",
                sets: [set({ reps: 10, loadKg: 60 })],
            }),
            record({
                id: "s2", exerciseId: 1, recordedOn: "2026-12-22",
                recordedAt: "2026-12-22T12:00:00.000Z", techniques: [pico],
                sets: [set({ reps: 10, loadKg: 80 })],
            }),
            record({
                id: "a1", exerciseId: 2, recordedOn: "2026-12-20",
                sets: [set({ reps: 8, loadKg: 100 })],
            }),
            // Não contam: em andamento, dia pulado e exercício sem feito.
            record({ id: "x1", exerciseId: 4, status: "in_progress" }),
            record({ id: "x2", exerciseId: 2, dayStatus: "skipped",
                sets: [set({ reps: 8, loadKg: 300 })] }),
            // Fora do catálogo entregue: entra com nome de reserva.
            record({ id: "o1", exerciseId: 9, recordedOn: "2026-12-19",
                sets: [set({ reps: 12, loadKg: null })], modality: "peso corporal" }),
        ];
        const summaries = exerciseMaximumSummaries(records, [], exercises);
        expect(summaries.map((s) => s.name)).toEqual([
            "Agachamento", "Exercício 9", "Supino Reto",
        ]);
        const supino = summaries[2];
        expect(supino.recordCount).toBe(2);
        expect(supino.comboCount).toBe(2);
        expect(supino.latestOn).toBe("2026-12-22");
        expect(supino.maximum?.metric.label).toBe("80 kg");
        expect(supino.maximum?.record.id).toBe("s2");
        expect(supino.maximum?.comboKey).toBe("2");
        expect(supino.maximum?.comboLabel).toBe("⚠️ Contração de Pico");
        expect(summaries[1].maximum?.metric.label).toBe("12 reps");
        expect(summaries[0].maximum?.metric.label).toBe("100 kg");
    });
    it("reset de uma combinação não esconde a máxima da outra; empate fica com a mais antiga", () => {
        const records = [
            record({
                id: "old", exerciseId: 1, recordedOn: "2026-12-18",
                recordedAt: "2026-12-18T12:00:00.000Z",
                sets: [set({ reps: 10, loadKg: 80 })],
            }),
            record({
                id: "tied", exerciseId: 1, recordedOn: "2026-12-22",
                recordedAt: "2026-12-22T12:00:00.000Z", techniques: [pico],
                sets: [set({ reps: 10, loadKg: 80 })],
            }),
            record({
                id: "same-name", exerciseId: 3, recordedOn: "2026-12-21",
                sets: [set({ reps: 10, loadKg: 40 })],
            }),
        ];
        const tied = exerciseMaximumSummaries(records, [], exercises);
        // Mesmo nome: desempate pelo id.
        expect(tied.map((s) => s.exerciseId)).toEqual([1, 3]);
        expect(tied[0].maximum?.record.id).toBe("old");
        const afterReset = exerciseMaximumSummaries(records, [
            { exerciseId: 1, comboKey: "", resetAt: "2026-12-21T00:00:00.000Z" },
        ], exercises);
        expect(afterReset[0].maximum?.record.id).toBe("tied");
        const allReset = exerciseMaximumSummaries(records, [
            { exerciseId: 1, comboKey: "", resetAt: "2026-12-23T00:00:00.000Z" },
            { exerciseId: 1, comboKey: "2", resetAt: "2026-12-23T00:00:00.000Z" },
        ], exercises);
        expect(allReset[0].maximum).toBeNull();
        expect(allReset[0].recordCount).toBe(2);
    });
    it("registro sem métrica entra sem máxima; lista vazia sem feitos", () => {
        const summaries = exerciseMaximumSummaries([
            record({ id: "n1", exerciseId: 2, sets: [set({ reps: null, loadKg: null })] }),
        ], [], exercises);
        expect(summaries).toHaveLength(1);
        expect(summaries[0].maximum).toBeNull();
        expect(summaries[0].comboCount).toBe(1);
        expect(exerciseMaximumSummaries([], [], exercises)).toEqual([]);
    });
});
describe("volume", () => {
    const records = [
        record({
            muscleGroup: "Peitoral",
            sets: [
                set({ kind: "warmup", reps: 15, loadKg: 20 }),
                set({ reps: 10, loadKg: 60, drops: [{ reps: 8, loadKg: 45, pauseSec: 0 }] }),
                set({ kind: "other_side", reps: 10, loadKg: 60 }),
                set({ kind: "extra", reps: 5, loadKg: 50 }),
            ],
        }),
        record({
            muscleGroup: "Ombro",
            sets: [set({ reps: 10, loadKg: 30 })],
        }),
        record({
            muscleGroup: null,
            sets: [set({ reps: 10, loadKg: 10 })],
        }),
        record({
            muscleGroup: "Abdômen", modality: "peso corporal",
            sets: [set({ reps: 20, loadKg: 5 })],
        }),
        record({
            status: "in_progress", sets: [set({ reps: 10, loadKg: 100 })],
        }),
        record({
            dayStatus: "skipped", sets: [set({ reps: 10, loadKg: 100 })],
        }),
    ];
    it("soma válidas com quedas, outro lado e extra; fora o resto", () => {
        // 10×60 + 8×45 + 10×60 + 5×50 + 10×30 + 10×10
        expect(historyVolume(records)).toBe(600 + 360 + 600 + 250 + 300 + 100);
        expect(historyVolume([])).toBe(0);
    });
    it("por grupo muscular, maior → menor, zero fora, sem grupo nomeado", () => {
        expect(volumeByMuscleGroup(records)).toEqual([
            { muscleGroup: "Peitoral", volume: 1810 },
            { muscleGroup: "Ombro", volume: 300 },
            { muscleGroup: "Sem grupo", volume: 100 },
        ]);
        const tie = volumeByMuscleGroup([
            record({ muscleGroup: "Tríceps", sets: [set({ reps: 10, loadKg: 10 })] }),
            record({ muscleGroup: "Bíceps", sets: [set({ reps: 10, loadKg: 10 })] }),
        ]);
        expect(tie.map((v) => v.muscleGroup)).toEqual(["Bíceps", "Tríceps"]);
    });
});
describe("dias e semana do histórico", () => {
    const day = (partial) => ({
        id: "d1", executionId: "e1", weekNumber: 1,
        plannedDate: "2026-12-20", status: "completed", comment: "",
        ...partial,
    });
    it("só dias com registro feito, recente → antigo, com volume e séries", () => {
        const days = [
            day({ id: "old", plannedDate: "2026-12-18", weekNumber: 1 }),
            day({ id: "new", plannedDate: "2026-12-21", weekNumber: 2 }),
            day({ id: "skipped", plannedDate: "2026-12-22", status: "skipped" }),
            day({ id: "empty", plannedDate: "2026-12-23", status: "pending" }),
        ];
        const byDay = {
            old: [record({
                    recordedOn: "2026-12-18",
                    sets: [set({ reps: 10, loadKg: 50 }), set({ kind: "warmup", reps: 10, loadKg: 20 })],
                })],
            new: [
                record({ recordedOn: "2026-12-21", sets: [set({ reps: 10, loadKg: 60 })] }),
                record({ recordedOn: "2026-12-21", status: "in_progress" }),
            ],
            skipped: [record({ recordedOn: "2026-12-22", dayStatus: "skipped" })],
            empty: [record({ recordedOn: "2026-12-23", status: "skipped" })],
        };
        const summaries = historyDaySummaries(days, (d) => byDay[d.id]);
        expect(summaries.map((s) => s.day.id)).toEqual(["new", "old"]);
        expect(summaries[0].exerciseCount).toBe(1);
        expect(summaries[0].setCount).toBe(1);
        expect(summaries[0].volume).toBe(600);
        expect(summaries[1].setCount).toBe(1); // aquecimento fora
        expect(summaries[1].muscleVolumes).toEqual([
            { muscleGroup: "Peitoral", volume: 500 },
        ]);
    });
    it("desempate por data planejada e id", () => {
        const days = [
            day({ id: "a", plannedDate: "2026-12-20" }),
            day({ id: "b", plannedDate: "2026-12-21" }),
            day({ id: "c", plannedDate: "2026-12-21" }),
        ];
        const summaries = historyDaySummaries(days, () => [
            record({ recordedOn: "2026-12-21" }),
        ]);
        expect(summaries.map((s) => s.day.id)).toEqual(["c", "b", "a"]);
    });
    it("resumo da semana soma dias, volume e grupos daquela semana", () => {
        const days = [
            day({ id: "d1", weekNumber: 1, plannedDate: "2026-12-20", rating: 5 }),
            day({ id: "d2", weekNumber: 1, plannedDate: "2026-12-22", rating: 4 }),
            day({ id: "d3", weekNumber: 2, plannedDate: "2026-12-27" }),
            day({ id: "other", executionId: "e2", weekNumber: 1, plannedDate: "2026-12-21" }),
        ];
        const byDay = {
            d1: [record({ muscleGroup: "Peitoral", sets: [set({ reps: 10, loadKg: 50 })] })],
            d2: [record({ muscleGroup: "Ombro", sets: [set({ reps: 10, loadKg: 30 })] })],
            d3: [record({ sets: [set({ reps: 10, loadKg: 90 })] })],
            other: [record({ sets: [set({ reps: 10, loadKg: 90 })] })],
        };
        const summaries = historyDaySummaries(days, (d) => byDay[d.id]);
        expect(historyWeekSummary(summaries, "e1", 1)).toEqual({
            executionId: "e1", weekNumber: 1, dayCount: 2, volume: 800,
            muscleVolumes: [
                { muscleGroup: "Peitoral", volume: 500 },
                { muscleGroup: "Ombro", volume: 300 },
            ],
            averageRating: 4.5,
        });
        expect(historyWeekSummary(summaries, "e1", 9)).toEqual({
            executionId: "e1", weekNumber: 9, dayCount: 0, volume: 0,
            muscleVolumes: [], averageRating: null,
        });
    });
});
describe("resumo da planilha concluída", () => {
    const day = (weekNumber, status, plannedDate = "2026-10-04", rating = null) => ({ weekNumber, status, plannedDate, rating });
    it("tudo feito: 100%, período, somas e novas máximas", () => {
        const days = [
            day(1, "completed", "2026-10-04", 5), day(1, "completed", "2026-10-05", 4),
            day(2, "completed", "2026-12-24"), day(2, "completed", "2026-12-25"),
        ];
        const records = [
            // Primeira marca da combinação estabelece, não conta.
            record({ recordedOn: "2026-10-04", sets: [
                    set({ kind: "warmup", reps: 15, loadKg: 20 }),
                    set({ reps: 10, loadKg: 50, drops: [{ reps: 8, loadKg: 40, pauseSec: 0 }] }),
                    set({ kind: "other_side", reps: 10, loadKg: 50 }),
                ] }),
            // Empate não conta; reps/volume somam quedas e outro lado.
            record({ recordedOn: "2026-10-05", sets: [set({ reps: 10, loadKg: 50 })] }),
            // Superou: conta 1. Outra combinação estabelece a dela.
            record({ recordedOn: "2026-12-24", sets: [set({ reps: 8, loadKg: 55 })] }),
            record({ recordedOn: "2026-12-24", techniques: [pico],
                sets: [set({ reps: 8, loadKg: 70 })] }),
            // Peso corporal: reps contam, volume não; superar reps conta.
            record({ exerciseId: 9, modality: "peso corporal", recordedOn: "2026-12-24",
                sets: [set({ reps: 12, loadKg: null })] }),
            record({ exerciseId: 9, modality: "peso corporal", recordedOn: "2026-12-25",
                sets: [set({ kind: "extra", reps: 15, loadKg: null })] }),
            // Fora das somas: em andamento e dia pulado.
            record({ status: "in_progress", recordedOn: "2026-12-25",
                sets: [set({ reps: 99, loadKg: 999 })] }),
            record({ dayStatus: "skipped", recordedOn: "2026-12-25",
                sets: [set({ reps: 99, loadKg: 999 })] }),
        ];
        expect(planCompletionSummary(days, records, 2)).toEqual({
            totalWorkouts: 4, completedWorkouts: 4, skippedWorkouts: 0,
            incompleteWorkouts: 0, percent: 100,
            closedWeeks: 2, totalWeeks: 2,
            firstOn: "2026-10-04", lastOn: "2026-12-25",
            records: 6, sets: 7, reps: 81,
            volume: 10 * 50 + 8 * 40 + 10 * 50 + 10 * 50 + 8 * 55 + 8 * 70,
            newMaximums: 2, averageRating: 4.5,
        });
    });
    it("parte pulada: porcentagem arredondada e semanas", () => {
        const days = [
            ...Array.from({ length: 60 }, () => day(1, "completed")),
            ...Array.from({ length: 10 }, () => day(2, "skipped")),
            day(2, "incomplete"), day(2, "incomplete"),
        ];
        const summary = planCompletionSummary(days, [], 3);
        expect(summary.totalWorkouts).toBe(72);
        expect(summary.completedWorkouts).toBe(60);
        expect(summary.skippedWorkouts).toBe(10);
        expect(summary.incompleteWorkouts).toBe(2);
        expect(summary.percent).toBe(83);
        // Semana 3 sem dia na execução não fecha, mas fica no total.
        expect(summary.closedWeeks).toBe(2);
        expect(summary.totalWeeks).toBe(3);
        // Sem registro feito, período cai para os dias concluídos.
        expect(summary.firstOn).toBe("2026-10-04");
        expect(summary.lastOn).toBe("2026-10-04");
        expect(summary.records).toBe(0);
        expect(summary.newMaximums).toBe(0);
    });
    it("sem dias nem registros: zeros e período nulo", () => {
        expect(planCompletionSummary([], [], 0)).toEqual({
            totalWorkouts: 0, completedWorkouts: 0, skippedWorkouts: 0,
            incompleteWorkouts: 0, percent: 0, closedWeeks: 0, totalWeeks: 0,
            firstOn: null, lastOn: null, records: 0, sets: 0, reps: 0,
            volume: 0, newMaximums: 0, averageRating: null,
        });
        // Semana pendente não fecha.
        const pending = planCompletionSummary([day(1, "pending")], [], 1);
        expect(pending.closedWeeks).toBe(0);
        expect(pending.firstOn).toBeNull();
    });
});
describe("filtro de data e busca do Histórico de Treino", () => {
    const day = (partial) => ({
        id: "d1", executionId: "e1", weekNumber: 1,
        plannedDate: "2026-12-20", status: "completed", comment: "",
        ...partial,
    });
    const summaries = historyDaySummaries([
        day({ id: "recent", plannedDate: "2026-12-29", comment: "Dia forte", rating: 5 }),
        day({ id: "week", plannedDate: "2026-12-24", rating: 3 }),
        day({ id: "old", plannedDate: "2026-11-10" }),
    ], (d) => [record({
            recordedOn: d.plannedDate,
            muscleGroup: d.id === "old" ? "Ombro" : "Peitoral",
            sets: [set({ reps: 10, loadKg: d.id === "old" ? 30 : 50 })],
        })]);
    const textOf = (s) => `Protocol Black ${s.day.comment} Supino Reto`;
    const ids = (list) => list.map((s) => s.day.id);
    it("período pela data real do dia, busca combinando", () => {
        expect(ids(filterHistoryDaySummaries(summaries, { from: null, toExclusive: null }, "", textOf)))
            .toEqual(["recent", "week", "old"]);
        expect(ids(filterHistoryDaySummaries(summaries, { from: "2026-12-29", toExclusive: "2026-12-30" }, "", textOf)))
            .toEqual(["recent"]);
        expect(ids(filterHistoryDaySummaries(summaries, { from: "2026-12-23", toExclusive: "2026-12-30" }, "supino", textOf)))
            .toEqual(["recent", "week"]);
        // Busca sem acento/caixa sobre comentário/planilha/exercício.
        expect(ids(filterHistoryDaySummaries(summaries, { from: null, toExclusive: null }, "FORTE", textOf)))
            .toEqual(["recent"]);
        expect(ids(filterHistoryDaySummaries(summaries, { from: "2026-12-23", toExclusive: "2026-12-30" }, "nada", textOf)))
            .toEqual([]);
    });
    it("resumo do período só soma os dias filtrados", () => {
        const filtered = filterHistoryDaySummaries(summaries, { from: "2026-12-23", toExclusive: "2026-12-30" }, "", textOf);
        expect(historyPeriodSummary(filtered)).toEqual({
            dayCount: 2, volume: 1000,
            muscleVolumes: [{ muscleGroup: "Peitoral", volume: 1000 }],
            averageRating: 4,
        });
        expect(historyPeriodSummary([])).toEqual({
            dayCount: 0, volume: 0, muscleVolumes: [], averageRating: null,
        });
    });
});
