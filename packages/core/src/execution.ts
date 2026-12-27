// Bloco 3: regras puras da execução e do registro.
// A tela e o banco usam estas regras; nada aqui depende de rede.

export type ExecutionStatus = "active" | "paused" | "completed";
export type DayStatus = "pending" | "completed" | "incomplete" | "skipped";
export type SetKind = "normal" | "warmup" | "extra" | "other_side";

export interface SetDrop {
  reps: number | null;
  loadKg: number | null;
  pauseSec: number;
}

export interface RecordedSet {
  kind: SetKind;
  reps: number | null;
  loadKg: number | null;
  drops: SetDrop[];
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
    };
  }
  return out;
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

// --- Fila de sincronização offline ---

export interface SyncOp {
  id: string;
  table: string;
  kind: "upsert" | "delete";
  row: Record<string, unknown>;
  queuedAt: number;
}

/**
 * Enfileira uma mutação. Upsert do mesmo registro substitui o anterior
 * (só o estado final importa); delete remove upserts pendentes do mesmo
 * registro. A fila é persistida no aparelho e drenada ao voltar a rede.
 */
export function enqueueOp(queue: SyncOp[], op: SyncOp): SyncOp[] {
  const rowId = op.row.id;
  const rest = queue.filter((q) => !(q.table === op.table && q.row.id === rowId));
  return [...rest, op];
}

/** Próxima operação a enviar (ordem de chegada), ou null se vazia. */
export function nextOp(queue: SyncOp[]): SyncOp | null {
  return queue.length === 0 ? null : queue[0];
}

export function dequeueOp(queue: SyncOp[], opId: string): SyncOp[] {
  return queue.filter((q) => q.id !== opId);
}
