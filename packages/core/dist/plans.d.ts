export type TechniqueScope = "exercise" | "set" | "last_set";
export type GroupKind = "bi-set" | "tri-set";
export interface PrescribedTechnique {
    techniqueId: number;
    name: string;
    kind: string;
    scope: TechniqueScope;
    setIndex: number | null;
    params: Record<string, unknown>;
}
export interface PlanItemLike {
    sets: number | null;
    repsLabel: string;
    techniques: PrescribedTechnique[];
}
export interface PlanDayLike {
    dayKey: string;
    items: PlanItemLike[];
    ownItems: unknown[];
}
export interface PlanWeekLike {
    weekNumber: number;
    days: PlanDayLike[];
}
export declare const DAY_LABELS: Record<string, string>;
export declare const SCOPE_LABELS: Record<TechniqueScope, string>;
export declare function techniqueParamDefaults(name: string): Record<string, number> | null;
/**
 * Completa os parâmetros que faltam com o padrão da técnica, sem
 * sobrescrever valor já ajustado (inclusive 0). Prescrição migrada
 * com params vazio nasce, por exemplo, Drop-Set com 1 queda e 0s,
 * Cluster com blocos de 3 e 10s.
 */
export declare function withTechniqueParamDefaults<T extends {
    name: string;
    params: Record<string, unknown>;
}>(technique: T): T;
/** Campos próprios que as técnicas prescritas abrem no registro. */
export interface TechniqueRecordFields {
    /** Quedas prescritas (drop-set/rest-pause/1 Rest), ou null. */
    drops: {
        count: number;
        pauseSec: number;
        scope: TechniqueScope;
        setIndex: number | null;
    } | null;
    /** No-Stop: alterna os lados sem parar, então há outro lado. */
    otherSide: boolean;
    /** Tensão Progressiva: degrau prescrito (0 = escada livre) e s/degrau. */
    ladder: {
        prescribedStep: number;
        stepSec: number;
    } | null;
    /** Cluster: reps por bloco, descanso entre blocos e onde vale. */
    cluster: {
        blockReps: number;
        blockRestSec: number;
        scope: TechniqueScope;
        setIndex: number | null;
    } | null;
}
/**
 * Deriva os campos do registro de TODAS as técnicas combinadas, não
 * só da estrutural: quedas vêm da técnica que tiver drops > 0 nos
 * parâmetros (com o padrão da técnica completado), outro lado de
 * qualquer No-Stop, escada da Tensão Progressiva e blocos do
 * Cluster. Técnica combinada não perde o campo dela.
 */
export declare function techniqueRecordFields(techniques: PrescribedTechnique[]): TechniqueRecordFields;
/** No máximo 3 técnicas por exercício, só 1 estrutural. */
export declare function validateTechniques(techniques: PrescribedTechnique[]): string[];
export declare function validatePrescription(item: PlanItemLike): string[];
/** Avisos do rascunho: nunca bloqueiam salvar. */
export declare function planWarnings(weeks: PlanWeekLike[]): string[];
export declare function restLabel(restMin: number | null, restMax: number | null): string | null;
export declare function prescriptionLabel(item: {
    sets: number | null;
    repsLabel: string;
    restMin: number | null;
    restMax: number | null;
}): string;
/** Dia curto para o cabeçalho do treino: Segunda, Terça, Sábado. */
export declare function shortDayLabel(dayKey: string): string;
/** Foco gravado que só repete o dia da planilha original, não o músculo. */
export declare function isOriginalSheetDayFocus(focus: string): boolean;
/**
 * Foco mostrado no dia: usa o texto da planilha quando ele descreve o
 * treino. Se o texto só diz o dia da planilha original, monta o foco
 * com os grupos musculares dos exercícios, sem repetir grupo.
 */
export declare function displayDayFocus(focus: string, muscleGroups: readonly string[]): string;
export interface PrescribedRepsParse {
    /** Reps sugeridas em cada série prescrita. null = sem número claro. */
    sets: (number | null)[];
    /** Reps sugeridas de cada bloco depois do +, na ordem do rótulo. */
    drops: (number | null)[];
}
/**
 * Lê o rótulo de repetições da planilha para sugerir o número de cada
 * série e de cada queda. Faixa (8-12, 10 a 12) sugere o menor valor.
 * Lista por série (12/8/8/6) e queda (10+10) respeitam a ordem.
 * Sem número claro (NO REPS, Falha, cardio), não sugere nada.
 */
export declare function parsePrescribedReps(label: string, setCount: number | null): PrescribedRepsParse;
/** Etiqueta curta da técnica no topo do registro, sem aviso em cada série. */
export declare function techniqueShortLabel(name: string, drops: number | null, pauseSec: number | null, scope: TechniqueScope | null): string;
/** Tamanho esperado de um agrupamento bi/tri-set. */
export declare function groupSize(kind: GroupKind): number;
export declare function validateGroup(kind: GroupKind, memberCount: number): string[];
/** Próximo número de semana ao duplicar/adicionar (renumeração é do cliente). */
export declare function renumberWeeks<T extends {
    weekNumber: number;
}>(weeks: T[]): T[];
/**
 * A técnica vale nesta série? Respeita o escopo prescrito: exercício
 * inteiro (todas), uma série (só a de número `setIndex`, 1-based) ou
 * só a última. Usado para o ⚠️ na linha da série no registro.
 */
export declare function techniqueAppliesToSet(technique: Pick<PrescribedTechnique, "scope" | "setIndex">, setNumber: number, totalSets: number): boolean;
