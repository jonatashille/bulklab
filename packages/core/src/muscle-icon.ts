import { normalizeText } from "./catalog.js";

// Ícone do grupo muscular nos cards de exercício (30/12/2026, mock
// aprovado por Jonatas): os 14 desenhos da folha que ele enviou,
// recortados como máscara alfa em /icons/grupos/<chave>.png pelo
// scripts/gerar-icones.py e tingidos pelo tema (--accent) no CSS.
// Esta regra pura só decide qual desenho cada grupo usa; grupo sem
// desenho próprio (ou exercício sem grupo) cai no haltere genérico,
// sem quebrar o layout do card.

export type MuscleIconKey =
  | "abdomen" | "aerobio" | "antebraco" | "biceps" | "costas"
  | "funcional" | "gluteos" | "manguito" | "ombro" | "panturrilha"
  | "peitoral" | "posterior" | "quadriceps" | "triceps" | "generico";

/** Grupos reais do catálogo (seed) e sinônimos claros → desenho. */
const ICON_BY_GROUP: Record<string, MuscleIconKey> = {
  "abdomen": "abdomen",
  "aerobio": "aerobio",
  "cardio": "aerobio",
  "antebraco": "antebraco",
  "biceps": "biceps",
  "costas": "costas",
  "funcional": "funcional",
  // Subgrupo dos alongamentos/fortalecimento no catálogo.
  "funcional & fortalecimento": "funcional",
  // Alongamento não tem desenho próprio na folha: usa o Funcional.
  "alongamento": "funcional",
  "gluteos": "gluteos",
  "manguito": "manguito",
  "manguito rotador": "manguito",
  "ombro": "ombro",
  "ombros": "ombro",
  "panturrilha": "panturrilha",
  "panturrilhas": "panturrilha",
  "peitoral": "peitoral",
  "peito": "peitoral",
  "posterior": "posterior",
  "quadriceps": "quadriceps",
  "triceps": "triceps",
};

/**
 * Desenho do grupo primário do exercício. A comparação ignora
 * acento e caixa ("BÍCEPS" e "biceps" acham o mesmo desenho).
 * Sem grupo, grupo vazio ou fora da folha → "generico" (halter).
 */
export function muscleIconKey(
  muscleGroup: string | null | undefined,
): MuscleIconKey {
  if (!muscleGroup) return "generico";
  return ICON_BY_GROUP[normalizeText(muscleGroup)] ?? "generico";
}

/** Caminho público da máscara do desenho (precache do PWA). */
export function muscleIconPath(key: MuscleIconKey): string {
  return `/icons/grupos/${key}.png`;
}
