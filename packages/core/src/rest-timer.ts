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
