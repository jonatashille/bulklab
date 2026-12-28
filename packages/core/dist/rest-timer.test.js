import { describe, expect, it } from "vitest";
import { REST_TIMER_PRESETS, REST_TIMER_STEP_SEC, adjustRemainingSeconds, formatRestClock, restTimerProgress, suggestedRestSeconds, } from "./rest-timer.js";
describe("relógio de descanso", () => {
    it("botões fixos 30/60/90/120 e passo de 15s", () => {
        expect(REST_TIMER_PRESETS).toEqual([30, 60, 90, 120]);
        expect(REST_TIMER_STEP_SEC).toBe(15);
    });
    it("faixa da planilha nasce no maior tempo", () => {
        expect(suggestedRestSeconds({ restMin: 60, restMax: 90 })).toBe(90);
        expect(suggestedRestSeconds({ restMin: 90, restMax: 60 })).toBe(90);
    });
    it("só o mínimo (ou só o máximo) vale como tempo único", () => {
        expect(suggestedRestSeconds({ restMin: 60 })).toBe(60);
        expect(suggestedRestSeconds({ restMin: 60, restMax: null })).toBe(60);
        expect(suggestedRestSeconds({ restMax: 45 })).toBe(45);
        expect(suggestedRestSeconds({ restMin: null, restMax: 45 })).toBe(45);
    });
    it("descanso do conjunto tem prioridade no bi/tri-set", () => {
        expect(suggestedRestSeconds({ restMin: 60, restMax: 90, groupRestSec: 120 }))
            .toBe(120);
        expect(suggestedRestSeconds({ groupRestSec: 75 })).toBe(75);
    });
    it("sem prescrição ou com valor inválido, não sugere nada", () => {
        expect(suggestedRestSeconds({})).toBeNull();
        expect(suggestedRestSeconds({ restMin: null, restMax: null })).toBeNull();
        expect(suggestedRestSeconds({ restMin: 0, restMax: -30 })).toBeNull();
        expect(suggestedRestSeconds({ restMin: Number.NaN, groupRestSec: 0 })).toBeNull();
        expect(suggestedRestSeconds({ restMin: Number.POSITIVE_INFINITY })).toBeNull();
    });
    it("±15s ajusta o restante sem ficar negativo", () => {
        expect(adjustRemainingSeconds(60, REST_TIMER_STEP_SEC)).toBe(75);
        expect(adjustRemainingSeconds(60, -REST_TIMER_STEP_SEC)).toBe(45);
        expect(adjustRemainingSeconds(10, -REST_TIMER_STEP_SEC)).toBe(0);
        expect(adjustRemainingSeconds(0, -REST_TIMER_STEP_SEC)).toBe(0);
    });
    it("progresso diminui de 1 até 0 e satura depois do +15s", () => {
        expect(restTimerProgress(90, 90)).toBe(1);
        expect(restTimerProgress(45, 90)).toBe(0.5);
        expect(restTimerProgress(105, 90)).toBe(1);
        expect(restTimerProgress(0, 90)).toBe(0);
        expect(restTimerProgress(-5, 90)).toBe(0);
        expect(restTimerProgress(45, 0)).toBe(0);
        expect(restTimerProgress(45, Number.NaN)).toBe(0);
        expect(restTimerProgress(Number.NaN, 90)).toBe(0);
    });
    it("relógio em MM:SS", () => {
        expect(formatRestClock(0)).toBe("00:00");
        expect(formatRestClock(21)).toBe("00:21");
        expect(formatRestClock(90)).toBe("01:30");
        expect(formatRestClock(120)).toBe("02:00");
        expect(formatRestClock(-10)).toBe("00:00");
    });
});
