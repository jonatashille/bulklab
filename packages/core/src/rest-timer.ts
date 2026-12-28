/**
 * Regras puras do relógio de descanso (especificação de Jonatas em
 * 28/12/2026): botões fixos de tempo, tempo sugerido pela planilha
 * nascendo no maior valor da faixa, ajuste de ±15s sem ficar
 * negativo e barra de progresso proporcional ao tempo restante.
 */

/** Botões de tempo do relógio, em segundos. Um só fica selecionado. */
export const REST_TIMER_PRESETS: readonly number[] = [30, 60, 90, 120];

/** Passo dos botões de ajuste ao lado do relógio. */
export const REST_TIMER_STEP_SEC = 15;

function validSeconds(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

/**
 * Tempo de descanso sugerido pela planilha para o exercício aberto.
 * Faixa (ex.: 60–90s) nasce no MAIOR tempo; só o mínimo preenchido
 * vale como tempo único; descanso do conjunto (bi/tri-set) tem
 * prioridade sobre o descanso individual. Sem nada prescrito, null.
 */
export function suggestedRestSeconds(input: {
  restMin?: number | null;
  restMax?: number | null;
  groupRestSec?: number | null;
}): number | null {
  const group = validSeconds(input.groupRestSec);
  if (group !== null) return group;
  const min = validSeconds(input.restMin);
  const max = validSeconds(input.restMax);
  if (min === null) return max;
  if (max === null) return min;
  return Math.max(min, max);
}

/** Ajuste de ±15s (ou qualquer passo): o restante nunca fica negativo. */
export function adjustRemainingSeconds(remainingSec: number, deltaSec: number): number {
  return Math.max(0, Math.round(remainingSec) + Math.round(deltaSec));
}

/**
 * Fração da barra de progresso: 1 no início, diminuindo até 0.
 * Restante acima do total (depois de um +15s) satura em 1; total
 * inválido ou restante zerado/negativo dá 0.
 */
export function restTimerProgress(remainingSec: number, totalSec: number): number {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return 0;
  if (!Number.isFinite(remainingSec) || remainingSec <= 0) return 0;
  return Math.min(1, remainingSec / totalSec);
}

/** Relógio em MM:SS, sempre com dois dígitos de cada lado. */
export function formatRestClock(totalSec: number): string {
  const seconds = Math.max(0, Math.round(totalSec));
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

/** Fase do relógio de descanso. */
export type RestTimerPhase = "idle" | "running" | "paused" | "finished";

/**
 * Bolha flutuante do descanso (pedido de Jonatas em 28/12/2026):
 * fechar o exercício com o descanso correndo — ou pausado com tempo
 * restante — mostra a bolha só com o tempo; tocar nela volta ao
 * exercício. Com a folha aberta ela some (o relógio completo está
 * na tela) e, ao zerar/parar, some também.
 */
export function restBubbleVisible(
  phase: RestTimerPhase, remainingSec: number, sheetVisible: boolean,
): boolean {
  return !sheetVisible
    && (phase === "running" || phase === "paused")
    && Number.isFinite(remainingSec) && remainingSec > 0;
}

/** Posição da bolha em px a partir do canto superior esquerdo. */
export interface RestBubblePosition { x: number; y: number; }

/**
 * Mantém a bolha inteira dentro da tela (com uma margem), mesmo
 * depois de arrastar para fora, girar o aparelho ou reabrir numa
 * tela menor do que aquela em que a posição foi salva.
 */
export function clampRestBubblePosition(
  position: RestBubblePosition,
  viewportWidth: number, viewportHeight: number,
  bubbleWidth: number, bubbleHeight: number,
  margin = 8,
): RestBubblePosition {
  const maxX = Math.max(margin, viewportWidth - bubbleWidth - margin);
  const maxY = Math.max(margin, viewportHeight - bubbleHeight - margin);
  return {
    x: Math.min(maxX, Math.max(margin, Math.round(position.x))),
    y: Math.min(maxY, Math.max(margin, Math.round(position.y))),
  };
}

/** Posição salva da bolha: lê o que `restBubblePositionValue` gravou. */
export function parseRestBubblePosition(
  raw: string | null | undefined,
): RestBubblePosition | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RestBubblePosition>;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number"
      || !Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null;
    return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
  } catch {
    return null;
  }
}

/** Valor para salvar a posição da bolha no aparelho. */
export function restBubblePositionValue(position: RestBubblePosition): string {
  return JSON.stringify({ x: Math.round(position.x), y: Math.round(position.y) });
}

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
export const REST_BEEP_PARTIALS: readonly RestBeepPartial[] = [
  { multiple: 1, gain: 0.55, wave: "square" },
  { multiple: 2, gain: 0.35, wave: "square" },
  { multiple: 3, gain: 0.18, wave: "sine" },
];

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
export function restBeepPlan(seconds: number): RestBeep[] {
  const total = Math.max(0, seconds);
  return [
    ...(total > 5
      ? [{ offsetSec: total - 5, durationSec: 0.22, frequencyHz: 1760, peakGain: 0.95 }]
      : []),
    { offsetSec: total, durationSec: 0.16, frequencyHz: 2093, peakGain: 1 },
    { offsetSec: total + 0.24, durationSec: 0.16, frequencyHz: 2093, peakGain: 1 },
    { offsetSec: total + 0.48, durationSec: 0.8, frequencyHz: 2093, peakGain: 1 },
  ];
}
