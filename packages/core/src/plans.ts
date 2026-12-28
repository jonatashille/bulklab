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

export const DAY_LABELS: Record<string, string> = {
  dom: "Domingo", seg: "Segunda-feira", ter: "Terça-feira",
  qua: "Quarta-feira", qui: "Quinta-feira", sex: "Sexta-feira", sab: "Sábado",
};

export const SCOPE_LABELS: Record<TechniqueScope, string> = {
  exercise: "exercício inteiro",
  set: "uma série",
  last_set: "só a última série",
};

/**
 * Parâmetros padrão das técnicas com campo próprio no registro.
 * Drop-Set nasce com 1 queda e 0s de pausa (pedido de 27/12/2026);
 * Cluster, com blocos de 3 reps e 10s entre blocos; Tensão
 * Progressiva, com 1s por degrau (o degrau prescrito não tem padrão:
 * sem ele, a escada é livre). As demais mantêm o padrão já combinado
 * no catálogo.
 */
const TECHNIQUE_PARAM_DEFAULTS: Record<string, Record<string, number>> = {
  "drop-set": { drops: 1, pauseSec: 0 },
  "rest-pause": { drops: 2, pauseSec: 15 },
  "rest-pause 10s": { drops: 2, pauseSec: 10 },
  "1 rest": { drops: 1, pauseSec: 15 },
  "cluster": { blockReps: 3, blockRestSec: 10 },
  "tensao progressiva": { ladderStepSec: 1 },
};

const normalizeTechniqueName = (name: string): string =>
  name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().replace(/\s+/g, " ");

export function techniqueParamDefaults(
  name: string,
): Record<string, number> | null {
  return TECHNIQUE_PARAM_DEFAULTS[normalizeTechniqueName(name)] ?? null;
}

/**
 * Completa os parâmetros que faltam com o padrão da técnica, sem
 * sobrescrever valor já ajustado (inclusive 0). Prescrição migrada
 * com params vazio nasce, por exemplo, Drop-Set com 1 queda e 0s,
 * Cluster com blocos de 3 e 10s.
 */
export function withTechniqueParamDefaults<T extends { name: string; params: Record<string, unknown> }>(
  technique: T,
): T {
  const defaults = techniqueParamDefaults(technique.name);
  if (!defaults) return technique;
  const params = { ...technique.params };
  for (const [key, value] of Object.entries(defaults)) {
    if (typeof params[key] !== "number") params[key] = value;
  }
  return { ...technique, params };
}

/** Campos próprios que as técnicas prescritas abrem no registro. */
export interface TechniqueRecordFields {
  /** Quedas prescritas (drop-set/rest-pause/1 Rest), ou null. */
  drops: {
    count: number; pauseSec: number;
    scope: TechniqueScope; setIndex: number | null;
  } | null;
  /** No-Stop: alterna os lados sem parar, então há outro lado. */
  otherSide: boolean;
  /** Tensão Progressiva: degrau prescrito (0 = escada livre) e s/degrau. */
  ladder: { prescribedStep: number; stepSec: number } | null;
  /** Cluster: reps por bloco, descanso entre blocos e onde vale. */
  cluster: {
    blockReps: number; blockRestSec: number;
    scope: TechniqueScope; setIndex: number | null;
  } | null;
}

const numericParam = (params: Record<string, unknown>, key: string): number | null =>
  typeof params[key] === "number" ? params[key] : null;

/**
 * Deriva os campos do registro de TODAS as técnicas combinadas, não
 * só da estrutural: quedas vêm da técnica que tiver drops > 0 nos
 * parâmetros (com o padrão da técnica completado), outro lado de
 * qualquer No-Stop, escada da Tensão Progressiva e blocos do
 * Cluster. Técnica combinada não perde o campo dela.
 */
export function techniqueRecordFields(
  techniques: PrescribedTechnique[],
): TechniqueRecordFields {
  const filled = techniques.map((t) => withTechniqueParamDefaults(t));
  const dropTechnique = filled.find((t) => (numericParam(t.params, "drops") ?? 0) > 0);
  const ladderTechnique = filled.find(
    (t) => normalizeTechniqueName(t.name) === "tensao progressiva");
  const clusterTechnique = filled.find(
    (t) => normalizeTechniqueName(t.name) === "cluster");
  return {
    drops: dropTechnique ? {
      count: numericParam(dropTechnique.params, "drops")!,
      pauseSec: numericParam(dropTechnique.params, "pauseSec") ?? 0,
      scope: dropTechnique.scope,
      setIndex: dropTechnique.setIndex,
    } : null,
    otherSide: filled.some(
      (t) => normalizeTechniqueName(t.name).replace(/[\s-]+/g, "") === "nostop"),
    ladder: ladderTechnique ? {
      prescribedStep: numericParam(ladderTechnique.params, "ladderSteps") ?? 0,
      // stepSec e os campos do Cluster já vêm completados pelo padrão
      // da técnica acima (1s; blocos de 3 com 10s).
      stepSec: numericParam(ladderTechnique.params, "ladderStepSec")!,
    } : null,
    cluster: clusterTechnique ? {
      blockReps: numericParam(clusterTechnique.params, "blockReps")!,
      blockRestSec: numericParam(clusterTechnique.params, "blockRestSec")!,
      scope: clusterTechnique.scope,
      setIndex: clusterTechnique.setIndex,
    } : null,
  };
}

/** No máximo 3 técnicas por exercício, só 1 estrutural. */
export function validateTechniques(techniques: PrescribedTechnique[]): string[] {
  const errors: string[] = [];
  if (techniques.length > 3) errors.push("No máximo 3 técnicas por exercício.");
  const structural = techniques.filter((t) => t.kind === "estrutura");
  if (structural.length > 1) errors.push("Só uma técnica estrutural por vez.");
  const ids = new Set(techniques.map((t) => t.techniqueId));
  if (ids.size !== techniques.length) errors.push("Técnica repetida no mesmo exercício.");
  for (const t of techniques) {
    if (t.scope === "set" && (t.setIndex === null || t.setIndex < 1)) {
      errors.push(`Informe em qual série vale ${t.name}.`);
    }
  }
  return errors;
}

export function validatePrescription(item: PlanItemLike): string[] {
  const errors = validateTechniques(item.techniques);
  if (item.sets !== null && (!Number.isInteger(item.sets) || item.sets < 1)) {
    errors.push("Séries deve ser um número inteiro a partir de 1.");
  }
  return errors;
}

/** Avisos do rascunho: nunca bloqueiam salvar. */
export function planWarnings(weeks: PlanWeekLike[]): string[] {
  const warnings: string[] = [];
  if (weeks.length === 0) warnings.push("A planilha ainda não tem semanas.");
  for (const week of weeks) {
    if (week.days.length === 0) {
      warnings.push(`Semana ${week.weekNumber} está vazia.`);
      continue;
    }
    for (const day of week.days) {
      const label = DAY_LABELS[day.dayKey] ?? day.dayKey;
      if (day.items.length === 0 && day.ownItems.length === 0) {
        warnings.push(`Semana ${week.weekNumber}, ${label}: dia vazio (vira descanso).`);
      }
      for (const item of day.items) {
        if (item.sets === null) {
          warnings.push(`Semana ${week.weekNumber}, ${label}: exercício sem séries prescritas.`);
        }
      }
    }
  }
  return warnings;
}

export function restLabel(restMin: number | null, restMax: number | null): string | null {
  if (restMin === null && restMax === null) return null;
  if (restMin !== null && restMax !== null && restMin !== restMax) {
    return `descanso ${restMin}–${restMax}s`;
  }
  return `descanso ${restMin ?? restMax}s`;
}

export function prescriptionLabel(item: {
  sets: number | null; repsLabel: string;
  restMin: number | null; restMax: number | null;
}): string {
  const parts: string[] = [];
  if (item.sets !== null) parts.push(`${item.sets} série(s)`);
  if (item.repsLabel) parts.push(item.repsLabel);
  const rest = restLabel(item.restMin, item.restMax);
  if (rest) parts.push(rest);
  return parts.join(" · ");
}

/** Dia curto para o cabeçalho do treino: Segunda, Terça, Sábado. */
export function shortDayLabel(dayKey: string): string {
  const full = DAY_LABELS[dayKey] ?? dayKey;
  return full.replace("-feira", "");
}

const ORIGINAL_SHEET_DAY =
  /^(domingo|segunda-feira|terça-feira|terca-feira|quarta-feira|quinta-feira|sexta-feira|sábado|sabado) na planilha original$/i;

/** Foco gravado que só repete o dia da planilha original, não o músculo. */
export function isOriginalSheetDayFocus(focus: string): boolean {
  return ORIGINAL_SHEET_DAY.test(focus.trim());
}

/**
 * Foco mostrado no dia: usa o texto da planilha quando ele descreve o
 * treino. Se o texto só diz o dia da planilha original, monta o foco
 * com os grupos musculares dos exercícios, sem repetir grupo.
 */
export function displayDayFocus(focus: string, muscleGroups: readonly string[]): string {
  const trimmed = focus.trim();
  if (trimmed && !isOriginalSheetDayFocus(trimmed)) return trimmed;
  const unique: string[] = [];
  for (const group of muscleGroups) {
    const name = group.trim();
    if (!name) continue;
    if (unique.some((seen) => seen.toLowerCase() === name.toLowerCase())) continue;
    unique.push(name);
  }
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  return `${unique.slice(0, -1).join(", ")} e ${unique[unique.length - 1]}`;
}

export interface PrescribedRepsParse {
  /** Reps sugeridas em cada série prescrita. null = sem número claro. */
  sets: (number | null)[];
  /** Reps sugeridas de cada bloco depois do +, na ordem do rótulo. */
  drops: (number | null)[];
}

const NO_REP_LABEL = /^(no\s*reps|falha|max|máx)$/i;

function leadingReps(token: string): number | null {
  const text = token.trim();
  if (!text || /^f(alha)?\b/i.test(text)) return null;
  const match = text.match(/^(\d+)/);
  return match ? Number(match[1]) : null;
}

/**
 * Lê o rótulo de repetições da planilha para sugerir o número de cada
 * série e de cada queda. Faixa (8-12, 10 a 12) sugere o menor valor.
 * Lista por série (12/8/8/6) e queda (10+10) respeitam a ordem.
 * Sem número claro (NO REPS, Falha, cardio), não sugere nada.
 */
export function parsePrescribedReps(label: string, setCount: number | null): PrescribedRepsParse {
  const count = Math.max(1, setCount ?? 1);
  const blank = (): PrescribedRepsParse => ({
    sets: Array.from({ length: count }, () => null),
    drops: [],
  });
  const raw = label.trim();
  if (!raw || NO_REP_LABEL.test(raw)) return blank();
  const compact = raw.replace(/\s+/g, " ");
  if (/(min|vel|passo|trote)/i.test(compact)) return blank();

  if (compact.startsWith("+")) {
    return {
      sets: Array.from({ length: count }, () => null),
      drops: compact.slice(1).split("+").map(leadingReps),
    };
  }

  if (compact.includes("+")) {
    const parts = compact.split("+").map((part) => part.trim());
    const main = leadingReps(parts[0]);
    return {
      sets: Array.from({ length: count }, () => main),
      drops: parts.slice(1).map(leadingReps),
    };
  }

  if (compact.includes("/")) {
    const parts = compact.split("/").map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 2 && parts.every((part) => /^(\d+|f(alha)?)\b/i.test(part))) {
      const nums = parts.map(leadingReps);
      return {
        sets: Array.from({ length: count }, (_, index) => nums[Math.min(index, nums.length - 1)] ?? null),
        drops: [],
      };
    }
  }

  const hyphen = compact.match(/^(\d+(?:\s*-\s*\d+)+)/);
  if (hyphen) {
    const nums = hyphen[1].split("-").map((part) => Number(part.trim()));
    if (nums.length === 2 && count !== 2) {
      const low = Math.min(nums[0], nums[1]);
      return { sets: Array.from({ length: count }, () => low), drops: [] };
    }
    return {
      sets: Array.from({ length: count }, (_, index) => nums[Math.min(index, nums.length - 1)]),
      drops: [],
    };
  }

  const range = compact.match(/^(\d+)\s*a\s*(\d+)\b/i);
  if (range) {
    const low = Math.min(Number(range[1]), Number(range[2]));
    return { sets: Array.from({ length: count }, () => low), drops: [] };
  }

  const single = leadingReps(compact);
  if (single === null) return blank();
  return { sets: Array.from({ length: count }, () => single), drops: [] };
}

/** Etiqueta curta da técnica no topo do registro, sem aviso em cada série. */
export function techniqueShortLabel(
  name: string,
  drops: number | null,
  pauseSec: number | null,
  scope: TechniqueScope | null,
): string {
  const base = name.trim();
  if (!drops || drops <= 0) return base;
  const queda = drops === 1 ? "1 queda" : `${drops} quedas`;
  const pause = !pauseSec ? "sem pausa" : `pausa de ${pauseSec}s`;
  const where = scope === "last_set" ? " · só a última série"
    : scope === "set" ? " · uma série" : "";
  return `${base} · ${queda} · ${pause}${where}`;
}

/** Tamanho esperado de um agrupamento bi/tri-set. */
export function groupSize(kind: GroupKind): number {
  return kind === "bi-set" ? 2 : 3;
}

export function validateGroup(kind: GroupKind, memberCount: number): string[] {
  return memberCount === groupSize(kind)
    ? []
    : [`${kind === "bi-set" ? "Bi-set" : "Tri-set"} precisa de ${groupSize(kind)} exercícios.`];
}

/** Próximo número de semana ao duplicar/adicionar (renumeração é do cliente). */
export function renumberWeeks<T extends { weekNumber: number }>(weeks: T[]): T[] {
  return weeks.map((week, index) => ({ ...week, weekNumber: index + 1 }));
}

/**
 * A técnica vale nesta série? Respeita o escopo prescrito: exercício
 * inteiro (todas), uma série (só a de número `setIndex`, 1-based) ou
 * só a última. Usado para o ⚠️ na linha da série no registro.
 */
export function techniqueAppliesToSet(
  technique: Pick<PrescribedTechnique, "scope" | "setIndex">,
  setNumber: number,
  totalSets: number,
): boolean {
  if (technique.scope === "exercise") return true;
  if (technique.scope === "last_set") return setNumber === totalSets;
  return technique.setIndex !== null && setNumber === technique.setIndex;
}
