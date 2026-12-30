// Bloco 3: regras puras da execução e do registro.
// A tela e o banco usam estas regras; nada aqui depende de rede.
import {
  techniqueAppliesToSet, techniqueRecordFields, validateTechniques,
  type PrescribedTechnique, type TechniqueScope,
} from "./plans.js";

/**
 * Estado da execução: uma ativa por vez; pausada retoma de onde
 * parou; concluída encerrou; arquivada saiu da gestão sem apagar
 * registro nenhum (histórico de cargas é do exercício, para sempre).
 */
export type ExecutionStatus = "active" | "paused" | "completed" | "archived";
export type DayStatus = "pending" | "completed" | "incomplete" | "skipped";
export type SetKind = "normal" | "warmup" | "extra" | "other_side";
/** Estado de um registro: feito, pulado ou ainda em andamento. */
export type RecordStatus = "done" | "skipped" | "in_progress";

export interface SetDrop {
  reps: number | null;
  loadKg: number | null;
  pauseSec: number;
}

/**
 * Escada da Tensão Progressiva: `step` é o último degrau fechado
 * (1 rep, depois 2, depois 3…) e `partial` são as reps feitas no
 * degrau seguinte sem fechá-lo (onde quebrou).
 */
export interface LadderState {
  step: number;
  partial: number;
}

export interface RecordedSet {
  kind: SetKind;
  reps: number | null;
  loadKg: number | null;
  drops: SetDrop[];
  /** Só em série de Tensão Progressiva; reps guarda o total da escada. */
  ladder?: LadderState;
}

export interface ExecutionDayLike {
  id: string;
  weekNumber: number;
  dayKey: string;
  plannedDate: string; // AAAA-MM-DD
  status: DayStatus;
}

export const DAY_ORDER = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;

function parseDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = parseDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

/**
 * Data planejada de um dia da execução: a semana 1 começa na data de
 * início e cada dia cai no seu dia da semana dentro daquela semana;
 * semanas seguintes somam 7 dias por semana. Recalculável a qualquer
 * momento a partir da data de início.
 */
export function plannedDate(startDate: string, weekNumber: number, dayKey: string): string {
  const start = parseDate(startDate);
  const startIndex = start.getUTCDay();
  const dayIndex = DAY_ORDER.indexOf(dayKey as (typeof DAY_ORDER)[number]);
  const offset = (dayIndex - startIndex + 7) % 7;
  return addDays(startDate, (weekNumber - 1) * 7 + offset);
}

/**
 * O mínimo da execução para decidir qual é a ativa. Aceita os campos
 * em camelCase (core) e em snake_case (linha do banco/cache), para a
 * tela poder passar a linha como veio.
 */
export interface ExecutionLike {
  id: string;
  status: ExecutionStatus | string;
  createdAt?: string | null;
  updatedAt?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/**
 * A execução ativa, de forma determinística: só "active" conta —
 * pausada, concluída e arquivada nunca abrem como treino. Se o cache
 * tiver mais de uma ativa (estado que o banco não permite, mas o
 * aparelho pode ter guardado), vence a mais recente por updatedAt
 * (sem updatedAt, por createdAt; sem nenhum, o mais antigo possível),
 * depois a criada mais tarde, e o desempate final é o menor id —
 * sempre a mesma escolha, nunca "uma hora uma, outra hora outra".
 */
export function chooseActiveExecution<T extends ExecutionLike>(
  executions: T[],
): T | null {
  const stamp = (e: ExecutionLike): string =>
    e.updatedAt ?? e.updated_at ?? e.createdAt ?? e.created_at ?? "";
  const created = (e: ExecutionLike): string =>
    e.createdAt ?? e.created_at ?? "";
  const actives = executions.filter((e) => e.status === "active");
  actives.sort((a, b) =>
    stamp(b).localeCompare(stamp(a))
    || created(b).localeCompare(created(a))
    || a.id.localeCompare(b.id));
  return actives[0] ?? null;
}

/**
 * Execução que a tela de treino abre: exatamente a ativa (ver
 * chooseActiveExecution). Sem ativa, null — retomar/iniciar é decisão
 * da área Planilhas, nunca chute da tela de treino.
 */
export function resolveTrainingExecution<T extends ExecutionLike>(
  executions: T[],
): T | null {
  return chooseActiveExecution(executions);
}

/** Semana aberta: a primeira com treino pendente. null = tudo encerrado. */
export function openWeek(days: ExecutionDayLike[]): number | null {
  const pending = days.filter((d) => d.status === "pending").map((d) => d.weekNumber);
  return pending.length === 0 ? null : Math.min(...pending);
}

/**
 * Dia que abre ao entrar no app: o treino planejado para hoje, se
 * pendente; se hoje não é dia de treino ou já foi encerrado, o próximo
 * pendente da semana aberta (o primeiro pendente, se todos já passaram).
 * null quando não há pendente.
 */
export function initialTrainingDay<T extends ExecutionDayLike>(days: T[], today: string): T | null {
  const open = openWeek(days);
  if (open === null) return null;
  const pending = days
    .filter((d) => d.weekNumber === open && d.status === "pending")
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
  return pending.find((d) => d.plannedDate === today)
    ?? pending.find((d) => d.plannedDate > today)
    ?? pending[0];
}

/**
 * O que fez a tela de Treino chegar ao dia: abertura/troca de área
 * e volta da folha depois de salvar são chegadas e focam o card
 * "Agora". Navegação manual dentro do Treino e atualização de dados
 * não puxam a tela de quem já está lendo outro ponto.
 */
export type TrainingFocusTrigger =
  | "arrival" | "editor-saved" | "manual" | "data-refresh";

export type TrainingFocusTarget =
  | { kind: "current"; itemId: string }
  | { kind: "top" }
  | null;

/**
 * Destino da rolagem numa chegada ao Treino: dia pendente com
 * exercício atual foca esse card; dia encerrado ou sem "Agora"
 * fica no topo do dia. Fora das chegadas, nenhum foco automático.
 */
export function trainingFocusTarget(
  trigger: TrainingFocusTrigger,
  dayStatus: DayStatus | null,
  currentItemId: string | null,
): TrainingFocusTarget {
  if (trigger !== "arrival" && trigger !== "editor-saved") return null;
  if (dayStatus === "pending" && currentItemId) {
    return { kind: "current", itemId: currentItemId };
  }
  return { kind: "top" };
}

/** Só a semana aberta libera registro; as seguintes ficam bloqueadas. */
export function isWeekUnlocked(days: ExecutionDayLike[], weekNumber: number): boolean {
  const open = openWeek(days);
  return open === null || weekNumber <= open;
}

export function isWeekClosed(days: ExecutionDayLike[], weekNumber: number): boolean {
  const week = days.filter((d) => d.weekNumber === weekNumber);
  return week.length > 0 && week.every((d) => d.status !== "pending");
}

export function isExecutionFinished(days: ExecutionDayLike[]): boolean {
  return days.length > 0 && days.every((d) => d.status !== "pending");
}

export type WeekCellState = "completed" | "current" | "future" | "empty";

export interface WeekSummary {
  total: number;
  current: number;
  remaining: number;
  /** Semana final (domingo a sábado) em datas ISO, ou null sem dias. */
  endsOn: { start: string; end: string } | null;
  cells: { weekNumber: number; state: WeekCellState }[];
}

/**
 * Resumo para a grade de semanas: onde a pessoa está, quantas faltam,
 * quando a planilha termina e o estado de cada semana. Semana sem dia
 * na execução (planilha com semana vazia) é "empty" — futura sem
 * planilha; semana futura com dias segue bloqueada até a atual fechar.
 */
export function weekSummary(days: ExecutionDayLike[], totalWeeks: number): WeekSummary {
  const total = Math.max(totalWeeks, ...days.map((d) => d.weekNumber), 0);
  const open = openWeek(days);
  const current = open ?? total;
  const cells = Array.from({ length: total }, (_, i) => {
    const weekNumber = i + 1;
    const hasDays = days.some((d) => d.weekNumber === weekNumber);
    const state: WeekCellState = !hasDays ? "empty"
      : isWeekClosed(days, weekNumber) ? "completed"
      : weekNumber === open ? "current" : "future";
    return { weekNumber, state };
  });
  let endsOn: WeekSummary["endsOn"] = null;
  if (days.length > 0 && total > 0) {
    const lastWeekDays = days.filter((d) => d.weekNumber === total);
    const reference = lastWeekDays.length > 0
      ? lastWeekDays.map((d) => d.plannedDate).sort()[0]
      : addDays(days.map((d) => d.plannedDate).sort().at(-1)!, (total - Math.max(...days.map((d) => d.weekNumber))) * 7);
    // Domingo da semana final a sábado.
    const start = addDays(reference, -parseDate(reference).getUTCDay());
    endsOn = { start, end: addDays(start, 6) };
  }
  return { total, current, remaining: Math.max(0, total - current), endsOn, cells };
}

/**
 * Pular a semana: só os pendentes daquela semana viram pulados; o já
 * feito não é reescrito.
 */
export function skipWeek<T extends ExecutionDayLike>(days: T[], weekNumber: number): T[] {
  return days.map((d) =>
    d.weekNumber === weekNumber && d.status === "pending"
      ? { ...d, status: "skipped" as DayStatus }
      : d,
  );
}

/**
 * Empurrar a semana: pendentes da semana (e das seguintes, que atrasam
 * junto) ganham 7 dias na data planejada, mantendo o número da semana.
 * Nada vira pulado.
 */
export function pushWeek<T extends ExecutionDayLike>(days: T[], weekNumber: number): T[] {
  return days.map((d) =>
    d.weekNumber >= weekNumber && d.status === "pending"
      ? { ...d, plannedDate: addDays(d.plannedDate, 7) }
      : d,
  );
}

/**
 * Dia da semana em que o treino cai na exibição: o da data planejada,
 * não o dia original da planilha (dayKey). Com troca de dias, o treino
 * de terça feito na segunda aparece como Segunda — a terça não vai na
 * frente da segunda na fileira (correção de 29/12/2026). O dayKey
 * continua sendo a identidade do dia na planilha, só não é o rótulo.
 */
export function displayDayKey(day: Pick<ExecutionDayLike, "plannedDate">): string {
  return DAY_ORDER[parseDate(day.plannedDate).getUTCDay()];
}

/**
 * Ordem de exibição dos dias da execução: semana, depois o dia da
 * semana da data planejada (Domingo a Sábado), sempre nessa ordem —
 * a troca de dias muda qual treino cai em cada dia, não a posição do
 * dia na fileira. Desempate pela data e pelo id, determinístico.
 */
export function sortExecutionDays<T extends ExecutionDayLike>(days: T[]): T[] {
  return [...days].sort((a, b) =>
    a.weekNumber - b.weekNumber
    || DAY_ORDER.indexOf(displayDayKey(a) as (typeof DAY_ORDER)[number])
      - DAY_ORDER.indexOf(displayDayKey(b) as (typeof DAY_ORDER)[number])
    || a.plannedDate.localeCompare(b.plannedDate)
    || a.id.localeCompare(b.id));
}

/** Troca de dias: os dois dias trocam a data planejada entre si. */
export function swapDays<T extends ExecutionDayLike>(days: T[], aId: string, bId: string): T[] {
  const a = days.find((d) => d.id === aId);
  const b = days.find((d) => d.id === bId);
  if (!a || !b || a.id === b.id) return days;
  return days.map((d) => {
    if (d.id === aId) return { ...d, plannedDate: b.plannedDate };
    if (d.id === bId) return { ...d, plannedDate: a.plannedDate };
    return d;
  });
}

/**
 * Volume do dia em kg: repetições × carga das séries válidas, incluindo
 * drops, outro lado e extras. Aquecimento e peso corporal (sem carga)
 * ficam fora.
 */
export function setsVolume(sets: RecordedSet[]): number {
  let total = 0;
  for (const set of sets) {
    if (set.kind === "warmup") continue;
    if (set.reps !== null && set.loadKg !== null) total += set.reps * set.loadKg;
    for (const drop of set.drops) {
      if (drop.reps !== null && drop.loadKg !== null) total += drop.reps * drop.loadKg;
    }
  }
  return total;
}

/** Séries que contam no progresso (aquecimento fora). */
export function countedSets(sets: RecordedSet[]): number {
  return sets.filter((s) => s.kind !== "warmup" && s.reps !== null).length;
}

/**
 * Reps feitas nas séries válidas, incluindo quedas, outro lado e
 * extras; aquecimento fora. É a mesma base do volume, sem a carga:
 * peso corporal conta reps, e a escada já grava o total em reps.
 */
export function setsReps(sets: RecordedSet[]): number {
  let total = 0;
  for (const set of sets) {
    if (set.kind === "warmup") continue;
    total += set.reps ?? 0;
    for (const drop of set.drops) total += drop.reps ?? 0;
  }
  return total;
}

/** Maior carga do registro, sem aquecimento. null se peso corporal. */
export function maxLoad(sets: RecordedSet[]): number | null {
  let max: number | null = null;
  for (const set of sets) {
    if (set.kind === "warmup") continue;
    const loads = [set.loadKg, ...set.drops.map((d) => d.loadKg)];
    for (const load of loads) {
      if (load !== null && (max === null || load > max)) max = load;
    }
  }
  return max;
}

/**
 * Chave da combinação exata de técnicas realmente feitas: sugestão da
 * última vez e carga máxima seguem esta combinação.
 */
export function techniqueComboKey(techniqueIds: number[]): string {
  return [...new Set(techniqueIds)].sort((a, b) => a - b).join("+");
}

export interface LastRecordLike {
  exerciseId: number;
  techniqueIds: number[];
  recordedOn: string;
  sets: RecordedSet[];
}

/** Último registro do exercício com a mesma combinação de técnicas. */
export function lastRecordFor<T extends LastRecordLike>(
  records: T[],
  exerciseId: number,
  techniqueIds: number[],
): T | null {
  const key = techniqueComboKey(techniqueIds);
  const matches = records
    .filter((r) => r.exerciseId === exerciseId && techniqueComboKey(r.techniqueIds) === key)
    .sort((a, b) => b.recordedOn.localeCompare(a.recordedOn));
  return matches[0] ?? null;
}

/** Carga máxima histórica do exercício na combinação exata de técnicas. */
export function personalRecord(
  records: LastRecordLike[],
  exerciseId: number,
  techniqueIds: number[],
): number | null {
  const key = techniqueComboKey(techniqueIds);
  let max: number | null = null;
  for (const record of records) {
    if (record.exerciseId !== exerciseId) continue;
    if (techniqueComboKey(record.techniqueIds) !== key) continue;
    const load = maxLoad(record.sets);
    if (load !== null && (max === null || load > max)) max = load;
  }
  return max;
}

/**
 * Monta as séries iniciais do registro a partir da prescrição: séries
 * prescritas em branco, com as quedas da técnica estrutural já vinculadas
 * nas séries em que ela vale (exercício inteiro, uma série ou só a
 * última). Pausa 0 = drop sem pausa; pausa > 0 = rest-pause/1 Rest.
 */
export function initialSets(input: {
  prescribedSets: number | null;
  drops: number;
  pauseSec: number;
  scope: "exercise" | "set" | "last_set" | null;
  setIndex: number | null;
  otherSide?: boolean;
}): RecordedSet[] {
  const count = input.prescribedSets ?? 1;
  const sets: RecordedSet[] = [];
  for (let i = 1; i <= count; i += 1) {
    const applies =
      input.drops > 0 &&
      (input.scope === "exercise" ||
        (input.scope === "last_set" && i === count) ||
        (input.scope === "set" && i === input.setIndex));
    const drops = applies
      ? Array.from({ length: input.drops }, () => ({
          reps: null,
          loadKg: null,
          pauseSec: input.pauseSec,
        }))
      : [];
    sets.push({ kind: "normal", reps: null, loadKg: null, drops });
    // Outro lado é por série: cada série prescrita ganha a sua linha
    // logo abaixo, com as mesmas quedas prescritas da série.
    if (input.otherSide) {
      sets.push({
        kind: "other_side", reps: null, loadKg: null,
        drops: drops.map((d) => ({ ...d })),
      });
    }
  }
  return sets;
}

/**
 * Garante o outro lado por série num registro existente: o n-ésimo
 * "outro lado" gravado (formato antigo: um só embaixo de todas, ou
 * vários no fim) vai para logo abaixo da n-ésima série; série sem
 * outro lado ganha uma linha em branco (com as quedas da série, para
 * técnica estrutural valer nos dois lados). Outro lado além do número
 * de séries é preservado no fim — nada gravado some. Aquecimento e
 * série extra mantêm a posição.
 */
export function ensureOtherSidePerSet(sets: RecordedSet[]): RecordedSet[] {
  const others = sets.filter((s) => s.kind === "other_side");
  const rest = sets.filter((s) => s.kind !== "other_side");
  const out: RecordedSet[] = [];
  let seriesCount = 0;
  for (const set of rest) {
    out.push(set);
    if (set.kind !== "normal" && set.kind !== "extra") continue;
    seriesCount += 1;
    const existing = others[seriesCount - 1];
    if (existing) {
      out.push(existing.drops.length > 0 || set.drops.length === 0
        ? existing
        : { ...existing, drops: set.drops.map((d) => ({ ...d, reps: null, loadKg: null })) });
    } else {
      out.push({
        kind: "other_side", reps: null, loadKg: null,
        drops: set.drops.map((d) => ({ ...d, reps: null, loadKg: null })),
      });
    }
  }
  out.push(...others.slice(seriesCount));
  return out;
}

/**
 * Copiar série anterior é por série completa, não por linha: copia
 * reps, carga e quedas da série anterior inteira (lado principal e
 * outro lado) para a série do índice dado. Aquecimento não é série;
 * série extra copia da anterior também. Linha sem correspondente na
 * série anterior fica como está. Sem série anterior, nada muda.
 */
export function copyPreviousSeries(sets: RecordedSet[], targetIndex: number): RecordedSet[] {
  const isSeriesStart = (kind: SetKind) => kind === "normal" || kind === "extra";
  const starts = sets.map((s, i) => (isSeriesStart(s.kind) ? i : -1)).filter((i) => i >= 0);
  const targetStart = [...starts].reverse().find((i) => i <= targetIndex);
  if (targetStart === undefined) return sets;
  const previousStart = [...starts].reverse().find((i) => i < targetStart);
  if (previousStart === undefined) return sets;
  const group = (start: number) => {
    const nextStart = starts.find((i) => i > start) ?? sets.length;
    return sets.slice(start, nextStart)
      .map((set, offset) => ({ set, index: start + offset }))
      .filter(({ set }) => set.kind !== "warmup");
  };
  const previous = group(previousStart);
  const out = [...sets];
  for (const { set, index } of group(targetStart)) {
    const source = previous.find((p) => p.set.kind === set.kind)?.set
      ?? (set.kind === "extra" ? previous.find((p) => p.set.kind === "normal")?.set : undefined)
      ?? (set.kind === "normal" ? previous.find((p) => p.set.kind === "extra")?.set : undefined);
    if (!source) continue;
    out[index] = {
      ...set, reps: source.reps, loadKg: source.loadKg,
      drops: source.drops.map((d) => ({ ...d })),
      ladder: source.ladder ? { ...source.ladder } : undefined,
    };
  }
  return out;
}

/**
 * Número da série a que uma linha do registro pertence, para decidir
 * onde a técnica vale: série normal é o seu ordinal; série extra vem
 * depois das prescritas (total de normais + ordinal da extra); outro
 * lado pertence à série (normal ou extra) logo acima dele.
 * Aquecimento e outro lado órfão (sem série acima) não têm número.
 */
export function seriesNumberForRow(kinds: SetKind[], index: number): number | null {
  const kind = kinds[index];
  if (kind === "warmup") return null;
  if (kind === "normal") {
    return kinds.slice(0, index + 1).filter((k) => k === "normal").length;
  }
  if (kind === "extra") {
    const totalNormal = kinds.filter((k) => k === "normal").length;
    return totalNormal + kinds.slice(0, index + 1).filter((k) => k === "extra").length;
  }
  for (let i = index - 1; i >= 0; i -= 1) {
    if (kinds[i] === "normal" || kinds[i] === "extra") {
      return seriesNumberForRow(kinds, i);
    }
  }
  return null;
}

/**
 * A técnica vale nesta linha do registro? Série prescrita e seu outro
 * lado seguem o escopo prescrito. Série extra (e o outro lado dela) é
 * outra série feita do mesmo jeito: técnica do exercício inteiro ou
 * da última série vale nela também — leitura do Cluster, escada,
 * quedas e ⚠️ acompanham a extra. Técnica de uma série específica só
 * vale na extra se o número dela for o prescrito. Aquecimento nunca.
 */
export function techniqueAppliesToRow(
  technique: { scope: TechniqueScope; setIndex: number | null },
  kind: SetKind,
  seriesNumber: number | null,
  totalSets: number,
): boolean {
  if (kind === "warmup" || seriesNumber === null) return false;
  if (seriesNumber > totalSets) {
    return technique.scope === "exercise" || technique.scope === "last_set"
      || technique.setIndex === seriesNumber;
  }
  return techniqueAppliesToSet(technique, seriesNumber, totalSets);
}

/**
 * Divisor entre dois blocos do registro: entre um lado e o outro do
 * unilateral não há descanso nem linha ("none") — descanso entre lados
 * só se um dia for explícito na prescrição. Entre séries, divisor com
 * o descanso prescrito embutido ("rest"). Depois do aquecimento, só a
 * linha ("plain"). Sem próximo bloco, nada.
 */
export function setDividerAfter(
  current: SetKind, next: SetKind | null,
): "rest" | "plain" | "none" {
  if (next === null || next === "other_side") return "none";
  if (current === "warmup") return "plain";
  return "rest";
}

/**
 * Limpa o registro ao completar: série prescrita não feita (em branco,
 * sem quedas preenchidas) sai; o que foi feito fica.
 */
export function cleanSets(sets: RecordedSet[]): RecordedSet[] {
  return sets
    .map((set) => ({
      ...set,
      drops: set.drops.filter((d) => d.reps !== null || d.loadKg !== null),
    }))
    .filter((set) => set.reps !== null || set.loadKg !== null || set.drops.length > 0);
}

// --- Estado do registro e conclusão do dia ---

/** Registro encerrado: feito ou pulado. Em andamento não encerra. */
export function isRecordConcluded(status: RecordStatus): boolean {
  return status === "done" || status === "skipped";
}

/**
 * Registro completo: toda série normal e todo outro lado têm reps (e
 * carga, salvo peso corporal), e as quedas idem. Aquecimento e série
 * extra em branco não bloqueiam — mas parcialmente preenchidos (só
 * reps, só carga, queda pela metade) bloqueiam: ou a linha está
 * inteira em branco, ou está inteira preenchida. Sem série normal,
 * incompleto.
 */
export function isRecordComplete(sets: RecordedSet[], bodyweight: boolean): boolean {
  const unitComplete = (reps: number | null, loadKg: number | null): boolean =>
    reps !== null && (bodyweight || loadKg !== null);
  const unitBlank = (reps: number | null, loadKg: number | null): boolean =>
    reps === null && loadKg === null;
  const setComplete = (set: RecordedSet): boolean =>
    unitComplete(set.reps, set.loadKg) &&
    set.drops.every((d) => unitComplete(d.reps, d.loadKg));
  if (!sets.some((s) => s.kind === "normal")) return false;
  return sets.every((set) => {
    if (set.kind === "warmup" || set.kind === "extra") {
      const blank = unitBlank(set.reps, set.loadKg) &&
        set.drops.every((d) => unitBlank(d.reps, d.loadKg));
      return blank || setComplete(set);
    }
    return setComplete(set);
  });
}

/**
 * Estado ao salvar: "done" se a pessoa concluiu na mão ou se o
 * registro já está completo; senão continua em andamento.
 */
export function recordSaveStatus(
  sets: RecordedSet[], bodyweight: boolean, conclude: boolean,
): "done" | "in_progress" {
  return conclude || isRecordComplete(sets, bodyweight) ? "done" : "in_progress";
}

/**
 * O dia fecha sozinho quando está pendente, tem itens e todos eles
 * têm registro encerrado (feito ou pulado). Dia já encerrado, dia sem
 * itens ou item sem registro (ou em andamento) não fecha.
 */
export function dayAutoCompletes(
  dayStatus: DayStatus,
  itemIds: string[],
  records: { planItemId: string; status: RecordStatus }[],
): boolean {
  if (dayStatus !== "pending" || itemIds.length === 0) return false;
  return itemIds.every((itemId) =>
    records.some((r) => r.planItemId === itemId && isRecordConcluded(r.status)));
}

/**
 * Exercício extra ao fim do dia (29/12/2026): fora da prescrição,
 * adicionado no treino quando a flag da planilha está ligada. Dia
 * pendente recebe direto; dia já concluído reabre para o extra
 * (continuar treinando), sem apagar celebração nem registro. Dia
 * pulado/incompleto e semana bloqueada não recebem extra.
 */
export function canAddExtraExercise(input: {
  enabled: boolean;
  weekUnlocked: boolean;
  dayStatus: DayStatus;
}): boolean {
  return input.enabled && input.weekUnlocked
    && (input.dayStatus === "pending" || input.dayStatus === "completed");
}

/** Adicionar extra num dia concluído reabre o dia. */
export function extraExerciseReopensDay(dayStatus: DayStatus): boolean {
  return dayStatus === "completed";
}

/**
 * Técnica do exercício extra (29/12/2026): só o extra escolhe
 * técnica na hora — exercício prescrito segue a planilha. Vale a
 * mesma combinação da prescrição: até 3 técnicas, no máximo 1
 * estrutural, sempre no exercício inteiro. Tocar numa já escolhida
 * tira; tocar numa que quebra a regra não aplica e devolve o
 * motivo, para a tela avisar sem perder o que já estava montado.
 */
export function toggleExtraTechnique(
  current: PrescribedTechnique[],
  candidate: PrescribedTechnique,
): { techniques: PrescribedTechnique[]; error: string | null } {
  if (current.some((t) => t.techniqueId === candidate.techniqueId)) {
    return {
      techniques: current.filter((t) => t.techniqueId !== candidate.techniqueId),
      error: null,
    };
  }
  const next = [...current, candidate];
  const errors = validateTechniques(next);
  return errors.length > 0
    ? { techniques: current, error: errors[0] }
    : { techniques: next, error: null };
}

/**
 * Remonta a estrutura do registro do extra quando a técnica muda,
 * preservando o que já foi digitado: quedas da técnica
 * (Drop-Set/Rest-Pause/1 Rest) nascem na quantidade/pausa dela,
 * outro lado do No-Stop nasce por série e a escada da Tensão
 * Progressiva passa a valer. Ao trocar/tirar a técnica, só sai
 * estrutura em branco (queda/outro lado sem nada digitado); queda
 * ou outro lado preenchidos ficam, e a escada removida vira o
 * total de reps na série. `removed` lista o que saiu, para a tela
 * avisar. `keepOtherSide` segura o outro lado que vem do exercício
 * unilateral, não da técnica. Aquecimento não é mexido.
 */
export function applyTechniqueStructure(
  sets: RecordedSet[],
  techniques: PrescribedTechnique[],
  options: { keepOtherSide?: boolean } = {},
): { sets: RecordedSet[]; removed: string[] } {
  const fields = techniqueRecordFields(techniques);
  const removed: string[] = [];
  const blankUnit = (reps: number | null, loadKg: number | null): boolean =>
    reps === null && loadKg === null;
  const blankDrop = (d: SetDrop): boolean => blankUnit(d.reps, d.loadKg);
  const blankSet = (s: RecordedSet): boolean =>
    blankUnit(s.reps, s.loadKg) && s.drops.every(blankDrop)
    && (s.ladder?.step ?? 0) === 0 && (s.ladder?.partial ?? 0) === 0;

  let rows = sets;
  if (fields.otherSide) {
    rows = ensureOtherSidePerSet(rows);
  } else if (!options.keepOtherSide) {
    const kept = rows.filter(
      (s) => s.kind !== "other_side" || !blankSet(s));
    if (kept.length !== rows.length) removed.push("outro lado em branco");
    rows = kept;
  }

  let removedBlankDrops = false;
  rows = rows.map((set) => {
    if (set.kind === "warmup") return set;
    let drops: SetDrop[];
    if (fields.drops) {
      // Queda já digitada fica como está; a em branco assume a
      // pausa da técnica nova e a quantidade completa até o padrão.
      drops = set.drops.map((d) => blankDrop(d)
        ? { ...d, pauseSec: fields.drops!.pauseSec } : d);
      while (drops.length < fields.drops.count) {
        drops.push({ reps: null, loadKg: null, pauseSec: fields.drops.pauseSec });
      }
      // Mais quedas em branco do que o padrão da técnica nova:
      // o excedente em branco sai, a preenchida fica.
      const excess = drops.length - fields.drops.count;
      if (excess > 0) {
        let toRemove = excess;
        drops = drops.filter((d) => {
          if (toRemove > 0 && blankDrop(d)) {
            toRemove -= 1;
            removedBlankDrops = true;
            return false;
          }
          return true;
        });
      }
    } else {
      drops = set.drops.filter((d) => !blankDrop(d));
      if (drops.length !== set.drops.length) removedBlankDrops = true;
    }
    let next: RecordedSet = { ...set, drops };
    if (!fields.ladder && set.ladder) {
      next = {
        ...next,
        reps: set.ladder.step > 0
          ? ladderTotal(set.ladder.step, set.ladder.partial) : set.reps,
        ladder: undefined,
      };
      if (set.ladder.step > 0 && !removed.includes("escada (total de reps mantido)")) {
        removed.push("escada (total de reps mantido)");
      }
    }
    return next;
  });
  if (removedBlankDrops) removed.unshift("quedas em branco");
  return { sets: rows, removed };
}

export type CelebrationLevel = "day" | "week" | "plan";

/**
 * Qual celebração mostrar quando um dia é concluído (29/12/2026):
 * o maior feito manda — planilha > semana > dia — e só na transição
 * real de concluir. Dia que já estava encerrado (reabrir dia
 * concluído, massa de teste, só abrir a tela) não celebra; dia sem
 * nenhum exercício feito (tudo pulado) também não. Semana/planilha
 * só celebram se este fechamento foi o que as fechou.
 */
export function celebrationLevel(input: {
  dayWasPending: boolean;
  hasDoneRecord: boolean;
  weekWasClosed: boolean;
  weekNowClosed: boolean;
  executionWasFinished: boolean;
  executionNowFinished: boolean;
}): CelebrationLevel | null {
  if (!input.dayWasPending || !input.hasDoneRecord) return null;
  if (!input.executionWasFinished && input.executionNowFinished) return "plan";
  if (!input.weekWasClosed && input.weekNowClosed) return "week";
  return "day";
}

// --- Escada (Tensão Progressiva) ---

/**
 * Total de reps da escada: soma dos degraus fechados (1+2+…+step)
 * mais o parcial onde quebrou. Sem degrau fechado, só o parcial.
 */
export function ladderTotal(step: number, partial: number): number {
  return step <= 0 ? partial : (step * (step + 1)) / 2 + partial;
}

/**
 * Métrica da escada pelo degrau alcançado: degrau fechado mais a
 * fração do parcial dentro do próximo degrau (degrau 3 com parcial 2
 * de 4 = 3.5). Comparável entre registros mesmo com totais próximos.
 */
export function ladderMetric(step: number, partial: number): number {
  const reached = Math.max(step, 0);
  return reached + partial / (reached + 1);
}

/**
 * Quantos degraus a tela mostra: o prescrito ou o já feito, o que for
 * maior, e pelo menos 1 — sem prescrição, a escada nasce com 1 degrau
 * e cresce conforme a pessoa avança.
 */
export function ladderShownSteps(
  prescribedStep: number | null | undefined, doneStep: number,
): number {
  return Math.max(prescribedStep || 0, doneStep, 1);
}

// --- Cluster ---

export interface ClusterReading {
  /** Blocos inteiros fechados. */
  blocks: number;
  /** Reps no bloco em que quebrou (0 = fechou exato). */
  remainder: number;
  label: string;
  /** Leitura curta para embaixo da série: "= 5 blocos de 3 + 1". */
  shortLabel: string;
}

/**
 * Leitura do total de reps em blocos de Cluster: 16 reps em blocos de
 * 3 = "5 blocos de 3 + 1 onde quebrou"; fechando exato, sem o resto.
 * A leitura curta ("= 5 blocos de 3 + 1") vai embaixo de cada série,
 * sem repetir a parte fixa da técnica. Total ausente/não positivo ou
 * bloco menor que 1 não tem leitura.
 */
export function clusterReading(
  totalReps: number | null, blockReps: number,
): ClusterReading | null {
  if (totalReps === null || !Number.isFinite(totalReps) || totalReps <= 0) return null;
  if (!Number.isFinite(blockReps) || blockReps < 1) return null;
  const blocks = Math.floor(totalReps / blockReps);
  const remainder = totalReps % blockReps;
  const base = `${blocks} ${blocks === 1 ? "bloco" : "blocos"} de ${blockReps}`;
  return {
    blocks, remainder,
    label: remainder > 0 ? `${base} + ${remainder} onde quebrou` : base,
    shortLabel: remainder > 0 ? `= ${base} + ${remainder}` : `= ${base}`,
  };
}

// --- Fila de sincronização offline ---

export interface SyncOp {
  id: string;
  table: string;
  kind: "upsert" | "delete";
  row: Record<string, unknown>;
  queuedAt: number;
}

const NON_ACTIVE_EXECUTION_STATUSES = new Set(["paused", "completed", "archived"]);

const isActiveExecutionUpsert = (op: SyncOp): boolean =>
  op.table === "executions" && op.kind === "upsert" && op.row.status === "active";

/**
 * Operação que libera o lugar de execução ativa no banco: upsert de
 * execução não-ativa (pausar/concluir/arquivar a que estava ativa) ou
 * delete de uma execução. Upsert sem status conhecido não conta —
 * no banco o padrão é "active", então ele não libera nada.
 */
const freesActiveExecutionSlot = (op: SyncOp): boolean =>
  op.table === "executions"
  && (op.kind === "delete"
    || (op.kind === "upsert"
      && NON_ACTIVE_EXECUTION_STATUSES.has(String(op.row.status))));

/**
 * Dependência de chave estrangeira entre operações da fila: a linha
 * "pai" precisa existir no servidor antes da "filha" que aponta
 * para ela. Incidente de 30/12/2026: salvar o registro do exercício
 * extra re-enfileirava o extra (com a técnica) DEPOIS do registro —
 * o upsert substituía o do extra e ia para o fim da fila — e o
 * registro batia na FK do extra que nunca tinha subido, travando
 * 17 alterações atrás dele.
 */
const SYNC_PARENT_REFS: Record<string, [string, string][]> = {
  // tabela filha -> [campo que aponta, tabela pai]
  execution_days: [["execution_id", "executions"]],
  execution_records: [
    ["execution_day_id", "execution_days"],
    ["extra_exercise_id", "execution_extra_exercises"],
  ],
  execution_extra_exercises: [["execution_day_id", "execution_days"]],
  execution_own_items: [["execution_day_id", "execution_days"]],
};

/** A operação `op` aponta para a linha que `parent` grava? */
export function syncOpDependsOn(op: SyncOp, parent: SyncOp): boolean {
  if (op.kind !== "upsert" || parent.kind !== "upsert") return false;
  if (op.id === parent.id) return false;
  return (SYNC_PARENT_REFS[op.table] ?? []).some(
    ([field, table]) => table === parent.table
      && op.row[field] != null && op.row[field] === parent.row.id);
}

/**
 * Ordem segura de envio da fila: quem libera o lugar de ativa vai
 * antes de quem ativa outra execução, e linha pai vai antes da
 * filha que aponta para ela. Sem isso, retomar a execução B antes
 * de pausar a A bateria no índice único de uma ativa por usuário, e
 * o registro do extra bateria na FK do extra ainda não sincronizado.
 * O movimento é mínimo: só a operação necessária sobe, para logo
 * antes da primeira que depende dela; todo o resto mantém a ordem
 * de chegada. Operação da mesma execução nunca passa na frente da
 * ativação dela — o estado final dela é o último que foi pedido.
 * Fila antiga já persistida no aparelho também se reordena ao ler.
 */
export function orderSyncOps(queue: SyncOp[]): SyncOp[] {
  const ordered: SyncOp[] = [];
  for (const op of queue) {
    let insertAt = -1;
    if (freesActiveExecutionSlot(op)) {
      insertAt = ordered.findIndex(
        (q) => isActiveExecutionUpsert(q) && q.row.id !== op.row.id);
    }
    if (insertAt < 0 && op.kind === "upsert") {
      insertAt = ordered.findIndex((q) => syncOpDependsOn(q, op));
    }
    if (insertAt >= 0) ordered.splice(insertAt, 0, op);
    else ordered.push(op);
  }
  return ordered;
}

/**
 * Motivo legível de uma recusa de sincronização, sem nome de
 * constraint nem jargão do banco para o usuário.
 */
export function syncErrorMessage(raw: string): string {
  const text = raw.toLowerCase();
  if (text.includes("extra_exercise_id")) {
    return "um exercício extra ainda não chegou ao servidor";
  }
  if (text.includes("foreign key")) {
    return "uma alteração depende de outra que ainda não subiu";
  }
  if (text.includes("duplicate key") || text.includes("unique")) {
    return "o servidor já tem um registro igual";
  }
  if (text.includes("row-level security") || text.includes("permission")) {
    return "o servidor não autorizou esta alteração";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "sem conexão com o servidor";
  }
  return "o servidor recusou uma alteração";
}

/**
 * Enfileira uma mutação. Upsert do mesmo registro substitui o anterior
 * (só o estado final importa); delete remove upserts pendentes do mesmo
 * registro. A fila é persistida no aparelho e drenada ao voltar a rede,
 * já na ordem segura de orderSyncOps.
 */
export function enqueueOp(queue: SyncOp[], op: SyncOp): SyncOp[] {
  const rowId = op.row.id;
  const rest = queue.filter((q) => !(q.table === op.table && q.row.id === rowId)
    // Apagar o exercício extra leva o registro dele junto no banco
    // (cascade): upsert pendente desse registro não pode sobrar na
    // fila, senão sincroniza apontando para um extra que não existe.
    && !(op.table === "execution_extra_exercises" && op.kind === "delete"
      && q.table === "execution_records"
      && q.row.extra_exercise_id === rowId));
  return orderSyncOps([...rest, op]);
}

/**
 * Próxima operação a enviar, já na ordem segura — fila antiga
 * persistida no aparelho também drena pausando antes de ativar.
 */
export function nextOp(queue: SyncOp[]): SyncOp | null {
  const ordered = orderSyncOps(queue);
  return ordered.length === 0 ? null : ordered[0];
}

export function dequeueOp(queue: SyncOp[], opId: string): SyncOp[] {
  return queue.filter((q) => q.id !== opId);
}

/**
 * Aplica as operações ainda pendentes da fila sobre as linhas que
 * vieram do servidor, para a tela mostrar o estado do aparelho
 * enquanto a sincronização não termina. Sem isso, recarregar o app
 * (ex.: atualização do PWA após um deploy) com a fila travada fazia
 * o servidor "vencer" e os registros não sincronizados sumiam da
 * tela, mesmo continuando na fila (incidente de 29/12/2026).
 * Upsert substitui a linha de mesmo id ou acrescenta; delete remove.
 * Operação de outra tabela não mexe nas linhas.
 */
export function applySyncOps<T extends { id: unknown }>(
  table: string,
  rows: T[],
  queue: SyncOp[],
): T[] {
  let result = rows;
  for (const op of orderSyncOps(queue)) {
    if (op.table !== table) continue;
    if (op.kind === "delete") {
      result = result.filter((r) => r.id !== op.row.id);
    } else if (result.some((r) => r.id === op.row.id)) {
      result = result.map((r) =>
        r.id === op.row.id ? { ...r, ...op.row } as T : r);
    } else {
      result = [...result, op.row as T];
    }
  }
  return result;
}
