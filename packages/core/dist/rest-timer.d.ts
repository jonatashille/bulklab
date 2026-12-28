/**
 * Regras puras do relógio de descanso (especificação de Jonatas em
 * 28/12/2026): botões fixos de tempo, tempo sugerido pela planilha
 * nascendo no maior valor da faixa, ajuste de ±15s sem ficar
 * negativo e barra de progresso proporcional ao tempo restante.
 */
/** Botões de tempo do relógio, em segundos. Um só fica selecionado. */
export declare const REST_TIMER_PRESETS: readonly number[];
/** Passo dos botões de ajuste ao lado do relógio. */
export declare const REST_TIMER_STEP_SEC = 15;
/**
 * Tempo de descanso sugerido pela planilha para o exercício aberto.
 * Faixa (ex.: 60–90s) nasce no MAIOR tempo; só o mínimo preenchido
 * vale como tempo único; descanso do conjunto (bi/tri-set) tem
 * prioridade sobre o descanso individual. Sem nada prescrito, null.
 */
export declare function suggestedRestSeconds(input: {
    restMin?: number | null;
    restMax?: number | null;
    groupRestSec?: number | null;
}): number | null;
/** Ajuste de ±15s (ou qualquer passo): o restante nunca fica negativo. */
export declare function adjustRemainingSeconds(remainingSec: number, deltaSec: number): number;
/**
 * Fração da barra de progresso: 1 no início, diminuindo até 0.
 * Restante acima do total (depois de um +15s) satura em 1; total
 * inválido ou restante zerado/negativo dá 0.
 */
export declare function restTimerProgress(remainingSec: number, totalSec: number): number;
/** Relógio em MM:SS, sempre com dois dígitos de cada lado. */
export declare function formatRestClock(totalSec: number): string;
