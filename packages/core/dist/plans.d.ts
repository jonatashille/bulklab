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
export declare function techniqueParamDefaults(name: string): {
    drops: number;
    pauseSec: number;
} | null;
/**
 * Completa drops/pauseSec que faltam com o padrão da técnica, sem
 * sobrescrever valor já ajustado (inclusive 0). Prescrição migrada
 * com params vazio nasce, por exemplo, Drop-Set com 1 queda e 0s.
 */
export declare function withTechniqueParamDefaults<T extends {
    name: string;
    params: Record<string, unknown>;
}>(technique: T): T;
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
export declare function techniqueAppliesToSet(technique: PrescribedTechnique, setNumber: number, totalSets: number): boolean;
