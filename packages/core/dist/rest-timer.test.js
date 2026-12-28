import { describe, expect, it } from "vitest";
import { INITIAL_REST_BUBBLE_FLAGS, REST_BEEP_PARTIALS, REST_TIMER_PRESETS, REST_TIMER_STEP_SEC, adjustRemainingSeconds, clampRestBubblePosition, formatRestClock, nextRestBubbleFlags, parseRestBubblePosition, restBeepPlan, restBubbleMode, restBubblePositionValue, restTimerProgress, suggestedRestSeconds, } from "./rest-timer.js";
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
    it("bolha aparece ao fechar o exercício correndo ou pausado", () => {
        const flags = INITIAL_REST_BUBBLE_FLAGS;
        expect(restBubbleMode("running", 42, false, flags)).toBe("running");
        expect(restBubbleMode("paused", 42, false, flags)).toBe("paused");
    });
    it("bolha some com a folha aberta, parado, zerado ou inválido", () => {
        const flags = INITIAL_REST_BUBBLE_FLAGS;
        expect(restBubbleMode("running", 42, true, flags)).toBe("hidden");
        expect(restBubbleMode("paused", 42, true, flags)).toBe("hidden");
        expect(restBubbleMode("idle", 60, false, flags)).toBe("hidden");
        // Zerou sem alerta (dentro da tela ou já visto): sem bolha.
        expect(restBubbleMode("finished", 0, false, flags)).toBe("hidden");
        expect(restBubbleMode("running", 0, false, flags)).toBe("hidden");
        expect(restBubbleMode("paused", 0, false, flags)).toBe("hidden");
        expect(restBubbleMode("running", Number.NaN, false, flags)).toBe("hidden");
        expect(restBubbleMode("paused", Number.NaN, false, flags)).toBe("hidden");
    });
    it("zerar fora da tela mantém a bolha em 00:00 piscando", () => {
        const alert = nextRestBubbleFlags(INITIAL_REST_BUBBLE_FLAGS, { type: "finished", sheetVisible: false });
        expect(alert).toEqual({ dismissed: false, finishedAlert: true });
        expect(restBubbleMode("finished", 0, false, alert)).toBe("finished");
        // Com a folha aberta, o relógio completo manda: sem duplicar.
        expect(restBubbleMode("finished", 0, true, alert)).toBe("hidden");
    });
    it("zerar dentro da tela do exercício não levanta alerta", () => {
        const flags = nextRestBubbleFlags(INITIAL_REST_BUBBLE_FLAGS, { type: "finished", sheetVisible: true });
        expect(flags).toEqual({ dismissed: false, finishedAlert: false });
        // Fechar o exercício depois de ver o 00:00: bolha não aparece.
        const closed = nextRestBubbleFlags(flags, { type: "sheet-closed" });
        expect(restBubbleMode("finished", 0, false, closed)).toBe("hidden");
    });
    it("✕ esconde a bolha sem parar a contagem; reabrir e fechar traz de volta", () => {
        const dismissed = nextRestBubbleFlags(INITIAL_REST_BUBBLE_FLAGS, { type: "dismissed" });
        expect(dismissed).toEqual({ dismissed: true, finishedAlert: false });
        expect(restBubbleMode("running", 42, false, dismissed)).toBe("hidden");
        expect(restBubbleMode("paused", 42, false, dismissed)).toBe("hidden");
        // Reabriu o exercício (viu o relógio) e fechou de novo: volta.
        const reopened = nextRestBubbleFlags(dismissed, { type: "sheet-opened" });
        expect(reopened).toEqual(INITIAL_REST_BUBBLE_FLAGS);
        const closedAgain = nextRestBubbleFlags(reopened, { type: "sheet-closed" });
        expect(restBubbleMode("running", 30, false, closedAgain)).toBe("running");
    });
    it("✕ também encerra o 00:00 piscando", () => {
        const alert = { dismissed: false, finishedAlert: true };
        const dismissed = nextRestBubbleFlags(alert, { type: "dismissed" });
        expect(restBubbleMode("finished", 0, false, dismissed)).toBe("hidden");
    });
    it("zerar com a bolha escondida no ✕ não ressuscita a bolha", () => {
        const dismissed = nextRestBubbleFlags(INITIAL_REST_BUBBLE_FLAGS, { type: "dismissed" });
        const finished = nextRestBubbleFlags(dismissed, { type: "finished", sheetVisible: false });
        expect(finished).toEqual({ dismissed: true, finishedAlert: false });
        expect(restBubbleMode("finished", 0, false, finished)).toBe("hidden");
    });
    it("tocar na bolha, abrir a folha, começar ou parar limpam o alerta", () => {
        const alert = { dismissed: false, finishedAlert: true };
        for (const event of [
            { type: "tapped" }, { type: "sheet-opened" },
            { type: "started" }, { type: "stopped" },
        ]) {
            expect(nextRestBubbleFlags(alert, event))
                .toEqual({ dismissed: false, finishedAlert: false });
        }
        // Fechar a folha não mexe nos sinais: é aí que a bolha aparece.
        expect(nextRestBubbleFlags(alert, { type: "sheet-closed" })).toBe(alert);
    });
    it("posição da bolha fica inteira dentro da tela", () => {
        // Celular 390×844, bolha 88×60, margem padrão de 8px.
        expect(clampRestBubblePosition({ x: 40, y: 300 }, 390, 844, 88, 60))
            .toEqual({ x: 40, y: 300 });
        expect(clampRestBubblePosition({ x: -50, y: -20 }, 390, 844, 88, 60))
            .toEqual({ x: 8, y: 8 });
        expect(clampRestBubblePosition({ x: 999, y: 999 }, 390, 844, 88, 60))
            .toEqual({ x: 294, y: 776 });
        expect(clampRestBubblePosition({ x: 40.6, y: 300.4 }, 390, 844, 88, 60))
            .toEqual({ x: 41, y: 300 });
        // Tela menor que a bolha: encosta na margem, sem sumir.
        expect(clampRestBubblePosition({ x: 40, y: 40 }, 80, 50, 88, 60))
            .toEqual({ x: 8, y: 8 });
        expect(clampRestBubblePosition({ x: 0, y: 0 }, 390, 844, 88, 60, 16))
            .toEqual({ x: 16, y: 16 });
    });
    it("posição da bolha salva e relê; lixo salvo é ignorado", () => {
        expect(parseRestBubblePosition(restBubblePositionValue({ x: 40.6, y: 300.4 })))
            .toEqual({ x: 41, y: 300 });
        expect(parseRestBubblePosition(null)).toBeNull();
        expect(parseRestBubblePosition(undefined)).toBeNull();
        expect(parseRestBubblePosition("")).toBeNull();
        expect(parseRestBubblePosition("não é json")).toBeNull();
        expect(parseRestBubblePosition('{"x":40}')).toBeNull();
        expect(parseRestBubblePosition('{"x":"40","y":300}')).toBeNull();
        expect(parseRestBubblePosition('{"x":null,"y":300}')).toBeNull();
    });
    it("apitos: 1 faltando 5s, 2 curtos + 1 longo ao zerar, no máximo", () => {
        const plan = restBeepPlan(60);
        expect(plan.map((b) => b.offsetSec)).toEqual([55, 60, 60.24, 60.48]);
        expect(plan.map((b) => b.durationSec)).toEqual([0.22, 0.16, 0.16, 0.8]);
        // Agudos e estridentes, fim mais alto que o aviso e no pico 1.
        expect(plan.map((b) => b.frequencyHz)).toEqual([1760, 2093, 2093, 2093]);
        expect(plan.map((b) => b.peakGain)).toEqual([0.95, 1, 1, 1]);
    });
    it("apitos sem aviso quando já faltam 5s ou menos", () => {
        expect(restBeepPlan(5).map((b) => b.offsetSec)).toEqual([5, 5.24, 5.48]);
        expect(restBeepPlan(0).map((b) => b.offsetSec)).toEqual([0, 0.24, 0.48]);
        expect(restBeepPlan(-10).map((b) => b.offsetSec)).toEqual([0, 0.24, 0.48]);
    });
    it("timbre dos apitos tem harmônicos agudos somando perto do teto", () => {
        expect(REST_BEEP_PARTIALS.map((p) => p.multiple)).toEqual([1, 2, 3]);
        expect(REST_BEEP_PARTIALS[0].wave).toBe("square");
        const totalGain = REST_BEEP_PARTIALS.reduce((sum, p) => sum + p.gain, 0);
        expect(totalGain).toBeGreaterThan(1);
        expect(totalGain).toBeLessThan(1.2);
    });
});
