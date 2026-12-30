export type MuscleIconKey = "abdomen" | "aerobio" | "antebraco" | "biceps" | "costas" | "funcional" | "gluteos" | "manguito" | "ombro" | "panturrilha" | "peitoral" | "posterior" | "quadriceps" | "triceps" | "generico";
/**
 * Desenho do grupo primário do exercício. A comparação ignora
 * acento e caixa ("BÍCEPS" e "biceps" acham o mesmo desenho).
 * Sem grupo, grupo vazio ou fora da folha → "generico" (halter).
 */
export declare function muscleIconKey(muscleGroup: string | null | undefined): MuscleIconKey;
/** Caminho público da máscara do desenho (precache do PWA). */
export declare function muscleIconPath(key: MuscleIconKey): string;
