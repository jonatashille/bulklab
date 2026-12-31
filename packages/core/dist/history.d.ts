import { type DayStatus, type RecordStatus, type RecordedSet } from "./execution.js";
import { type DateRange } from "./audit.js";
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
    recordedOn: string;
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
export declare function isHistoryRecord(record: HistoryRecord): boolean;
/** Histórico do exercício entre planilhas, do mais recente ao antigo. */
export declare function exerciseHistory(records: HistoryRecord[], exerciseId: number): HistoryRecord[];
/** Chave da combinação exata de técnicas realmente feitas no registro. */
export declare function recordComboKey(record: HistoryRecord): string;
/** Rótulo da combinação: "⚠️ Contração de Pico + Drop-Set" ou "Sem técnica". */
export declare function comboLabel(techniques: HistoryTechnique[]): string;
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
export declare function comboOptions(records: HistoryRecord[]): ComboOption[];
/** Filtra pela combinação exata; null = todas as combinações. */
export declare function filterByCombo(records: HistoryRecord[], comboKey: string | null): HistoryRecord[];
export type MetricUnit = "kg" | "degrau" | "reps" | "s";
export interface RecordMetric {
    value: number;
    unit: MetricUnit;
    /** "80 kg", "degrau 4,5", "21 reps", "45 s". */
    label: string;
}
/**
 * Métrica do registro no gráfico e na máxima, sem aquecimento:
 * escada da Tensão Progressiva pelo degrau alcançado; Cluster pelo
 * maior total de reps de uma série; peso corporal por reps (segundos
 * em exercício de tempo); o resto pela maior carga. Registro sem
 * série válida não tem métrica (null).
 */
export declare function recordMetric(record: HistoryRecord): RecordMetric | null;
export interface ChartPoint {
    record: HistoryRecord;
    metric: RecordMetric;
}
/**
 * Pontos do gráfico em ordem cronológica (antigo → recente), só dos
 * registros com métrica. A combinação já vem filtrada de fora.
 */
export declare function chartPoints(records: HistoryRecord[]): ChartPoint[];
export interface RecordReset {
    exerciseId: number;
    comboKey: string;
    /** Instante do reset (ISO). Só registro depois dele conta na máxima. */
    resetAt: string;
}
/** Reset vigente da combinação (o mais recente), ou null. */
export declare function latestReset(resets: RecordReset[], exerciseId: number, comboKey: string): RecordReset | null;
/**
 * Registro conta para a máxima depois do reset? Sem reset, conta.
 * Com reset, só registro gravado depois do instante do reset — o
 * histórico continua inteiro, a referência é que recomeça.
 */
export declare function countsAfterReset(record: HistoryRecord, reset: RecordReset | null): boolean;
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
export declare function historyMaximum(records: HistoryRecord[], reset: RecordReset | null): HistoryMaximum | null;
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
    maximum: (HistoryMaximum & {
        comboKey: string;
        comboLabel: string;
    }) | null;
}
/**
 * Lista da aba Histórico de Máximas: só exercício com registro feito,
 * ordenado pelo nome (desempate pelo id). Exercício fora do catálogo
 * entregue entra como "Exercício <id>", para o registro não sumir.
 */
export declare function exerciseMaximumSummaries(records: HistoryRecord[], resets: RecordReset[], exercises: {
    id: number;
    name: string;
}[]): ExerciseMaximumSummary[];
/**
 * Volume de um conjunto de registros em kg: reps × carga das séries
 * válidas, incluindo quedas, outro lado e extras. Fora aquecimento
 * (regra de setsVolume), peso corporal, registro não feito e dia
 * pulado. Aeróbico/alongamento não são registros e nunca entram.
 */
export declare function historyVolume(records: HistoryRecord[]): number;
export interface MuscleVolume {
    muscleGroup: string;
    volume: number;
}
/** Volume por grupo muscular, do maior para o menor; zero fica fora. */
export declare function volumeByMuscleGroup(records: HistoryRecord[]): MuscleVolume[];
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
export declare function historyDaySummaries<T extends HistoryDayLike>(days: T[], recordsOf: (day: T) => HistoryRecord[]): HistoryDaySummary<T>[];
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
export declare function historyWeekSummary<T extends HistoryDayLike>(summaries: HistoryDaySummary<T>[], executionId: string, weekNumber: number): HistoryWeekSummary;
/**
 * Filtro do Histórico de Treino (29/12/2026): período pela data
 * real do registro mais recente do dia, combinado com a busca sem
 * acento nem caixa sobre o texto que a tela monta (planilha, foco,
 * exercícios, comentário). Busca vazia não corta nada.
 */
export declare function filterHistoryDaySummaries<T extends HistoryDayLike>(summaries: HistoryDaySummary<T>[], range: DateRange, query: string, searchTextOf: (summary: HistoryDaySummary<T>) => string): HistoryDaySummary<T>[];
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
export declare function historyPeriodSummary<T extends HistoryDayLike>(summaries: HistoryDaySummary<T>[]): HistoryPeriodSummary;
export interface PlanCompletionDayLike {
    weekNumber: number;
    plannedDate: string;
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
export declare function planCompletionSummary(days: PlanCompletionDayLike[], records: HistoryRecord[], totalWeeks: number): PlanCompletionSummary;
