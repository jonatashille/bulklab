export type TechniqueScope = "exercise" | "set" | "last_set";
export type GroupKind = "bi-set" | "tri-set";

/**
 * Natureza da planilha (gestão de planilhas, 28/12/2026): "model" é a
 * estrutural, só para ver e servir de base — nunca inicia direto;
 * "own" é a planilha própria da pessoa, criada a partir de um modelo
 * (ou do zero) e a única que pode iniciar execução. Desde 29/12/2026
 * o dono também edita o próprio modelo; para quem clona, ele segue
 * somente leitura.
 */
export type PlanKind = "model" | "own";

/**
 * Visibilidade do modelo (29/12/2026): "personal" só o dono vê;
 * "global" todo usuário convidado vê e pode clonar, com a assinatura
 * "por <autor>". Planilha própria é sempre pessoal.
 */
export type ModelVisibility = "personal" | "global";
export type PlanAvailability = "available" | "unavailable";

/** O mínimo da planilha para as regras de gestão (nome, início). */
export interface PlanManagementLike {
  kind: PlanKind;
  availability: PlanAvailability | string;
  archivedAt?: string | null;
  deletedAt?: string | null;
  ownerId?: string | null;
  visibility?: ModelVisibility | string | null;
  authorName?: string | null;
}

/**
 * Nome normalizado para comparar unicidade entre as planilhas da
 * pessoa: apara as pontas, colapsa espaços internos, ignora caixa e
 * acentos ("  Protocol   Black " = "protocol black" = "Prótocol
 * Black"). É a mesma comparação que o banco faz na migração de
 * gestão, lá sem a parte de acento (o cliente é a trava fina).
 */
export function normalizePlanName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().replace(/\s+/g, " ").toLowerCase();
}

/** Nome de exibição limpo: pontas aparadas e espaços colapsados. */
function cleanPlanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/**
 * O nome já está em uso entre as planilhas da pessoa (comparação
 * normalizada)? Quem renomeia deve passar os nomes das OUTRAS
 * planilhas — o nome atual da própria não conta como tomado.
 */
export function isPlanNameTaken(name: string, existingNames: string[]): boolean {
  const normalized = normalizePlanName(name);
  return existingNames.some((existing) => normalizePlanName(existing) === normalized);
}

/**
 * Nome livre a partir do desejado: o próprio desejado (limpo) se
 * estiver livre; senão o desejado com sufixo " 2", " 3"… até achar
 * um livre. Desejado vazio vira "Planilha" (com sufixo se preciso),
 * para a sugestão nunca nascer vazia.
 */
export function suggestUniquePlanName(desired: string, existingNames: string[]): string {
  const base = cleanPlanName(desired) || "Planilha";
  let candidate = base;
  for (let n = 2; isPlanNameTaken(candidate, existingNames); n += 1) {
    candidate = `${base} ${n}`;
  }
  return candidate;
}

/** Planilha modelo: só para ver e clonar, nunca inicia direto. */
export function isModelPlan(plan: Pick<PlanManagementLike, "kind">): boolean {
  return plan.kind === "model";
}

/**
 * Pode iniciar execução nesta planilha? Só planilha própria,
 * disponível e não arquivada. Modelo, indisponível e arquivada
 * nunca iniciam — o banco repete a trava (RLS, trigger e RPC).
 */
export function canStartPlan(plan: PlanManagementLike): boolean {
  return plan.kind === "own"
    && plan.availability === "available"
    && !plan.archivedAt;
}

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

/**
 * Etiqueta curta da técnica com escopo, para aparecer uma vez só no
 * topo do card/registro (lote 1 da interface, 28/12/2026): nome,
 * detalhe dos parâmetros quando houver e onde vale. O ⚠️ continua
 * em cada série/extra/outro lado onde a técnica vale — a etiqueta
 * não substitui o aviso.
 */
export function techniqueTagLabel(technique: PrescribedTechnique): string {
  const filled = withTechniqueParamDefaults(technique);
  const parts = [filled.name];
  const drops = numericParam(filled.params, "drops");
  const pauseSec = numericParam(filled.params, "pauseSec");
  if (drops !== null && drops > 0) {
    parts.push(`${drops} queda${drops === 1 ? "" : "s"}`);
    parts.push(pauseSec !== null && pauseSec > 0 ? `pausa ${pauseSec}s` : "sem pausa");
  }
  const blockReps = numericParam(filled.params, "blockReps");
  const blockRestSec = numericParam(filled.params, "blockRestSec");
  if (blockReps !== null && blockRestSec !== null) {
    parts.push(`blocos de ${blockReps} reps`);
    parts.push(`${blockRestSec}s entre blocos`);
  }
  const ladderSteps = numericParam(filled.params, "ladderSteps");
  const ladderStepSec = numericParam(filled.params, "ladderStepSec");
  if (ladderStepSec !== null) {
    parts.push(ladderSteps !== null && ladderSteps > 0
      ? `escada até o degrau ${ladderSteps}` : "escada livre");
    parts.push(`${ladderStepSec}s por degrau`);
  }
  const holdSec = numericParam(filled.params, "holdSec");
  if (holdSec !== null && holdSec > 0) {
    parts.push(`segurar ${holdSec}s no pico`);
  }
  if (normalizeTechniqueName(filled.name).replace(/[\s-]+/g, "") === "nostop") {
    parts.push("alterna os lados");
  }
  parts.push(filled.scope === "set" && filled.setIndex !== null
    ? `série ${filled.setIndex}` : SCOPE_LABELS[filled.scope]);
  return parts.join(" · ");
}

const WEEKDAY_FOCUS = new Set([
  "domingo", "segunda", "segunda-feira", "terca", "terca-feira",
  "quarta", "quarta-feira", "quinta", "quinta-feira",
  "sexta", "sexta-feira", "sabado",
]);

/**
 * Foco do dia para exibição: foco muscular de verdade da planilha
 * permanece; foco que só repete o dia ("Terça-feira na planilha
 * original") ou está vazio vira os grupos musculares dos exercícios
 * do dia, sem repetir, na ordem em que aparecem.
 */
export function dayFocusLabel(
  focus: string | null | undefined,
  muscleGroups: (string | null | undefined)[],
): string {
  const clean = (focus ?? "").trim();
  const normalized = normalizeTechniqueName(clean);
  const placeholder = clean === "" || normalized.includes("planilha original")
    || WEEKDAY_FOCUS.has(normalized);
  if (!placeholder) return clean;
  const groups: string[] = [];
  for (const group of muscleGroups) {
    const name = (group ?? "").trim();
    if (name !== "" && !groups.includes(name)) groups.push(name);
  }
  if (groups.length <= 1) return groups.join("");
  return `${groups.slice(0, -1).join(", ")} e ${groups[groups.length - 1]}`;
}

/**
 * Preferência da grade de semanas (aberta/recolhida), salva no
 * aparelho como o tema: só "open" abre; qualquer outra coisa
 * (inclusive primeira vez, sem preferência) nasce recolhida.
 */
export function parseWeeksOpenPreference(value: string | null): boolean {
  return value === "open";
}

export function weeksOpenPreferenceValue(open: boolean): string {
  return open ? "open" : "closed";
}

/**
 * Lista de planilhas com a da execução ativa primeiro ("em uso"),
 * mantendo a ordem das demais. Sem execução ativa (ou planilha
 * fora da lista), a ordem não muda.
 */
export function orderPlansActiveFirst<T extends { id: string }>(
  plans: T[],
  activePlanId: string | null,
): T[] {
  if (activePlanId === null) return [...plans];
  const active = plans.filter((p) => p.id === activePlanId);
  if (active.length === 0) return [...plans];
  return [...active, ...plans.filter((p) => p.id !== activePlanId)];
}

/** Seção da lista de planilhas onde a planilha aparece. */
export type PlanListSection =
  | "own" | "my-model" | "global-model" | "archived" | "hidden";

export interface PlanExecutionLike {
  status: string;
  recordCount: number;
}

/**
 * A planilha tem treino de verdade? Registro feito/em andamento ou
 * execução ativa/concluída. Execução pausada ZERADA não conta: era o
 * modelo de seed com uma execução pausada sem registro aparecendo em
 * "Minhas planilhas" como planilha em branco que não apagava.
 */
export function planHasTraining(
  executions: PlanExecutionLike[],
): boolean {
  return executions.some((e) =>
    e.recordCount > 0 || e.status === "active" || e.status === "completed");
}

/** Modelo global: visível e clonável por qualquer usuário convidado. */
export function isGlobalModel(
  plan: Pick<PlanManagementLike, "kind" | "visibility">,
): boolean {
  return plan.kind === "model" && plan.visibility === "global";
}

const isPlanOwner = (
  plan: Pick<PlanManagementLike, "ownerId">,
  viewerId?: string | null,
): boolean =>
  // Sem dono informado (dado antigo/teste), trata como da própria
  // pessoa: era o mundo antes de existir modelo de outra pessoa.
  !plan.ownerId || !viewerId || plan.ownerId === viewerId;

/**
 * Quem enxerga a planilha: o dono sempre; outra pessoa, só modelo
 * global não arquivado e não excluído. Modelo pessoal de outro e
 * planilha própria de outro nunca aparecem — o banco repete a trava
 * na RLS.
 */
export function canViewPlan(
  plan: Pick<PlanManagementLike,
    "kind" | "visibility" | "ownerId" | "archivedAt" | "deletedAt">,
  viewerId?: string | null,
): boolean {
  if (isPlanOwner(plan, viewerId)) return true;
  return isGlobalModel(plan) && !plan.archivedAt && !plan.deletedAt;
}

/**
 * Quem edita a estrutura: só o dono, em planilha própria ou no
 * próprio modelo, fora arquivada/excluída. Quem clonou um modelo
 * global tem a cópia dele e não mexe no original — e editar o
 * modelo não muda cópia já feita.
 */
export function canEditPlan(
  plan: Pick<PlanManagementLike,
    "kind" | "ownerId" | "archivedAt" | "deletedAt">,
  viewerId?: string | null,
): boolean {
  return isPlanOwner(plan, viewerId) && !plan.archivedAt && !plan.deletedAt;
}

/** Só o dono liga/desliga o "Modelo global" do modelo dele. */
export function canToggleModelVisibility(
  plan: Pick<PlanManagementLike, "kind" | "ownerId" | "deletedAt">,
  viewerId?: string | null,
): boolean {
  return plan.kind === "model" && isPlanOwner(plan, viewerId)
    && !plan.deletedAt;
}

/**
 * Publicar como modelo: só planilha própria do dono, não excluída.
 * A cópia leva só a prescrição (semanas, dias, exercícios, técnicas
 * e itens próprios) — registro nenhum vai junto.
 */
export function canPublishAsModel(
  plan: Pick<PlanManagementLike, "kind" | "ownerId" | "deletedAt">,
  viewerId?: string | null,
): boolean {
  return plan.kind === "own" && isPlanOwner(plan, viewerId)
    && !plan.deletedAt;
}

/**
 * Assinatura do modelo global: "por <nome da conta de quem criou>".
 * Modelo pessoal não assina (só o dono vê) e nome em branco não
 * vira assinatura vazia.
 */
export function modelAuthorLabel(
  plan: Pick<PlanManagementLike, "kind" | "visibility" | "authorName">,
): string | null {
  if (!isGlobalModel(plan)) return null;
  const author = (plan.authorName ?? "").trim().replace(/\s+/g, " ");
  return author === "" ? null : `por ${author}`;
}

/**
 * Nome sugerido ao publicar uma planilha como modelo: "<nome>
 * (modelo)", livre entre as planilhas do dono (com sufixo se
 * preciso). Nome de modelo global não precisa ser único entre
 * usuários diferentes — a assinatura diferencia.
 */
export function suggestModelName(
  planName: string,
  existingNames: string[],
): string {
  return suggestUniquePlanName(
    `${cleanPlanName(planName) || "Planilha"} (modelo)`, existingNames);
}

/**
 * Onde a planilha aparece na lista de quem está olhando. Planilha
 * com treino (registro ou execução ativa/concluída) NUNCA some de
 * "Minhas planilhas": mesmo que um dado antigo a marque como modelo
 * ou arquivada, ela é planilha da pessoa. Sem treino: modelo do
 * dono em "Meus modelos" (pessoal ou global, com selo), modelo
 * global de outra pessoa em "Modelos globais", modelo pessoal de
 * outra pessoa escondido, própria arquivada em "Arquivadas" e
 * própria em "Minhas planilhas".
 */
export function planListSection(
  plan: Pick<PlanManagementLike,
    "kind" | "visibility" | "ownerId" | "archivedAt" | "deletedAt">,
  hasTraining: boolean,
  viewerId?: string | null,
): PlanListSection {
  if (plan.deletedAt) return "hidden";
  if (!canViewPlan(plan, viewerId)) return "hidden";
  if (hasTraining && isPlanOwner(plan, viewerId)) return "own";
  if (plan.kind === "model") {
    return isPlanOwner(plan, viewerId) ? "my-model" : "global-model";
  }
  return plan.archivedAt ? "archived" : "own";
}

const WEEKDAY_KEYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

/**
 * Dia da semana de uma data real (AAAA-MM-DD), pelo calendário — é o
 * rótulo que acompanha a data exibida no Histórico. Não confundir
 * com o dia da planilha (day_key da execução): treino de segunda
 * feito no domingo exibe a data de domingo e "Domingo"; o dia da
 * planilha é informação separada. A conta é em UTC sobre a data
 * civil, sem deslocamento de fuso.
 */
export function weekdayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return DAY_LABELS[WEEKDAY_KEYS[weekday]];
}

/**
 * Pode excluir? O dono, na própria planilha ou no próprio modelo,
 * ainda não excluída e sem execução em uso — em uso exige pausar
 * antes, para nada sumir debaixo do treino. Excluir modelo global
 * some com ele para todo mundo, sem tocar em cópia já clonada.
 * Excluir some da gestão; o histórico de cargas é do exercício e
 * fica, mesmo com a planilha excluída.
 */
export function canDeletePlan(
  plan: Pick<PlanManagementLike, "kind" | "ownerId" | "deletedAt">,
  hasActiveExecution: boolean,
  viewerId?: string | null,
): boolean {
  return isPlanOwner(plan, viewerId) && !plan.deletedAt
    && !hasActiveExecution;
}
