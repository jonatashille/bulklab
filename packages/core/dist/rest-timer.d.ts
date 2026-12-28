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
/** Fase do relógio de descanso. */
export type RestTimerPhase = "idle" | "running" | "paused" | "finished";
/**
 * Bolha flutuante do descanso (pedido de Jonatas em 28/12/2026):
 * fechar o exercício com o descanso correndo — ou pausado com tempo
 * restante — mostra a bolha só com o tempo; tocar nela volta ao
 * exercício. Com a folha aberta ela some (o relógio completo está
 * na tela) e, ao zerar/parar, some também.
 */
export declare function restBubbleVisible(phase: RestTimerPhase, remainingSec: number, sheetVisible: boolean): boolean;
/** Posição da bolha em px a partir do canto superior esquerdo. */
export interface RestBubblePosition {
    x: number;
    y: number;
}
/**
 * Mantém a bolha inteira dentro da tela (com uma margem), mesmo
 * depois de arrastar para fora, girar o aparelho ou reabrir numa
 * tela menor do que aquela em que a posição foi salva.
 */
export declare function clampRestBubblePosition(position: RestBubblePosition, viewportWidth: number, viewportHeight: number, bubbleWidth: number, bubbleHeight: number, margin?: number): RestBubblePosition;
/** Posição salva da bolha: lê o que `restBubblePositionValue` gravou. */
export declare function parseRestBubblePosition(raw: string | null | undefined): RestBubblePosition | null;
/** Valor para salvar a posição da bolha no aparelho. */
export declare function restBubblePositionValue(position: RestBubblePosition): string;
/** Harmônicos de cada apito: fundamental quadrada + parciais agudas. */
export interface RestBeepPartial {
    multiple: number;
    gain: number;
    wave: "sine" | "square";
}
/**
 * Timbre dos apitos (28/12/2026: Jonatas achou os antigos — seno de
 * 660/880 Hz — baixos na academia com música). Fundamental quadrada
 * aguda com harmônicos em 2× e 3× corta o ruído ambiente bem melhor
 * que um seno puro; os ganhos somam pouco acima de 1 e o compressor
 * do Web Audio segura o pico sem distorcer a ponto de quebrar.
 */
export declare const REST_BEEP_PARTIALS: readonly RestBeepPartial[];
/** Um apito do descanso: quando, por quanto tempo e em que altura. */
export interface RestBeep {
    offsetSec: number;
    durationSec: number;
    frequencyHz: number;
    /** Pico do envelope (0–1): o fim vai no máximo que o sistema dá. */
    peakGain: number;
}
/**
 * Padrão de apitos agendado ao iniciar/retomar/ajustar: 1 apito
 * faltando 5s (se ainda faltam mais de 5s) e, ao zerar, 2 curtos +
 * 1 longo. Aviso mais grave que o fim, para distinguir de ouvido.
 */
export declare function restBeepPlan(seconds: number): RestBeep[];
