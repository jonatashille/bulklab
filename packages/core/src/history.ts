// Bloco 4: regras puras do histórico, gráfico, máxima e volume.
// Nada aqui depende de rede; a tela monta os registros a partir do
// snapshot (execuções, dias, registros, exercícios) e estas regras
// decidem o que conta, como ordena e qual número cada registro vale.
import {
  countedSets, ladderMetric, maxLoad, setsReps, setsVolume, techniqueComboKey,
  type DayStatus, type RecordStatus, type RecordedSet,
} from "./execution.js";
import { isIsoDateInRange, type DateRange } from "./audit.js";
import { normalizeText } from "./catalog.js";
import { averageRating } from "./effort.js";

export interface HistoryTechnique {
  id: number;
  name: string;
  params?: Record<string, unknown>;
}

export interface HistoryRecord {
  id: string;
  exerciseId: number;
  status: RecordStatus;
  /** Estado do dia do registro; dia pulado não conta como feito. */
  dayStatus: DayStatus;
  recordedOn: string; // AAAA-MM-DD (data real)
  /** Instante da última gravação, para desempatar e para o reset. */
  recordedAt: string;
  techniques: HistoryTechnique[];
  sets: RecordedSet[];
  comment: string;
  /** Esforço percebido 1–5 (30/12/2026); null = pulou ou antigo. */
  effort?: number | null;
  /** Chave do conjunto bi/tri-set; null = exercício sozinho/extra. */
  effortGroupKey?: string | null;
  muscleGroup: string | null;
  modality: string | null;
}

/**
 * O que conta como feito no histórico: registro concluído ("done")
 * fora de dia pulado. Em andamento e exercício pulado ficam fora do
 * histórico, do gráfico, da máxima e do volume; registro feito em
 * dia incompleto ou ainda pendente conta.
 */
export function isHistoryRecord(record: HistoryRecord): boolean {
  return record.status === "done" && record.dayStatus !== "skipped";
}

function byRecencyDesc(a: HistoryRecord, b: HistoryRecord): number {
  return b.recordedOn.localeCompare(a.recordedOn)
    || b.recordedAt.localeCompare(a.recordedAt)
    || b.id.localeCompare(a.id);
}

/** Histórico do exercício entre planilhas, do mais recente ao antigo. */
export function exerciseHistory(
  records: HistoryRecord[], exerciseId: number,
): HistoryRecord[] {
  return records
    .filter((r) => r.exerciseId === exerciseId && isHistoryRecord(r))
    .sort(byRecencyDesc);
}

/** Chave da combinação exata de técnicas realmente feitas no registro. */
export function recordComboKey(record: HistoryRecord): string {
  return techniqueComboKey(record.techniques.map((t) => t.id));
}

/** Rótulo da combinação: "⚠️ Contração de Pico + Drop-Set" ou "Sem técnica". */
export function comboLabel(techniques: HistoryTechnique[]): string {
  if (techniques.length === 0) return "Sem técnica";
  const names = [...techniques]
    .sort((a, b) => a.id - b.id)
    .map((t) => t.name);
  return `⚠️ ${names.join(" + ")}`;
}

export interface ComboOption {
  key: string;
  label: string;
  count: number;
  latestOn: string;
}

/**
 * Combinações presentes no histórico do exercício, da mais recente
 * para a mais antiga (pelo último registro de cada uma).
 */
export function comboOptions(records: HistoryRecord[]): ComboOption[] {
  const byKey = new Map<string, ComboOption>();
  for (const record of [...records].sort(byRecencyDesc)) {
    const key = recordComboKey(record);
    const existing = byKey.get(key);
    if (existing) existing.count += 1;
    else {
      byKey.set(key, {
        key, label: comboLabel(record.techniques),
        count: 1, latestOn: record.recordedOn,
      });
    }
  }
  return [...byKey.values()];
}

/** Filtra pela combinação exata; null = todas as combinações. */
export function filterByCombo(
  records: HistoryRecord[], comboKey: string | null,
): HistoryRecord[] {
  if (comboKey === null) return records;
  return records.filter((r) => recordComboKey(r) === comboKey);
}

export type MetricUnit = "kg" | "degrau" | "reps" | "s";

export interface RecordMetric {
  value: number;
  unit: MetricUnit;
  /** "80 kg", "degrau 4,5", "21 reps", "45 s". */
  label: string;
}

function formatValue(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function isCluster(record: HistoryRecord): boolean {
  return record.techniques.some((t) =>
    t.name.toLowerCase() === "cluster"
    || typeof t.params?.blockReps === "number");
}

/**
 * Métrica do registro no gráfico e na máxima, sem aquecimento:
 * escada da Tensão Progressiva pelo degrau alcançado; Cluster pelo
 * maior total de reps de uma série; peso corporal por reps (segundos
 * em exercício de tempo); o resto pela maior carga. Registro sem
 * série válida não tem métrica (null).
 */
export function recordMetric(record: HistoryRecord): RecordMetric | null {
  const valid = record.sets.filter((s) => s.kind !== "warmup");
  const ladderSteps = valid
    .filter((s) => s.ladder !== undefined && s.ladder.step > 0)
    .map((s) => ladderMetric(s.ladder!.step, s.ladder!.partial));
  if (ladderSteps.length > 0) {
    const value = Math.max(...ladderSteps);
    return { value, unit: "degrau", label: `degrau ${formatValue(value)}` };
  }
  const reps = valid
    .map((s) => s.reps)
    .filter((r): r is number => r !== null);
  if (isCluster(record)) {
    if (reps.length === 0) return null;
    const value = Math.max(...reps);
    return { value, unit: "reps", label: `${formatValue(value)} reps` };
  }
  const load = maxLoad(record.sets);
  if (record.modality !== "peso corporal" && load !== null) {
    return { value: load, unit: "kg", label: `${formatValue(load)} kg` };
  }
  if (reps.length === 0) return null;
  const value = Math.max(...reps);
  return record.modality === "tempo"
    ? { value, unit: "s", label: `${formatValue(value)} s` }
    : { value, unit: "reps", label: `${formatValue(value)} reps` };
}

export interface ChartPoint {
  record: HistoryRecord;
  metric: RecordMetric;
}

/**
 * Pontos do gráfico em ordem cronológica (antigo → recente), só dos
 * registros com métrica. A combinação já vem filtrada de fora.
 */
export function chartPoints(records: HistoryRecord[]): ChartPoint[] {
  return [...records]
    .sort((a, b) => byRecencyDesc(b, a))
    .flatMap((record) => {
      const metric = recordMetric(record);
      return metric === null ? [] : [{ record, metric }];
    });
}

export interface RecordReset {
  exerciseId: number;
  comboKey: string;
  /** Instante do reset (ISO). Só registro depois dele conta na máxima. */
  resetAt: string;
}

/** Reset vigente da combinação (o mais recente), ou null. */
export function latestReset(
  resets: RecordReset[], exerciseId: number, comboKey: string,
): RecordReset | null {
  const matches = resets
    .filter((r) => r.exerciseId === exerciseId && r.comboKey === comboKey)
    .sort((a, b) => b.resetAt.localeCompare(a.resetAt));
  return matches[0] ?? null;
}

/**
 * Registro conta para a máxima depois do reset? Sem reset, conta.
 * Com reset, só registro gravado depois do instante do reset — o
 * histórico continua inteiro, a referência é que recomeça.
 */
export function countsAfterReset(
  record: HistoryRecord, reset: RecordReset | null,
): boolean {
  return reset === null || record.recordedAt > reset.resetAt;
}

export interface HistoryMaximum {
  metric: RecordMetric;
  record: HistoryRecord;
}

/**
 * Máxima da combinação exata (já filtrada de fora), respeitando o
 * reset. Empate fica com o registro mais antigo que alcançou o valor.
 * null quando nada conta (sem registro, sem métrica ou tudo antes do
 * reset).
 */
export function historyMaximum(
  records: HistoryRecord[], reset: RecordReset | null,
): HistoryMaximum | null {
  let best: HistoryMaximum | null = null;
  for (const point of chartPoints(records)) {
    if (!countsAfterReset(point.record, reset)) continue;
    if (best === null || point.metric.value > best.metric.value) {
      best = { metric: point.metric, record: point.record };
    }
  }
  return best;
}

export interface ExerciseMaximumSummary {
  exerciseId: number;
  name: string;
  /** Registros feitos do exercício (em andamento/pulado fora). */
  recordCount: number;
  /** Combinações exatas de técnica presentes no histórico. */
  comboCount: number;
  /** Data real do registro feito mais recente. */
  latestOn: string;
  /**
   * Maior máxima vigente entre as combinações, cada uma respeitando
   * o próprio reset, com a combinação dela. null quando nenhuma
   * combinação tem máxima (sem métrica ou tudo antes dos resets).
   */
  maximum: (HistoryMaximum & { comboKey: string; comboLabel: string }) | null;
}

/**
 * Lista da aba Histórico de Máximas: só exercício com registro feito,
 * ordenado pelo nome (desempate pelo id). Exercício fora do catálogo
 * entregue entra como "Exercício <id>", para o registro não sumir.
 */
export function exerciseMaximumSummaries(
  records: HistoryRecord[],
  resets: RecordReset[],
  exercises: { id: number; name: string }[],
): ExerciseMaximumSummary[] {
  const nameById = new Map(exercises.map((e) => [e.id, e.name]));
  const byExercise = new Map<number, HistoryRecord[]>();
  for (const record of records) {
    if (!isHistoryRecord(record)) continue;
    const list = byExercise.get(record.exerciseId) ?? [];
    list.push(record);
    byExercise.set(record.exerciseId, list);
  }
  return [...byExercise.entries()]
    .map(([exerciseId, history]) => {
      const options = comboOptions(history);
      let maximum: ExerciseMaximumSummary["maximum"] = null;
      for (const option of options) {
        const candidate = historyMaximum(
          filterByCombo(history, option.key),
          latestReset(resets, exerciseId, option.key),
        );
        if (candidate === null) continue;
        if (maximum === null
          || candidate.metric.value > maximum.metric.value
          || (candidate.metric.value === maximum.metric.value
            && candidate.record.recordedOn < maximum.record.recordedOn)) {
          maximum = {
            ...candidate, comboKey: option.key, comboLabel: option.label,
          };
        }
      }
      return {
        exerciseId,
        name: nameById.get(exerciseId) ?? `Exercício ${exerciseId}`,
        recordCount: history.length,
        comboCount: options.length,
        latestOn: [...history].sort(byRecencyDesc)[0].recordedOn,
        maximum,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")
      || a.exerciseId - b.exerciseId);
}

/**
 * Volume de um conjunto de registros em kg: reps × carga das séries
 * válidas, incluindo quedas, outro lado e extras. Fora aquecimento
 * (regra de setsVolume), peso corporal, registro não feito e dia
 * pulado. Aeróbico/alongamento não são registros e nunca entram.
 */
export function historyVolume(records: HistoryRecord[]): number {
  return records
    .filter((r) => isHistoryRecord(r) && r.modality !== "peso corporal")
    .reduce((acc, r) => acc + setsVolume(r.sets), 0);
}

export interface MuscleVolume {
  muscleGroup: string;
  volume: number;
}

/** Volume por grupo muscular, do maior para o menor; zero fica fora. */
export function volumeByMuscleGroup(
  records: HistoryRecord[],
): MuscleVolume[] {
  const byGroup = new Map<string, number>();
  for (const record of records) {
    const volume = historyVolume([record]);
    if (volume === 0) continue;
    const group = record.muscleGroup ?? "Sem grupo";
    byGroup.set(group, (byGroup.get(group) ?? 0) + volume);
  }
  return [...byGroup.entries()]
    .map(([muscleGroup, volume]) => ({ muscleGroup, volume }))
    .sort((a, b) => b.volume - a.volume
      || a.muscleGroup.localeCompare(b.muscleGroup));
}

export interface HistoryDayLike {
  id: string;
  executionId: string;
  weekNumber: number;
  plannedDate: string;
  status: DayStatus;
  comment: string;
  /** Avaliação do treino 1–5 estrelas (30/12/2026). */
  rating?: number | null;
}

export interface HistoryDaySummary<T extends HistoryDayLike> {
  day: T;
  records: HistoryRecord[];
  exerciseCount: number;
  setCount: number;
  volume: number;
  muscleVolumes: MuscleVolume[];
}

/**
 * Dias treinados para a área Histórico, do mais recente ao mais
 * antigo: dia com pelo menos um registro feito (dia pulado e dia só
 * com registro em andamento/pulado ficam fora). A data de referência
 * é a do registro mais recente do dia; sem registro feito, o dia não
 * aparece. `recordsOf` entrega os registros de cada dia já montados.
 */
export function historyDaySummaries<T extends HistoryDayLike>(
  days: T[],
  recordsOf: (day: T) => HistoryRecord[],
): HistoryDaySummary<T>[] {
  return days
    .map((day) => {
      const records = recordsOf(day)
        .filter(isHistoryRecord)
        .sort(byRecencyDesc);
      return {
        day, records,
        exerciseCount: records.length,
        setCount: records.reduce((acc, r) => acc + countedSets(r.sets), 0),
        volume: historyVolume(records),
        muscleVolumes: volumeByMuscleGroup(records),
      };
    })
    .filter((summary) => summary.records.length > 0)
    .sort((a, b) =>
      b.records[0].recordedOn.localeCompare(a.records[0].recordedOn)
      || b.day.plannedDate.localeCompare(a.day.plannedDate)
      || b.day.id.localeCompare(a.day.id));
}

export interface HistoryWeekSummary {
  executionId: string;
  weekNumber: number;
  dayCount: number;
  volume: number;
  muscleVolumes: MuscleVolume[];
  /** Média das avaliações dos dias avaliados; null sem nenhuma. */
  averageRating: number | null;
}

/**
 * Resumo da semana (execução + número da semana) a partir dos dias já
 * resumidos: quantos dias treinados, volume total e por grupo.
 */
export function historyWeekSummary<T extends HistoryDayLike>(
  summaries: HistoryDaySummary<T>[],
  executionId: string,
  weekNumber: number,
): HistoryWeekSummary {
  const week = summaries.filter((s) =>
    s.day.executionId === executionId && s.day.weekNumber === weekNumber);
  const records = week.flatMap((s) => s.records);
  return {
    executionId, weekNumber,
    dayCount: week.length,
    volume: historyVolume(records),
    muscleVolumes: volumeByMuscleGroup(records),
    averageRating: averageRating(week.map((s) => s.day.rating)),
  };
}

/**
 * Filtro do Histórico de Treino (29/12/2026): período pela data
 * real do registro mais recente do dia, combinado com a busca sem
 * acento nem caixa sobre o texto que a tela monta (planilha, foco,
 * exercícios, comentário). Busca vazia não corta nada.
 */
export function filterHistoryDaySummaries<T extends HistoryDayLike>(
  summaries: HistoryDaySummary<T>[],
  range: DateRange,
  query: string,
  searchTextOf: (summary: HistoryDaySummary<T>) => string,
): HistoryDaySummary<T>[] {
  const normalized = normalizeText(query);
  return summaries.filter((summary) =>
    isIsoDateInRange(summary.records[0].recordedOn, range)
    && (normalized === ""
      || normalizeText(searchTextOf(summary)).includes(normalized)));
}

export interface HistoryPeriodSummary {
  dayCount: number;
  volume: number;
  muscleVolumes: MuscleVolume[];
  averageRating: number | null;
}

/**
 * Resumo do que o filtro de data/busca deixou visível no Histórico
 * de Treino: dias, volume e quebra por grupo só dos dias filtrados.
 * Sem filtro, a tela mostra o resumo da semana mais recente
 * (historyWeekSummary); com filtro, este resumo do período.
 */
export function historyPeriodSummary<T extends HistoryDayLike>(
  summaries: HistoryDaySummary<T>[],
): HistoryPeriodSummary {
  const records = summaries.flatMap((s) => s.records);
  return {
    dayCount: summaries.length,
    volume: historyVolume(records),
    muscleVolumes: volumeByMuscleGroup(records),
    averageRating: averageRating(summaries.map((s) => s.day.rating)),
  };
}

export interface PlanCompletionDayLike {
  weekNumber: number;
  plannedDate: string; // AAAA-MM-DD
  status: DayStatus;
  rating?: number | null;
}

export interface PlanCompletionSummary {
  /** Treinos da planilha (dias da execução). */
  totalWorkouts: number;
  completedWorkouts: number;
  skippedWorkouts: number;
  incompleteWorkouts: number;
  /** Concluídos sobre o total, arredondado (60/72 = 83). */
  percent: number;
  closedWeeks: number;
  totalWeeks: number;
  /** Primeiro e último treino feito (data real do registro). */
  firstOn: string | null;
  lastOn: string | null;
  records: number;
  sets: number;
  reps: number;
  /** Volume total levantado em kg (regra do Bloco 4). */
  volume: number;
  /**
   * Novas máximas no caminho: quantas vezes um registro superou a
   * marca anterior da mesma combinação exata (exercício + técnicas +
   * unidade da métrica) dentro da execução, em ordem cronológica.
   * A primeira marca de uma combinação estabelece a referência e
   * NÃO conta — só superar conta; empatar não conta.
   */
  newMaximums: number;
  /** Média das avaliações dos treinos avaliados; null sem nenhuma. */
  averageRating: number | null;
}

/**
 * Resumo da planilha concluída para a celebração (29/12/2026):
 * anel de porcentagem (concluídos/total), período, semanas fechadas,
 * registros/séries/reps/volume somados e novas máximas. Só registro
 * feito fora de dia pulado conta (isHistoryRecord); reps incluem
 * quedas, outro lado e extras, fora aquecimento (setsReps).
 * `totalWeeks` é o total de semanas da planilha; semana sem dia na
 * execução não fecha nem some do total.
 */
export function planCompletionSummary(
  days: PlanCompletionDayLike[],
  records: HistoryRecord[],
  totalWeeks: number,
): PlanCompletionSummary {
  const done = records.filter(isHistoryRecord);
  const completedWorkouts = days.filter((d) => d.status === "completed").length;
  const totalWorkouts = days.length;
  const weeks = Math.max(totalWeeks, ...days.map((d) => d.weekNumber), 0);
  let closedWeeks = 0;
  for (let week = 1; week <= weeks; week += 1) {
    const weekDays = days.filter((d) => d.weekNumber === week);
    if (weekDays.length > 0 && weekDays.every((d) => d.status !== "pending")) {
      closedWeeks += 1;
    }
  }
  const dates = done.map((r) => r.recordedOn).sort();
  const fallback = days
    .filter((d) => d.status === "completed")
    .map((d) => d.plannedDate).sort();
  const period = dates.length > 0 ? dates : fallback;
  const best = new Map<string, number>();
  let newMaximums = 0;
  for (const point of chartPoints(done)) {
    const key = `${point.record.exerciseId}|${recordComboKey(point.record)}|${point.metric.unit}`;
    const previous = best.get(key);
    if (previous === undefined) {
      best.set(key, point.metric.value);
    } else if (point.metric.value > previous) {
      best.set(key, point.metric.value);
      newMaximums += 1;
    }
  }
  return {
    totalWorkouts,
    completedWorkouts,
    skippedWorkouts: days.filter((d) => d.status === "skipped").length,
    incompleteWorkouts: days.filter((d) => d.status === "incomplete").length,
    percent: totalWorkouts === 0
      ? 0 : Math.round((completedWorkouts / totalWorkouts) * 100),
    closedWeeks,
    totalWeeks: weeks,
    firstOn: period[0] ?? null,
    lastOn: period.at(-1) ?? null,
    records: done.length,
    sets: done.reduce((acc, r) => acc + countedSets(r.sets), 0),
    reps: done.reduce((acc, r) => acc + setsReps(r.sets), 0),
    volume: historyVolume(done),
    newMaximums,
    averageRating: averageRating(days.map((d) => d.rating)),
  };
}
