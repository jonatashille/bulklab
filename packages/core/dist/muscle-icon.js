import { normalizeText } from "./catalog.js";
/** Grupos reais do catálogo (seed) e sinônimos claros → desenho. */
const ICON_BY_GROUP = {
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
export function muscleIconKey(muscleGroup) {
    if (!muscleGroup)
        return "generico";
    return ICON_BY_GROUP[normalizeText(muscleGroup)] ?? "generico";
}
/** Caminho público da máscara do desenho (precache do PWA). */
export function muscleIconPath(key) {
    return `/icons/grupos/${key}.png`;
}
