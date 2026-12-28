import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DAY_LABELS, cleanSets, clusterReading, copyPreviousSeries,
  countedSets, dayAutoCompletes, displayDayFocus, ensureOtherSidePerSet, initialSets,
  initialTrainingDay, isExecutionFinished, isRecordComplete,
  isRecordConcluded, isWeekUnlocked, ladderShownSteps, ladderTotal,
  lastRecordFor, maxLoad, openWeek, parsePrescribedReps, personalRecord, plannedDate,
  prescriptionLabel, pushWeek, recordSaveStatus, resolveRecordDisplay,
  seriesNumberForRow, setDividerAfter, setsVolume, shortDayLabel, skipWeek, swapDays,
  techniqueAppliesToRow, techniqueRecordFields, techniqueShortLabel, weekSummary,
  validateTechniques, withTechniqueParamDefaults, youtubeEmbedUrl,
  type DayStatus, type ExecutionStatus, type PrescribedTechnique,
  type RecordDisplayOverrides, type RecordedSet, type RecordStatus,
  type SetKind, type TechniqueScope,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { Collapsible, ContextMenu, WeekGrid } from "./ui";
import { flushQueue, loadCache, onQueueChange, queueMutation, saveCache } from "./sync";

interface Plan { id: string; name: string; readonly: boolean; draft: boolean; availability: string; record_display: RecordDisplayOverrides | null; }
interface Week { id: string; plan_id: string; week_number: number; }
interface PlanDay { id: string; plan_id: string; week_id: string; day_key: string; focus: string; position: number; }
interface Item {
  id: string; plan_id: string; day_id: string; exercise_id: number; display_name: string;
  position: number; sets: number | null; reps_label: string; rest_min: number | null;
  rest_max: number | null; variation: string; note: string;
  group_key: string | null; group_kind: string | null; group_rest_sec: number | null;
  record_display: RecordDisplayOverrides | null;
}
interface ItemTech {
  id: string; item_id: string; technique_id: number; scope: TechniqueScope;
  set_index: number | null; params: Record<string, unknown>; position: number;
}
interface PlanOwn { id: string; day_id: string; kind: string; name: string; minutes: number | null; position: number; }
interface Exercise {
  id: number; name: string; muscle_group: string; modality: string | null;
  video_url: string | null; video_status: string;
}
interface Technique {
  id: number; name: string; kind: string; description: string | null;
  params: Record<string, unknown>; video_url: string | null;
}
interface Execution {
  id: string; owner_id: string; plan_id: string; status: ExecutionStatus;
  started_on: string; updated_at: string;
}
interface ExecDay {
  id: string; owner_id: string; execution_id: string; plan_day_id: string;
  week_number: number; day_key: string; planned_date: string;
  status: DayStatus; comment: string; closed_at: string | null;
}
interface DoneTechnique { id: number; name: string; kind: string; params: Record<string, unknown>; }
interface RecordRow {
  id: string; owner_id: string; execution_day_id: string; plan_item_id: string;
  exercise_id: number; status: RecordStatus; techniques: DoneTechnique[];
  sets: RecordedSet[]; comment: string; recorded_on: string; updated_at: string;
}
interface ExecOwn {
  id: string; owner_id: string; execution_day_id: string;
  plan_own_item_id: string | null; kind: string; name: string;
  minutes: number | null; done: boolean; position: number;
}
interface Snapshot {
  ownerId: string; plans: Plan[]; weeks: Week[]; planDays: PlanDay[];
  items: Item[]; itemTechs: ItemTech[]; planOwn: PlanOwn[];
  exercises: Exercise[]; techniques: Technique[]; executions: Execution[];
  execDays: ExecDay[]; records: RecordRow[]; execOwn: ExecOwn[];
}

const EMPTY: Snapshot = {
  ownerId: "", plans: [], weeks: [], planDays: [], items: [], itemTechs: [],
  planOwn: [], exercises: [], techniques: [], executions: [], execDays: [],
  records: [], execOwn: [],
};

const DAY_SHORT: Record<string, string> = {
  dom: "Dom", seg: "Seg", ter: "Ter", qua: "Qua", qui: "Qui", sex: "Sex", sab: "Sáb",
};
const STATUS_LABEL: Record<DayStatus, string> = {
  pending: "pendente", completed: "concluído", incomplete: "incompleto", skipped: "pulado",
};

function restSeconds(item: Item | undefined): number | null {
  if (!item) return null;
  const sec = item.rest_max ?? item.rest_min;
  return sec && sec > 0 ? sec : null;
}

function groupCaption(items: Item[]): string {
  const first = items[0];
  const last = items[items.length - 1];
  const kind = first.group_kind === "tri-set" ? "Tri-set" : "Bi-set";
  const between = first.rest_max ?? first.rest_min ?? 0;
  const after = last.rest_max ?? last.rest_min ?? first.group_rest_sec;
  const betweenText = between > 0
    ? `${between}s entre os exercícios`
    : items.length > 2 ? "sem descanso entre eles" : "sem descanso entre os dois";
  return `${kind} · ${betweenText}${after ? ` · ${after}s depois` : ""}`;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function fmtDayMonth(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}
async function fetchAll<T>(table: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from(table).select("*").range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}
const numOrNull = (v: string): number | null => {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

// ---------------- Cronômetro de descanso ----------------

export function RestTimer({
  prescribedSec = null,
  pauseSec = null,
  betweenSec = null,
}: {
  prescribedSec?: number | null;
  pauseSec?: number | null;
  betweenSec?: number | null;
} = {}) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [pausedMs, setPausedMs] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; nodes: OscillatorNode[] } | null>(null);
  const warnedRef = useRef(false);

  const cancelBeeps = useCallback(() => {
    for (const node of audioRef.current?.nodes ?? []) {
      try { node.stop(); } catch { /* já parou */ }
      node.disconnect();
    }
    if (audioRef.current) audioRef.current.nodes = [];
  }, []);

  // Apitos agendados no relógio do Web Audio já no toque de iniciar:
  // 1 apito faltando 5s; ao zerar, 2 curtos + 1 longo, volume alto.
  // Agendar (em vez de criar o som no fim) é o que dá chance de tocar
  // mesmo se a tela bloquear durante o descanso.
  const scheduleBeeps = useCallback((seconds: number) => {
    cancelBeeps();
    try {
      const ctx = audioRef.current?.ctx ?? new AudioContext();
      void ctx.resume();
      const beeps: { at: number; duration: number; frequency: number }[] = [
        ...(seconds > 5 ? [{ at: seconds - 5, duration: 0.2, frequency: 660 }] : []),
        { at: seconds, duration: 0.15, frequency: 880 },
        { at: seconds + 0.25, duration: 0.15, frequency: 880 },
        { at: seconds + 0.5, duration: 0.7, frequency: 880 },
      ];
      const nodes = beeps.map(({ at, duration, frequency }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startAt = ctx.currentTime + at;
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.9, startAt + 0.02);
        gain.gain.setValueAtTime(0.9, startAt + Math.max(0.02, duration - 0.03));
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(startAt); osc.stop(startAt + duration + 0.05);
        return osc;
      });
      // Keep-alive silencioso até depois do último apito: sem ele, o
      // contexto pode ser suspenso pelo sistema entre o aviso dos 5s
      // (que toca) e os apitos do zero (que não tocavam com tela
      // bloqueada). Todos os apitos usam o mesmo agendamento.
      const keepAlive = ctx.createOscillator();
      const keepGain = ctx.createGain();
      keepAlive.frequency.value = 1;
      keepGain.gain.value = 0.0001;
      keepAlive.connect(keepGain); keepGain.connect(ctx.destination);
      keepAlive.start(ctx.currentTime);
      keepAlive.stop(ctx.currentTime + seconds + 2);
      audioRef.current = { ctx, nodes: [...nodes, keepAlive] };
    } catch { /* sem áudio: vibração tenta no fim */ }
  }, [cancelBeeps]);

  const acquireWakeLock = useCallback(() => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock?.request("screen").then((lock) => { wakeRef.current = lock; }).catch(() => undefined);
  }, []);

  const stop = useCallback(() => {
    setEndsAt(null);
    setRemaining(null);
    setPausedMs(null);
    cancelBeeps();
    void wakeRef.current?.release().catch(() => undefined);
    wakeRef.current = null;
  }, [cancelBeeps]);

  const start = useCallback((seconds: number) => {
    if (seconds <= 0) return;
    warnedRef.current = seconds <= 5;
    setPausedMs(null);
    setEndsAt(Date.now() + seconds * 1000);
    setRemaining(Math.ceil(seconds));
    scheduleBeeps(seconds);
    acquireWakeLock();
  }, [scheduleBeeps, acquireWakeLock]);

  // Pausar cancela os apitos agendados e solta a tela; retomar
  // reagenda os apitos (5s e zero) a partir do tempo que restava.
  const pause = useCallback(() => {
    if (endsAt === null) return;
    const leftMs = Math.max(0, endsAt - Date.now());
    setPausedMs(leftMs);
    setRemaining(Math.ceil(leftMs / 1000));
    setEndsAt(null);
    cancelBeeps();
    void wakeRef.current?.release().catch(() => undefined);
    wakeRef.current = null;
  }, [endsAt, cancelBeeps]);

  const resume = useCallback(() => {
    if (pausedMs === null) return;
    start(pausedMs / 1000);
  }, [pausedMs, start]);

  const adjust = useCallback((delta: number) => {
    if (endsAt !== null) {
      const left = Math.max(1, Math.ceil((endsAt - Date.now()) / 1000) + delta);
      start(left);
      return;
    }
    if (pausedMs !== null) {
      const left = Math.max(1000, pausedMs + delta * 1000);
      setPausedMs(left);
      setRemaining(Math.ceil(left / 1000));
    }
  }, [endsAt, pausedMs, start]);

  // Se a tela apagar e voltar durante o descanso, retoma o Wake Lock.
  useEffect(() => {
    if (endsAt === null) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") acquireWakeLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [endsAt, acquireWakeLock]);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      if (left <= 5 && left > 0 && !warnedRef.current) {
        warnedRef.current = true;
        navigator.vibrate?.(200);
      }
      if (left <= 0) {
        setRemaining(0);
        setEndsAt(null);
        setPausedMs(null);
        navigator.vibrate?.([300, 100, 300, 100, 600]);
        // Só libera a tela depois da sequência final (2 curtos + 1
        // longo ≈ 1,2s): liberar no zero deixava o sistema apagar/
        // suspender o áudio antes dos apitos do fim.
        const lock = wakeRef.current;
        wakeRef.current = null;
        window.setTimeout(() => void lock?.release().catch(() => undefined), 2000);
      } else {
        setRemaining(left);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [endsAt]);

  const resting = endsAt !== null || pausedMs !== null;
  const timerRef = useRef<HTMLElement | null>(null);
  // A lista e a folha terminam acima do cronômetro, inclusive quando ele muda de altura.
  useEffect(() => {
    const el = timerRef.current;
    if (!el) return;
    let frame = 0;
    const publish = () => {
      const top = el.getBoundingClientRect().top;
      const clearance = Math.max(0, Math.ceil(window.innerHeight - top + 12));
      const next = `${clearance}px`;
      if (document.documentElement.style.getPropertyValue("--timer-clearance") !== next) {
        document.documentElement.style.setProperty("--timer-clearance", next);
      }
      if (!document.body.classList.contains("has-timer")) document.body.classList.add("has-timer");
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        publish();
      });
    };
    publish();
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    const reposition = new MutationObserver(schedule);
    reposition.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      reposition.disconnect();
      window.removeEventListener("resize", schedule);
      document.body.classList.remove("has-timer");
      document.documentElement.style.removeProperty("--timer-clearance");
    };
  }, [resting]);
  const idleSec = pauseSec && pauseSec > 0 ? pauseSec : prescribedSec;
  const shown = remaining ?? idleSec;
  const mmss = shown === null || shown === undefined ? "--:--"
    : `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, "0")}`;
  const primary = pauseSec && pauseSec > 0
    ? { sec: pauseSec, label: `${pauseSec}s pausa` }
    : prescribedSec && prescribedSec > 0
      ? { sec: prescribedSec, label: `${prescribedSec}s` }
      : null;
  return (
    <section ref={timerRef} className={resting ? "card timer timer-resting" : "card timer"} aria-label="Cronômetro de descanso">
      {resting ? (
        <>
          <div className="timer-head">
            <span className="timer-clock" role="timer">{mmss}</span>
            <div className="timer-adjust">
              <button type="button" className="chip" onClick={() => adjust(-15)} aria-label="Menos 15 segundos">−15s</button>
              <button type="button"
                className={pausedMs !== null ? "timer-pause active" : "timer-pause"}
                aria-label={pausedMs !== null ? "Retomar tempo" : "Pausar tempo"}
                aria-pressed={pausedMs !== null}
                title={pausedMs !== null ? "Retomar" : "Pausar"}
                onClick={() => (pausedMs !== null ? resume() : pause())}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="4.5" width="4" height="15" rx="1" />
                  <rect x="14" y="4.5" width="4" height="15" rx="1" />
                </svg>
              </button>
              <button type="button" className="chip" onClick={() => adjust(15)} aria-label="Mais 15 segundos">+15s</button>
              <button type="button" className="timer-stop"
                aria-label="Parar" title="Parar"
                onClick={stop}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="5.5" y="5.5" width="13" height="13" rx="2" />
                </svg>
              </button>
            </div>
            {prescribedSec ? (
              <p className="hint timer-caption">Descanso da planilha · {prescribedSec}s</p>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div className="timer-idle">
            <span className="timer-clock" role="timer">{mmss}</span>
            {primary && (
              <button type="button" className="chip active" onClick={() => start(primary.sec)}>{primary.label}</button>
            )}
            <button type="button" className="timer-play"
              aria-label="Iniciar tempo"
              title="Iniciar"
              onClick={() => start(numOrNull(custom) ?? primary?.sec ?? 0)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4.5v15l13-7.5-13-7.5Z" />
              </svg>
            </button>
          </div>
          <div className="timer-shortcuts">
            {betweenSec !== null && betweenSec !== undefined && betweenSec !== primary?.sec && (
              betweenSec > 0
                ? <button type="button" className="chip" onClick={() => start(betweenSec)}>{betweenSec}s entre</button>
                : <span className="hint timer-between">0s entre</span>
            )}
            {[30, 60, 90].filter((s) => s !== primary?.sec).map((s) => (
              <button key={s} type="button" className="chip" onClick={() => start(s)}>{s}s</button>
            ))}
            <input type="number" min={1} placeholder="segundos" aria-label="Tempo ajustável em segundos"
              value={custom} onChange={(e) => setCustom(e.target.value)} />
          </div>
        </>
      )}
    </section>
  );
}

// ---------------- Tela de treino ----------------

// Seleção inicial (dia de hoje) só na abertura do app: trocar de área e
// voltar não arranca o usuário do dia que ele estava vendo.
let initialDayChosen = false;

export default function Training() {
  const [data, setData] = useState<Snapshot>(() => loadCache<Snapshot>() ?? EMPTY);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [execId, setExecId] = useState<string | null>(null);
  const [weekNumber, setWeekNumber] = useState<number | null>(null);
  const [execDayId, setExecDayId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string[] | null>(null); // plan_item ids (grupo)
  const [startPlanId, setStartPlanId] = useState<string | null>(null);
  const [choosingPlan, setChoosingPlan] = useState(false);
  const [warnStartOther, setWarnStartOther] = useState(false);
  const [startDate, setStartDate] = useState(todayIso());
  const [swapWith, setSwapWith] = useState<string | null>(null);
  const [closeMode, setCloseMode] = useState<DayStatus | null>(null);
  const [closeComment, setCloseComment] = useState("");
  const [weeksOpen, setWeeksOpen] = useState(false);
  const scrollBeforeModal = useRef<number | null>(null);
  const editorRequestClose = useRef<(() => void) | null>(null);

  useEffect(() => onQueueChange(setPending), []);

  const reload = useCallback(async () => {
    if (!supabase) return;
    try {
      await flushQueue();
      const { data: session } = await supabase.auth.getSession();
      const ownerId = session.session?.user.id ?? "";
      await Promise.race([
        supabase.rpc("import_seed_plans"),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      const [plans, weeks, planDays, items, itemTechs, planOwn, exercises,
        techniques, executions, execDays, records, execOwn] = await Promise.all([
        fetchAll<Plan>("plans"), fetchAll<Week>("plan_weeks"),
        fetchAll<PlanDay>("plan_days"), fetchAll<Item>("plan_items"),
        fetchAll<ItemTech>("plan_item_techniques"), fetchAll<PlanOwn>("plan_day_own_items"),
        fetchAll<Exercise>("exercises"), fetchAll<Technique>("techniques"),
        fetchAll<Execution>("executions"), fetchAll<ExecDay>("execution_days"),
        fetchAll<RecordRow>("execution_records"), fetchAll<ExecOwn>("execution_own_items"),
      ]);
      const snap: Snapshot = {
        ownerId, plans, weeks, planDays, items, itemTechs, planOwn, exercises,
        techniques, executions, execDays, records, execOwn,
      };
      setData(snap);
      saveCache(snap);
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  // Abrir o app cai direto no treino de hoje (ou próximo pendente).
  useEffect(() => {
    if (initialDayChosen || loading) return;
    const activeExec = data.executions.find((e) => e.status === "active");
    if (!activeExec) { initialDayChosen = true; return; }
    const days = data.execDays.filter((d) => d.execution_id === activeExec.id);
    if (days.length === 0) return; // ainda carregando do servidor
    initialDayChosen = true;
    const target = initialTrainingDay(days.map((d) => ({
      id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
      plannedDate: d.planned_date, status: d.status,
    })), todayIso());
    if (target) {
      setExecId(activeExec.id);
      setWeekNumber(target.weekNumber);
      setExecDayId(target.id);
    }
  }, [data, loading]);

  const mutate = useCallback((next: Snapshot, ops: [string, "upsert" | "delete", Record<string, unknown>][]) => {
    setData(next);
    saveCache(next);
    for (const [table, kind, row] of ops) queueMutation(table, kind, row);
  }, []);

  const openEditor = (groupItems: Item[]) => {
    scrollBeforeModal.current = document.querySelector("main.catalog")?.scrollTop ?? window.scrollY;
    setEditing(groupItems.map((i) => i.id));
  };
  const closeEditor = useCallback(() => {
    setEditing(null);
    const y = scrollBeforeModal.current;
    scrollBeforeModal.current = null;
    if (y !== null) requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const scroller = document.querySelector("main.catalog");
        if (scroller) scroller.scrollTop = y;
        else window.scrollTo(0, y);
      });
    });
  }, []);

  // Modal aberto: trava a rolagem da lista atrás; Esc fecha.
  useEffect(() => {
    if (!editing) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("sheet-open");
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (editorRequestClose.current) editorRequestClose.current();
        else closeEditor();
      }
    };
    document.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = previous;
      document.body.classList.remove("sheet-open");
      document.removeEventListener("keydown", esc);
    };
  }, [editing, closeEditor]);

  const exerciseById = useMemo(() => new Map(data.exercises.map((e) => [e.id, e])), [data.exercises]);
  const techniqueById = useMemo(() => new Map(data.techniques.map((t) => [t.id, t])), [data.techniques]);
  const planById = useMemo(() => new Map(data.plans.map((p) => [p.id, p])), [data.plans]);

  const active = data.executions.find((e) => e.status === "active") ?? null;
  const execution = data.executions.find((e) => e.id === execId) ?? active;
  const execDays = useMemo(
    () => data.execDays.filter((d) => d.execution_id === execution?.id)
      .sort((a, b) => a.week_number - b.week_number || a.planned_date.localeCompare(b.planned_date)),
    [data.execDays, execution],
  );
  const coreDays = execDays.map((d) => ({
    id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
    plannedDate: d.planned_date, status: d.status,
  }));
  const currentOpenWeek = openWeek(coreDays);
  const shownWeek = weekNumber ?? currentOpenWeek
    ?? Math.max(1, ...execDays.map((d) => d.week_number), 1);
  const weekDays = execDays.filter((d) => d.week_number === shownWeek);
  const execDay = weekDays.find((d) => d.id === execDayId)
    ?? weekDays.find((d) => d.status === "pending") ?? weekDays[0] ?? null;
  const weekUnlocked = isWeekUnlocked(coreDays, shownWeek);
  const planDay = data.planDays.find((d) => d.id === execDay?.plan_day_id) ?? null;
  const dayItems = useMemo(
    () => data.items.filter((i) => i.day_id === planDay?.id).sort((a, b) => a.position - b.position),
    [data.items, planDay],
  );
  const dayRecords = data.records.filter((r) => r.execution_day_id === execDay?.id);
  const recordOf = (itemId: string) => dayRecords.find((r) => r.plan_item_id === itemId) ?? null;
  const dayOwn = data.execOwn.filter((o) => o.execution_day_id === execDay?.id)
    .sort((a, b) => a.position - b.position);

  const techsOf = useCallback((itemId: string): PrescribedTechnique[] =>
    data.itemTechs.filter((t) => t.item_id === itemId).sort((a, b) => a.position - b.position)
      .map((t) => withTechniqueParamDefaults({
        techniqueId: t.technique_id,
        name: techniqueById.get(t.technique_id)?.name ?? "Técnica",
        kind: techniqueById.get(t.technique_id)?.kind ?? "",
        scope: t.scope, setIndex: t.set_index, params: t.params ?? {},
      })), [data.itemTechs, techniqueById]);

  // ---- ações de execução ----

  const startExecution = (plan: Plan) => {
    const now = new Date().toISOString();
    const executionRow: Execution = {
      id: crypto.randomUUID(), owner_id: data.ownerId, plan_id: plan.id,
      status: "active", started_on: startDate, updated_at: now,
    };
    const planWeeks = data.weeks.filter((w) => w.plan_id === plan.id);
    const newDays: ExecDay[] = [];
    const newOwn: ExecOwn[] = [];
    for (const week of planWeeks) {
      for (const pd of data.planDays.filter((d) => d.week_id === week.id)) {
        const dayRow: ExecDay = {
          id: crypto.randomUUID(), owner_id: data.ownerId,
          execution_id: executionRow.id, plan_day_id: pd.id,
          week_number: week.week_number, day_key: pd.day_key,
          planned_date: plannedDate(startDate, week.week_number, pd.day_key),
          status: "pending", comment: "", closed_at: null,
        };
        newDays.push(dayRow);
        for (const own of data.planOwn.filter((o) => o.day_id === pd.id)) {
          newOwn.push({
            id: crypto.randomUUID(), owner_id: data.ownerId,
            execution_day_id: dayRow.id, plan_own_item_id: own.id,
            kind: own.kind, name: own.name, minutes: own.minutes,
            done: false, position: own.position,
          });
        }
      }
    }
    const paused = data.executions.map((e) =>
      e.status === "active" ? { ...e, status: "paused" as ExecutionStatus, updated_at: now } : e);
    const ops: [string, "upsert" | "delete", Record<string, unknown>][] = [
      ...paused.filter((e) => e.status === "paused" && data.executions.find((x) => x.id === e.id)?.status === "active")
        .map((e) => ["executions", "upsert", { ...e }] as [string, "upsert", Record<string, unknown>]),
      ["executions", "upsert", { ...executionRow }],
      ...newDays.map((d) => ["execution_days", "upsert", { ...d }] as [string, "upsert", Record<string, unknown>]),
      ...newOwn.map((o) => ["execution_own_items", "upsert", { ...o }] as [string, "upsert", Record<string, unknown>]),
    ];
    mutate({
      ...data, executions: [...paused, executionRow],
      execDays: [...data.execDays, ...newDays], execOwn: [...data.execOwn, ...newOwn],
    }, ops);
    setExecId(executionRow.id); setWeekNumber(1); setExecDayId(null);
    setStartPlanId(null); setChoosingPlan(false);
    setMessage(`Execução de ${plan.name} iniciada. Bom treino!`);
  };

  const setExecutionStatus = (exec: Execution, status: ExecutionStatus) => {
    const now = new Date().toISOString();
    const executions = data.executions.map((e) => {
      if (e.id === exec.id) return { ...e, status, updated_at: now };
      if (status === "active" && e.status === "active") {
        return { ...e, status: "paused" as ExecutionStatus, updated_at: now };
      }
      return e;
    });
    const changed = executions.filter((e) =>
      data.executions.find((x) => x.id === e.id)?.status !== e.status);
    mutate({ ...data, executions },
      changed.map((e) => ["executions", "upsert", { ...e }]));
    setExecId(exec.id);
  };

  const updateDays = (nextDays: ExecDay[], note: string) => {
    const changed = nextDays.filter((d) => {
      const before = data.execDays.find((x) => x.id === d.id);
      return before && JSON.stringify(before) !== JSON.stringify(d);
    });
    const byId = new Map(nextDays.map((d) => [d.id, d]));
    mutate(
      { ...data, execDays: data.execDays.map((d) => byId.get(d.id) ?? d) },
      changed.map((d) => ["execution_days", "upsert", { ...d }]),
    );
    setMessage(note);
  };

  const afterDayChange = (nextDays: ExecDay[]) => {
    // Último dia encerrado conclui; reabrir reativa.
    if (!execution) return;
    const finished = isExecutionFinished(nextDays.map((d) => ({
      id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
      plannedDate: d.planned_date, status: d.status,
    })));
    if (finished && execution.status !== "completed") {
      setExecutionStatus(execution, "completed");
      setMessage("Planilha concluída. Parabéns! 🎉");
    } else if (!finished && execution.status === "completed") {
      if (active && active.id !== execution.id) {
        setMessage("Dia reaberto. Para reativar esta planilha, pause a ativa antes.");
      } else {
        setExecutionStatus(execution, "active");
      }
    }
  };

  const closeDay = (status: DayStatus) => {
    if (!execDay) return;
    const next = execDays.map((d) => d.id === execDay.id
      ? { ...d, status, comment: closeComment, closed_at: new Date().toISOString() } : d);
    updateDays(next, `Dia ${STATUS_LABEL[status]}.`);
    setCloseMode(null); setCloseComment("");
    afterDayChange(next);
  };

  const reopenDay = (day: ExecDay) => {
    const next = execDays.map((d) => d.id === day.id
      ? { ...d, status: "pending" as DayStatus, closed_at: null } : d);
    updateDays(next, "Dia reaberto para edição.");
    afterDayChange(next);
  };

  // ---- progresso do dia ----
  // Concluído é done/skipped; registro em andamento (salvo sem
  // concluir) não conta no progresso nem avança o exercício atual.
  const doneCount = dayItems.filter((i) => {
    const r = recordOf(i.id);
    return r !== null && isRecordConcluded(r.status);
  }).length;
  const daySets = dayRecords.reduce((acc, r) => acc + countedSets(r.sets), 0);
  const dayVolume = dayRecords.reduce((acc, r) => acc + setsVolume(r.sets), 0);
  const currentItemId = dayItems.find((i) => {
    const r = recordOf(i.id);
    return r === null || !isRecordConcluded(r.status);
  })?.id ?? null;


  // No topo da lista, um cartão cortado pela borda do cronômetro some
  // até caber inteiro. Rolando, a lista volta a usar a altura toda acima dele.
  useEffect(() => {
    let frame = 0;
    const clearFit = (main: HTMLElement) => {
      if (main.classList.contains("list-fit")) main.classList.remove("list-fit");
      if (main.style.getPropertyValue("--list-fit")) main.style.removeProperty("--list-fit");
    };
    const fit = () => {
      const main = document.querySelector<HTMLElement>("main.catalog");
      const timer = document.querySelector<HTMLElement>(".timer");
      if (!main) return;
      if (!timer || !document.body.classList.contains("has-timer") || main.scrollTop > 2) {
        clearFit(main);
        return;
      }
      const mainTop = main.getBoundingClientRect().top;
      const limit = timer.getBoundingClientRect().top - 12;
      let fitBottom: number | null = null;
      for (const card of main.querySelectorAll<HTMLElement>(".exercise-card")) {
        const rect = card.getBoundingClientRect();
        if (rect.top < limit - 1 && rect.bottom > limit + 1) {
          fitBottom = rect.top - 8;
          break;
        }
      }
      if (fitBottom === null || fitBottom < mainTop + 180) {
        clearFit(main);
        return;
      }
      const height = `${Math.round(fitBottom - mainTop)}px`;
      if (main.style.getPropertyValue("--list-fit") !== height) main.style.setProperty("--list-fit", height);
      if (!main.classList.contains("list-fit")) main.classList.add("list-fit");
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        fit();
      });
    };
    schedule();
    const main = document.querySelector("main.catalog");
    main?.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const resize = new ResizeObserver(schedule);
    if (main) resize.observe(main);
    const timer = document.querySelector(".timer");
    if (timer) resize.observe(timer);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: false });
    if (main) mutations.observe(main, { childList: true, subtree: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      main?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resize.disconnect();
      mutations.disconnect();
      const current = document.querySelector<HTMLElement>("main.catalog");
      if (current) clearFit(current);
    };
  }, [loading, execDayId, weeksOpen, message, editing, choosingPlan]);

  if (loading && data.plans.length === 0) return <p>Carregando treino…</p>;

  const availablePlans = data.plans.filter((p) => p.availability === "available");
  const otherExecutions = data.executions.filter((e) => e.id !== execution?.id);

  return (
    <div className={editing ? "plans training sheet-open" : "plans training"}>
      {(offline || pending > 0) && (
        <p className="hint" role="status">
          {offline ? "Sem rede: mostrando o cache do aparelho. " : ""}
          {pending > 0 ? `${pending} alteração(ões) aguardando sincronização.` : ""}
        </p>
      )}
      {message && <p className="hint" role="status">{message}</p>}

      {(!execution || choosingPlan) && (
        <>
          <h2>Começar um treino</h2>
          <p className="hint">Escolha uma planilha para iniciar a execução. Só uma fica ativa por vez.</p>
          {execution && (
            <button type="button" className="ghost" onClick={() => setChoosingPlan(false)}>
              ← Voltar ao treino atual
            </button>
          )}
          <ul className="items">
            {availablePlans.map((plan) => (
              <li key={plan.id} className="card">
                <span className="item-name">{plan.name}</span>
                <button type="button" className="ghost" onClick={() => setStartPlanId(plan.id)}>
                  Iniciar
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {execution && !choosingPlan && (
        <>
          <div className="row-between workout-top">
            <p className="hint workout-kicker">
              {planById.get(execution.plan_id)?.name ?? "Treino"}
              {" · Semana "}{shownWeek} de {data.weeks.filter((w) => w.plan_id === execution.plan_id).length}
              {execution.status === "paused" ? " · pausada" : execution.status === "completed" ? " · concluída" : ""}
            </p>
            <ContextMenu label="Ações da execução" actions={[
              ...(execution.status === "active"
                ? [{ label: "Pausar execução", onClick: () => setExecutionStatus(execution, "paused") }]
                : execution.status === "paused"
                  ? [{ label: "Retomar execução", onClick: () => setExecutionStatus(execution, "active") }]
                  : []),
              { label: "Iniciar outra planilha", onClick: () => {
                if (execution.status === "active") setWarnStartOther(true);
                else setChoosingPlan(true);
              } },
              {
                label: "Pular semana (pendentes)",
                onClick: () => {
                  const next = skipWeek(coreDays, shownWeek).map((cd) => {
                    const orig = execDays.find((d) => d.id === cd.id)!;
                    return cd.status !== orig.status
                      ? { ...orig, status: cd.status, closed_at: new Date().toISOString() } : orig;
                  });
                  updateDays(next, `Semana ${shownWeek} pulada nos treinos pendentes.`);
                  afterDayChange(next);
                },
              },
              {
                label: "Empurrar semana (+7 dias)",
                onClick: () => {
                  const next = pushWeek(coreDays, shownWeek).map((cd) => {
                    const orig = execDays.find((d) => d.id === cd.id)!;
                    return { ...orig, planned_date: cd.plannedDate };
                  });
                  updateDays(next, `Semana ${shownWeek} empurrada em 7 dias.`);
                },
              },
              ...otherExecutions.map((e) => ({
                label: `Abrir: ${planById.get(e.plan_id)?.name ?? "planilha"} (${e.status === "active" ? "ativa" : e.status === "paused" ? "pausada" : "concluída"})`,
                onClick: () => { setExecId(e.id); setWeekNumber(null); setExecDayId(null); },
              })),
            ]} />
          </div>
          {execDay && (
            <div className="workout-heading row-between">
              <div>
                <h2>{shortDayLabel(execDay.day_key)}</h2>
                <p className="hint">
                  {(() => {
                    const focus = displayDayFocus(planDay?.focus ?? "", dayItems.map((item) =>
                      exerciseById.get(item.exercise_id)?.muscle_group ?? ""));
                    return [focus, fmtDayMonth(execDay.planned_date)].filter(Boolean).join(" · ");
                  })()}
                  {execDay.status !== "pending" ? ` · ${STATUS_LABEL[execDay.status]}` : ""}
                </p>
              </div>
              <ContextMenu label="Ações do dia" actions={[
                ...(execDay.status === "pending" && weekUnlocked ? [
                  { label: "Trocar com outro dia…", onClick: () => setSwapWith("") },
                  { label: "Encerrar concluído", onClick: () => { setCloseMode("completed"); setCloseComment(execDay.comment); } },
                  { label: "Encerrar incompleto", onClick: () => { setCloseMode("incomplete"); setCloseComment(execDay.comment); } },
                  { label: "Pular dia", onClick: () => { setCloseMode("skipped"); setCloseComment(execDay.comment); } },
                ] : []),
                ...(execDay.status !== "pending"
                  ? [{ label: "Reabrir dia", onClick: () => reopenDay(execDay) }] : []),
              ]} />
            </div>
          )}

          <div className="day-nav">
            <div className="day-tabs" role="tablist" aria-label="Dias da semana">
              {weekDays.map((d) => (
                <button key={d.id} type="button" role="tab"
                  aria-selected={execDay?.id === d.id}
                  className={execDay?.id === d.id ? "day-tab active" : "day-tab"}
                  onClick={() => { setExecDayId(d.id); setEditing(null); }}>
                  {DAY_SHORT[d.day_key]}{d.status === "completed" ? " ✓" : d.status === "skipped" ? " ⏭" : d.status === "incomplete" ? " ◐" : ""}
                </button>
              ))}
            </div>

            <button type="button" className="weeks-toggle" aria-expanded={weeksOpen}
              onClick={() => setWeeksOpen(!weeksOpen)}>
              {weeksOpen ? "Ocultar semanas" : "Semanas"}
            </button>
          </div>
          {weeksOpen && (() => {
            const summary = weekSummary(coreDays,
              data.weeks.filter((w) => w.plan_id === execution.plan_id).length);
            return (
              <>
                <p className="week-summary">
                  Você está na Semana {summary.current} de {summary.total}
                  {" · "}faltam {summary.remaining} semana{summary.remaining === 1 ? "" : "s"}
                  {summary.endsOn
                    ? ` · termina na semana de ${fmtDayMonth(summary.endsOn.start)} a ${fmtDayMonth(summary.endsOn.end)}`
                    : ""}.
                </p>
                <WeekGrid cells={summary.cells} selected={shownWeek}
                  onSelect={(n) => { setWeekNumber(n); setExecDayId(null); }} />
              </>
            );
          })()}

          {execDay && (
            <section className="day-board">
              <div className="progress progress-line" aria-label="Progresso do dia">
                <div className="progress-bar"
                  style={{ width: `${dayItems.length ? (doneCount / dayItems.length) * 100 : 0}%` }} />
              </div>
              <p className="progress-copy">
                <span>{doneCount} de {dayItems.length} exercícios</span>
                <span>{daySets} séries · volume {dayVolume.toLocaleString("pt-BR")} kg</span>
              </p>
              {(!weekUnlocked && execDay.status === "pending") && (
                <p className="hint">Semana bloqueada: feche a atual para registrar.</p>
              )}

              {swapWith !== null && (
                <div className="form" role="dialog" aria-label="Trocar dias">
                  <p>Trocar <strong>{DAY_LABELS[execDay.day_key]} ({fmtDate(execDay.planned_date)})</strong> com:</p>
                  <select aria-label="Dia para trocar" value={swapWith}
                    onChange={(e) => setSwapWith(e.target.value)}>
                    <option value="">Escolha o outro dia…</option>
                    {weekDays.filter((d) => d.id !== execDay.id).map((d) => (
                      <option key={d.id} value={d.id}>
                        {DAY_LABELS[d.day_key]} ({fmtDate(d.planned_date)})
                      </option>
                    ))}
                  </select>
                  {swapWith && (() => {
                    const other = weekDays.find((d) => d.id === swapWith)!;
                    return (
                      <p className="hint">
                        Confirmar troca: {DAY_LABELS[execDay.day_key]} vai para {fmtDate(other.planned_date)} e{" "}
                        {DAY_LABELS[other.day_key]} vai para {fmtDate(execDay.planned_date)}.
                      </p>
                    );
                  })()}
                  <div className="row">
                    <button type="button" disabled={!swapWith} onClick={() => {
                      const next = swapDays(coreDays, execDay.id, swapWith).map((cd) => {
                        const orig = execDays.find((d) => d.id === cd.id)!;
                        return { ...orig, planned_date: cd.plannedDate };
                      });
                      updateDays(next, "Dias trocados.");
                      setSwapWith(null);
                    }}>Confirmar troca</button>
                    <button type="button" className="ghost" onClick={() => setSwapWith(null)}>Cancelar</button>
                  </div>
                </div>
              )}

              {closeMode && (
                <div className="form" role="dialog" aria-label="Encerrar dia">
                  <label>Comentário (opcional)
                    <input value={closeComment} onChange={(e) => setCloseComment(e.target.value)}
                      placeholder="Ex.: academia fechada" />
                  </label>
                  <div className="row">
                    <button type="button" onClick={() => closeDay(closeMode)}>
                      Encerrar {STATUS_LABEL[closeMode]}
                    </button>
                    <button type="button" className="ghost" onClick={() => setCloseMode(null)}>Cancelar</button>
                  </div>
                </div>
              )}

              {(() => {
                // Um card por exercício; bi/tri-set fica junto no mesmo card.
                const chunks: { key: string; entries: { item: Item; index: number }[] }[] = [];
                dayItems.forEach((item, index) => {
                  const prev = chunks[chunks.length - 1];
                  if (item.group_key && prev && prev.entries[0].item.group_key === item.group_key) {
                    prev.entries.push({ item, index });
                  } else {
                    chunks.push({ key: item.id, entries: [{ item, index }] });
                  }
                });
                return (
                  <ol className="plan-items exercise-cards">
                    {chunks.map((chunk) => {
                      const groupItems = chunk.entries.map((e) => e.item);
                      const first = groupItems[0];
                      const isCurrent = execDay.status === "pending"
                        && groupItems.some((i) => i.id === currentItemId);
                      return (
                        <li key={chunk.key}
                          className={[
                            "exercise-card",
                            first.group_key ? "grouped-card" : "",
                            isCurrent ? "current-card" : "",
                          ].filter(Boolean).join(" ")}
                          onClick={() => {
                            if (weekUnlocked && execDay.status === "pending") openEditor(groupItems);
                          }}>
                          {first.group_key && (
                            <p className="group-label">{groupCaption(groupItems)}</p>
                          )}
                          {chunk.entries.map(({ item, index }) => {
                            const exercise = exerciseById.get(item.exercise_id);
                            const name = item.display_name || exercise?.name || "exercício";
                            const record = recordOf(item.id);
                            const techs = techsOf(item.id);
                            const canRegister = weekUnlocked && execDay.status === "pending";
                            const display = resolveRecordDisplay(
                              techs, planById.get(item.plan_id)?.record_display,
                              item.record_display, name);
                            const pr = display.personalRecord ? personalRecord(
                              data.records.map((r) => ({
                                exerciseId: r.exercise_id,
                                techniqueIds: r.techniques.map((t) => t.id),
                                recordedOn: r.recorded_on, sets: r.sets,
                              })),
                              item.exercise_id, techs.map((t) => t.techniqueId),
                            ) : null;
                            return (
                              <div key={item.id} className="exercise-entry">
                                <div className="row-between item-head">
                                  <span className="item-name">
                                    {index + 1}. {name}
                                    {item.id === currentItemId && execDay.status === "pending" && (
                                      <span className="now-badge">Agora</span>
                                    )}
                                    {record?.status === "done" ? " ✓" : record?.status === "skipped" ? " ⏭ pulado" : record?.status === "in_progress" ? " · em andamento" : ""}
                                  </span>
                                  <span className="item-actions" onClick={(e) => e.stopPropagation()}>
                                    <ContextMenu label={`Ações de ${name}`} actions={[
                                      ...(canRegister && (!record || record.status === "in_progress") ? [{
                                        label: "Pular exercício",
                                        onClick: () => saveRecord(item, {
                                          status: "skipped", techniques: [], sets: [], comment: "",
                                        }),
                                      }] : []),
                                      ...(record ? [{
                                        label: "Apagar registro", danger: true,
                                        onClick: () => {
                                          if (window.confirm("Apagar o registro deste exercício?")) {
                                            const reopen = execDay.status === "completed"
                                              ? { ...execDay, status: "pending" as DayStatus, closed_at: null }
                                              : null;
                                            mutate(
                                              {
                                                ...data,
                                                records: data.records.filter((r) => r.id !== record.id),
                                                execDays: reopen
                                                  ? data.execDays.map((d) => d.id === reopen.id ? reopen : d)
                                                  : data.execDays,
                                              },
                                              [
                                                ["execution_records", "delete", { id: record.id }],
                                                ...(reopen
                                                  ? [["execution_days", "upsert", { ...reopen }] as [string, "upsert", Record<string, unknown>]]
                                                  : []),
                                              ],
                                            );
                                            setMessage(reopen
                                              ? "Registro apagado e dia reaberto."
                                              : "Registro apagado.");
                                          }
                                        },
                                      }] : []),
                                    ]} />
                                  </span>
                                </div>
                                <div className="exercise-meta">
                                  <span className="hint">
                                    {prescriptionLabel({
                                      sets: item.sets, repsLabel: item.reps_label,
                                      restMin: item.rest_min, restMax: item.rest_max,
                                    })}
                                    {item.variation ? ` · ${item.variation}` : ""}
                                    {pr !== null ? ` · máxima ${pr} kg` : ""}
                                  </span>
                                  {techs.length > 0 && (
                                    <span className="tech-chip">{techs.map((t) => t.name).join(" · ")}</span>
                                  )}
                                </div>
                                {(record?.status === "done" || record?.status === "in_progress") && (
                                  <span className="hint">
                                    {(() => {
                                      return record.sets.map((set) => {
                                        return `${set.kind === "warmup" ? "aq. " : set.kind === "other_side" ? "outro lado " : set.kind === "extra" ? "extra " : ""}${set.reps ?? "-"}${set.loadKg !== null ? `×${set.loadKg}kg` : ""}${set.drops.map((d) => ` → ${d.reps ?? "-"}×${d.loadKg ?? "-"}kg${d.pauseSec ? ` (pausa ${d.pauseSec}s)` : ""}`).join("")}`;
                                      }).join(" · ");
                                    })()}
                                    {record.comment ? ` · “${record.comment}”` : ""}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </li>
                      );
                    })}
                  </ol>
                );
              })()}

              {dayOwn.length > 0 && (
                <ul className="items">
                  {dayOwn.map((own) => (
                    <li key={own.id} className="own-item row-between">
                      <span>{own.kind === "aerobico" ? "🏃" : "🧘"} {own.name}
                        {own.minutes ? ` · ${own.minutes} min` : ""}{own.done ? " ✓ feito" : ""}</span>
                      <button type="button" className="ghost" disabled={!weekUnlocked}
                        onClick={() => {
                          const next = { ...own, done: !own.done };
                          mutate(
                            { ...data, execOwn: data.execOwn.map((o) => o.id === own.id ? next : o) },
                            [["execution_own_items", "upsert", { ...next }]],
                          );
                        }}>
                        {own.done ? "Desmarcar" : "Marcar feito"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <DayComment key={execDay.id} initial={execDay.comment}
                onSave={(comment) => {
                  const next = { ...execDay, comment };
                  mutate(
                    { ...data, execDays: data.execDays.map((d) => d.id === next.id ? next : d) },
                    [["execution_days", "upsert", { ...next }]],
                  );
                  setMessage("Comentário do dia salvo.");
                }} />
              <AddOwnItem disabled={!weekUnlocked || execDay.status !== "pending"}
                onAdd={(kind, name, minutes) => {
                  const row: ExecOwn = {
                    id: crypto.randomUUID(), owner_id: data.ownerId,
                    execution_day_id: execDay.id, plan_own_item_id: null,
                    kind, name, minutes, done: false, position: dayOwn.length,
                  };
                  mutate({ ...data, execOwn: [...data.execOwn, row] },
                    [["execution_own_items", "upsert", { ...row }]]);
                }} />
            </section>
          )}
          {(() => {
            const openItems = editing ? dayItems.filter((item) => editing.includes(item.id)) : [];
            const focusItem = openItems[openItems.length - 1]
              ?? dayItems.find((item) => item.id === currentItemId);
            const pause = openItems.map((item) => techniqueRecordFields(techsOf(item.id)).drops)
              .find((drops) => drops && drops.pauseSec > 0)?.pauseSec ?? null;
            const between = openItems.length > 1 ? (openItems[0].rest_max ?? openItems[0].rest_min ?? 0) : null;
            return (
              <RestTimer
                prescribedSec={restSeconds(focusItem)}
                pauseSec={pause}
                betweenSec={between}
              />
            );
          })()}
        </>
      )}

      {editing && execDay && (() => {
        const groupItems = dayItems.filter((i) => editing.includes(i.id));
        if (groupItems.length === 0) return null;
        const names = groupItems
          .map((i) => i.display_name || exerciseById.get(i.exercise_id)?.name || "exercício");
        const title = names.join(" + ");
        const grouped = groupItems.length > 1;
        const firstExercise = exerciseById.get(groupItems[0].exercise_id);
        return (
          <div className="modal-overlay" onClick={() => editorRequestClose.current ? editorRequestClose.current() : closeEditor()}>
            <section className="modal-sheet" role="dialog" aria-modal="true"
              aria-label={`Registrar ${title}`}
              onClick={(e) => e.stopPropagation()}>
              <div className="row-between modal-head">
                <div>
                  <h3>{grouped ? (groupItems[0].group_kind === "tri-set" ? "Tri-set" : "Bi-set") : names[0]}</h3>
                  <p className="hint">
                    {grouped
                      ? names.join(" + ")
                      : [firstExercise?.muscle_group, prescriptionLabel({
                        sets: groupItems[0].sets, repsLabel: groupItems[0].reps_label,
                        restMin: groupItems[0].rest_min, restMax: groupItems[0].rest_max,
                      })].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button type="button" className="icon-button" aria-label="Fechar registro"
                  onClick={() => editorRequestClose.current ? editorRequestClose.current() : closeEditor()}>✕</button>
              </div>
              <RecordEditor
                items={groupItems}
                exerciseById={exerciseById}
                techniqueById={techniqueById}
                allTechniques={data.techniques}
                techsOf={techsOf}
                recordOf={recordOf}
                allRecords={data.records}
                planDisplay={execution ? planById.get(execution.plan_id)?.record_display ?? null : null}
                onCancel={closeEditor}
                onRegisterClose={(fn) => { editorRequestClose.current = fn; }}
                onSave={(itemId, payload) => {
                  const target = dayItems.find((i) => i.id === itemId)!;
                  saveRecord(target, payload);
                }}
                onSaveAll={(entries) => saveRecords(entries.map(({ itemId, payload }) => ({
                  item: dayItems.find((i) => i.id === itemId)!, payload,
                })))}
                onDone={closeEditor}
              />
            </section>
          </div>
        );
      })()}

      {warnStartOther && execution && (
        <div className="modal-overlay" onClick={() => setWarnStartOther(false)}>
          <section className="modal-sheet" role="dialog" aria-modal="true"
            aria-label="Pausar a planilha atual primeiro"
            onClick={(e) => e.stopPropagation()}>
            <h3>Pausar a planilha atual primeiro</h3>
            <p>
              Só é possível iniciar outra planilha pausando a atual:{" "}
              <strong>{planById.get(execution.plan_id)?.name ?? "planilha atual"}</strong>{" "}
              está ativa. Pausar não apaga nada — dá para retomar depois de
              onde parou.
            </p>
            <div className="row">
              <button type="button" onClick={() => {
                setExecutionStatus(execution, "paused");
                setWarnStartOther(false);
                setChoosingPlan(true);
              }}>Pausar atual e escolher outra</button>
              <button type="button" className="ghost"
                onClick={() => setWarnStartOther(false)}>Cancelar</button>
            </div>
          </section>
        </div>
      )}

      {startPlanId && (
        <div className="card form" role="dialog" aria-label="Iniciar execução">
          <h3>Iniciar {planById.get(startPlanId)?.name}</h3>
          <label>Data de início
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <div className="row">
            <button type="button" onClick={() => startExecution(planById.get(startPlanId)!)}>
              Iniciar execução
            </button>
            <button type="button" className="ghost" onClick={() => setStartPlanId(null)}>Cancelar</button>
          </div>
        </div>
      )}
      {!execution && <RestTimer />}
    </div>
  );

  function saveRecord(item: Item, payload: EditorPayload) {
    saveRecords([{ item, payload }]);
  }

  function saveRecords(entries: { item: Item; payload: EditorPayload }[]) {
    if (!execDay || entries.length === 0) return;
    const rows: RecordRow[] = entries.map(({ item, payload }) => ({
      id: recordOf(item.id)?.id ?? crypto.randomUUID(),
      owner_id: data.ownerId, execution_day_id: execDay.id,
      plan_item_id: item.id, exercise_id: item.exercise_id,
      status: payload.status, techniques: payload.techniques,
      sets: payload.sets, comment: payload.comment,
      recorded_on: todayIso(), updated_at: new Date().toISOString(),
    }));
    const rowByItem = new Map(rows.map((r) => [r.plan_item_id, r]));
    const records = [
      ...data.records.map((r) => rowByItem.get(r.plan_item_id) ?? r),
      ...rows.filter((r) => !data.records.some((x) => x.plan_item_id === r.plan_item_id
        && x.execution_day_id === execDay.id)),
    ];
    // Dia conclui sozinho: todos os exercícios concluídos (done ou
    // pulado) encerram o dia como concluído, sem clicar em encerrar.
    // O dia continua na tela — exercício extra depois disso só entra
    // reabrindo o dia, nunca cai no dia seguinte sem perceber.
    const autoComplete = dayAutoCompletes(
      execDay.status, dayItems.map((i) => i.id),
      records.filter((r) => r.execution_day_id === execDay.id)
        .map((r) => ({ planItemId: r.plan_item_id, status: r.status })));
    if (!autoComplete) {
      mutate({ ...data, records }, rows.map((row) =>
        ["execution_records", "upsert", { ...row }] as [string, "upsert", Record<string, unknown>]));
      return;
    }
    const closedDay: ExecDay = {
      ...execDay, status: "completed", closed_at: new Date().toISOString(),
    };
    const nextDays = data.execDays.map((d) => d.id === closedDay.id ? closedDay : d);
    const finished = isExecutionFinished(
      nextDays.filter((d) => d.execution_id === execution?.id).map((d) => ({
        id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
        plannedDate: d.planned_date, status: d.status,
      })));
    const executions = finished && execution && execution.status !== "completed"
      ? data.executions.map((e) => e.id === execution.id
        ? { ...e, status: "completed" as ExecutionStatus, updated_at: new Date().toISOString() } : e)
      : data.executions;
    mutate(
      { ...data, records, execDays: nextDays, executions },
      [
        ...rows.map((row) =>
          ["execution_records", "upsert", { ...row }] as [string, "upsert", Record<string, unknown>]),
        ["execution_days", "upsert", { ...closedDay }],
        ...executions.filter((e) => data.executions.find((x) => x.id === e.id)?.status !== e.status)
          .map((e) => ["executions", "upsert", { ...e }] as [string, "upsert", Record<string, unknown>]),
      ],
    );
    setMessage(finished
      ? "Dia e planilha concluídos. Parabéns! 🎉"
      : "Todos os exercícios feitos: dia concluído automaticamente. Para adicionar algo, reabra o dia.");
  }
}

/**
 * Comentário do dia: campo sempre visível no fim da tela do treino,
 * além do comentário por exercício. Salva ao sair do campo ou no botão.
 */
function DayComment({ initial, onSave }: {
  initial: string;
  onSave: (comment: string) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const dirty = draft !== initial;
  return (
    <div className="form day-comment">
      <label>Comentário do dia
        <textarea value={draft} rows={2}
          placeholder="Como foi o treino de hoje?"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => { if (dirty) onSave(draft); }} />
      </label>
      {dirty && (
        <button type="button" className="ghost" onClick={() => onSave(draft)}>
          Salvar comentário do dia
        </button>
      )}
    </div>
  );
}

/**
 * ⚠️ da técnica com a descrição recolhida: fechada por padrão, setinha
 * para baixo abre o texto ao clicar (e fecha de novo), sem poluir a
 * tela. Sem descrição cadastrada, mostra só o aviso.
 */
function TechniqueInfo({ name, scopeLabel, description, detail }: {
  name: string; scopeLabel: string; description: string | null;
  detail?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const head = `${name}${scopeLabel ? ` · ${scopeLabel}` : ""}${detail ? ` · ${detail}` : ""}`;
  if (!description) {
    return <span className="tech-chip">{head}</span>;
  }
  return (
    <span className="technique-info">
      <button type="button" className="technique-info-head tech-chip"
        aria-expanded={open}
        aria-label={`Descrição da técnica ${name}`}
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
        <span>{head}</span>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {open && <span className="hint technique-info-body">{description}</span>}
    </span>
  );
}

function AddOwnItem({ disabled, onAdd }: {
  disabled: boolean;
  onAdd: (kind: string, name: string, minutes: number | null) => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("aerobico");
  const [minutes, setMinutes] = useState("");
  if (disabled) return null;
  return (
    <Collapsible title="Adicionar aeróbico/alongamento">
      <div className="form">
        <label>Tipo
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="aerobico">Aeróbico</option>
            <option value="alongamento">Alongamento</option>
          </select>
        </label>
        <label>Nome<input value={name} onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Bike" /></label>
        <label>Minutos<input type="number" min={0} value={minutes}
          onChange={(e) => setMinutes(e.target.value)} /></label>
        <button type="button" disabled={!name.trim()} onClick={() => {
          onAdd(kind, name.trim(), numOrNull(minutes)); setName(""); setMinutes("");
        }}>Adicionar</button>
      </div>
    </Collapsible>
  );
}

// ---------------- Editor de registro (exercício ou grupo) ----------------

interface EditorPayload {
  status: RecordStatus; techniques: DoneTechnique[];
  sets: RecordedSet[]; comment: string;
}

interface ItemEditorApi {
  payload: (conclude: boolean) => EditorPayload;
  dirty: () => boolean;
}

function RecordEditor({ items, exerciseById, techniqueById, allTechniques, techsOf,
  recordOf, allRecords, planDisplay, onCancel, onRegisterClose, onSave, onSaveAll, onDone }: {
  items: Item[];
  exerciseById: Map<number, Exercise>;
  techniqueById: Map<number, Technique>;
  allTechniques: Technique[];
  techsOf: (itemId: string) => PrescribedTechnique[];
  recordOf: (itemId: string) => RecordRow | null;
  allRecords: RecordRow[];
  planDisplay: RecordDisplayOverrides | null;
  onCancel: () => void;
  onRegisterClose: (fn: () => void) => void;
  onSave: (itemId: string, payload: EditorPayload) => void;
  onSaveAll: (entries: { itemId: string; payload: EditorPayload }[]) => void;
  onDone: () => void;
}) {
  const apis = useRef(new Map<string, ItemEditorApi>());
  const [confirmClose, setConfirmClose] = useState(false);

  // Fechar com registro nos campos sem salvar pergunta se quer salvar,
  // num modal sobre a tela (botão Fechar, ✕, Esc ou tocar fora chegam
  // todos aqui). Com a pergunta aberta, Esc/tocar fora cancela a
  // pergunta e volta ao registro, sem fechar nada.
  const requestClose = useCallback(() => {
    if (confirmClose) { setConfirmClose(false); return; }
    const anyDirty = items.some((item) => apis.current.get(item.id)?.dirty());
    if (anyDirty) setConfirmClose(true);
    else onCancel();
  }, [items, onCancel, confirmClose]);
  useEffect(() => { onRegisterClose(requestClose); }, [onRegisterClose, requestClose]);

  const saveAll = (conclude: boolean) => {
    onSaveAll(items.map((item) => ({
      itemId: item.id,
      payload: apis.current.get(item.id)!.payload(conclude),
    })));
    onDone();
  };

  const groupKind = items[0]?.group_kind;
  const finishLabel = items.length > 2 || groupKind === "tri-set"
    ? "Concluir tri-set"
    : items.length > 1 || groupKind === "bi-set"
      ? "Concluir bi-set"
      : `Concluir ${items[0]?.display_name || exerciseById.get(items[0]?.exercise_id ?? -1)?.name || "exercício"}`;

  return (
    <div className="editor form">
      {items.length > 1 && (
        <p className="hint group-rule">{groupCaption(items)}. Um salvamento registra o grupo inteiro.</p>
      )}
      {items.map((item, index) => (
        <div key={item.id} className="group-editor-block">
          {index > 0 && (
            <p className="pass-next">
              passar direto para {(item.display_name || exerciseById.get(item.exercise_id)?.name || "o próximo").toLowerCase()}
            </p>
          )}
          <ItemEditor item={item}
            exercise={exerciseById.get(item.exercise_id)}
            prescribed={techsOf(item.id)}
            existing={recordOf(item.id)}
            allTechniques={allTechniques}
            techniqueById={techniqueById}
            allRecords={allRecords}
            planDisplay={planDisplay}
            grouped={items.length > 1}
            registerApi={(api) => { apis.current.set(item.id, api); }}
            onSave={(payload) => onSave(item.id, payload)} />
        </div>
      ))}
      <div className="finish-bar">
        <button type="button" onClick={() => saveAll(true)}>{finishLabel}</button>
        <button type="button" className="ghost" onClick={requestClose}>Fechar</button>
      </div>
      {confirmClose && createPortal(
        <div className="confirm-overlay" onClick={() => setConfirmClose(false)}>
          <section className="confirm-sheet" role="alertdialog" aria-modal="true"
            aria-label="Salvar alterações?"
            aria-describedby="confirm-close-text"
            onClick={(e) => e.stopPropagation()}>
            <h3>Quer salvar antes de fechar?</h3>
            <p id="confirm-close-text">
              Você tem registro nos campos sem salvar.
            </p>
            <div className="confirm-actions">
              <button type="button" autoFocus onClick={() => saveAll(false)}>
                Salvar e fechar
              </button>
              <button type="button" className="ghost" onClick={onCancel}>
                Fechar sem salvar
              </button>
              <button type="button" className="ghost"
                onClick={() => setConfirmClose(false)}>
                Cancelar
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      <p className="hint">
        Os números em cinza são a prescrição ou a última carga, ainda não confirmados.
        Toque ou edite para confirmar. Concluir salva o que está na folha.
      </p>
    </div>
  );
}

/** Preenche reps pela prescrição e carga pela última vez, sem gravar ainda. */
function suggestSets(
  rows: RecordedSet[],
  repsLabel: string,
  prescribedSets: number | null,
  lastSets: RecordedSet[] | null,
): RecordedSet[] {
  const parsed = parsePrescribedReps(repsLabel, prescribedSets);
  let normalIndex = -1;
  return rows.map((row) => {
    if (row.kind === "normal" || row.kind === "extra") normalIndex += 1;
    const slot = Math.max(0, normalIndex);
    const last = lastSets?.filter((set) => set.kind === row.kind)[slot];
    const suggestedReps = row.kind === "warmup" ? null : parsed.sets[Math.min(slot, parsed.sets.length - 1)] ?? null;
    return {
      ...row,
      reps: row.reps ?? suggestedReps,
      loadKg: row.loadKg ?? last?.loadKg ?? null,
      drops: row.drops.map((drop, dropIndex) => ({
        ...drop,
        reps: drop.reps ?? parsed.drops[dropIndex] ?? null,
        loadKg: drop.loadKg ?? last?.drops[dropIndex]?.loadKg ?? last?.loadKg ?? null,
      })),
    };
  });
}

function ItemEditor({ item, exercise, prescribed, existing, allTechniques,
  techniqueById, allRecords, planDisplay, grouped, registerApi, onSave }: {
  item: Item;
  exercise: Exercise | undefined;
  prescribed: PrescribedTechnique[];
  existing: RecordRow | null;
  allTechniques: Technique[];
  techniqueById: Map<number, Technique>;
  allRecords: RecordRow[];
  planDisplay: RecordDisplayOverrides | null;
  grouped: boolean;
  registerApi: (api: ItemEditorApi) => void;
  onSave: (payload: EditorPayload) => void;
}) {
  const [techniqueIds, setTechniqueIds] = useState<number[]>(
    existing ? existing.techniques.map((t) => t.id) : prescribed.map((t) => t.techniqueId),
  );
  // Tela clean: só o configurado na planilha aparece. Sem "mostrar
  // tudo" — para mudar, edita o exercício na planilha. Dado já gravado
  // em campo escondido continua no estado e é preservado ao salvar.
  // Exceção combinada: técnica que pede campo próprio mostra esse
  // campo mesmo combinada com outras (No-Stop => outro lado,
  // drop-set/rest => quedas, escada, cluster).
  const fields = techniqueRecordFields(prescribed);
  const baseDisplay = resolveRecordDisplay(
    prescribed, planDisplay, item.record_display,
    item.display_name || exercise?.name || "");
  const display = { ...baseDisplay, otherSide: baseDisplay.otherSide || fields.otherSide };
  const [sets, setSets] = useState<RecordedSet[]>(() => {
    const dropSpec = fields.drops;
    const withDrops = (rows: RecordedSet[]): RecordedSet[] => {
      if (!dropSpec || dropSpec.count <= 0) return rows;
      const totalNormal = rows.filter((x) => x.kind === "normal").length;
      const kinds = rows.map((x) => x.kind);
      return rows.map((row, rowIndex) => {
        const applies = techniqueAppliesToRow(
          dropSpec, row.kind, seriesNumberForRow(kinds, rowIndex), totalNormal);
        if (!applies || row.drops.length > 0) return row;
        return {
          ...row,
          drops: Array.from({ length: dropSpec.count }, () => ({
            reps: null, loadKg: null, pauseSec: dropSpec.pauseSec,
          })),
        };
      });
    };
    if (existing && existing.sets.length > 0) {
      // Registro antigo tinha um "outro lado" só embaixo de todas:
      // remapeia para a série correspondente e completa as demais.
      // Registro em andamento volta com as linhas em branco.
      const rows = display.otherSide ? ensureOtherSidePerSet(existing.sets) : existing.sets;
      return withDrops(rows);
    }
    const fresh = initialSets({
      prescribedSets: item.sets,
      drops: dropSpec?.count ?? 0, pauseSec: dropSpec?.pauseSec ?? 0,
      scope: dropSpec?.scope ?? null, setIndex: dropSpec?.setIndex ?? null,
      otherSide: display.otherSide,
    });
    const ids = prescribed.map((t) => t.techniqueId);
    const previous = lastRecordFor(
      allRecords.map((r) => ({
        exerciseId: r.exercise_id, techniqueIds: r.techniques.map((t) => t.id),
        recordedOn: r.recorded_on, sets: r.sets,
      })),
      item.exercise_id, ids,
    );
    return suggestSets(fresh, item.reps_label, item.sets, previous?.sets ?? null);
  });
  const [suggested] = useState(() => !(existing && existing.sets.length > 0));
  const [openedSets] = useState(sets);
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [video, setVideo] = useState<string | null>(null);
  const [techQuery, setTechQuery] = useState("");
  const [ladderShown, setLadderShown] = useState<Record<number, number>>({});
  const bodyweight = exercise?.modality === "peso corporal";

  const last = lastRecordFor(
    allRecords.filter((r) => r.id !== existing?.id).map((r) => ({
      exerciseId: r.exercise_id, techniqueIds: r.techniques.map((t) => t.id),
      recordedOn: r.recorded_on, sets: r.sets,
    })),
    item.exercise_id, techniqueIds,
  );
  const pr = personalRecord(
    allRecords.map((r) => ({
      exerciseId: r.exercise_id, techniqueIds: r.techniques.map((t) => t.id),
      recordedOn: r.recorded_on, sets: r.sets,
    })),
    item.exercise_id, techniqueIds,
  );

  const confirmField = (key: string) =>
    setConfirmed((current) => current[key] ? current : { ...current, [key]: true });
  const fieldClass = (key: string, value: number | null) =>
    suggested && value !== null && !confirmed[key] ? "set-input unconfirmed" : "set-input";
  const patchSet = (index: number, patch: Partial<RecordedSet>) => {
    if (patch.reps !== undefined) confirmField(`r-${index}`);
    if (patch.loadKg !== undefined) confirmField(`l-${index}`);
    setSets(sets.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };
  const patchDrop = (index: number, dropIndex: number, patch: Partial<RecordedSet["drops"][number]>) => {
    if (patch.reps !== undefined) confirmField(`dr-${index}-${dropIndex}`);
    if (patch.loadKg !== undefined) confirmField(`dl-${index}-${dropIndex}`);
    setSets(sets.map((s, i) => i === index
      ? { ...s, drops: s.drops.map((d, j) => (j === dropIndex ? { ...d, ...patch } : d)) } : s));
  };

  const toggleTechnique = (id: number) =>
    setTechniqueIds(techniqueIds.includes(id)
      ? techniqueIds.filter((x) => x !== id) : [...techniqueIds, id]);

  const errors = validateTechniques(techniqueIds.map((id) => ({
    techniqueId: id, name: techniqueById.get(id)?.name ?? "",
    kind: techniqueById.get(id)?.kind ?? "", scope: "exercise" as TechniqueScope,
    setIndex: null, params: {},
  })));

  // Escada: reps da série é o total calculado dos degraus + parcial.
  const setsWithLadder = sets.map((set) => set.ladder && set.ladder.step > 0
    ? { ...set, reps: ladderTotal(set.ladder.step, set.ladder.partial) }
    : set);

  const buildPayload = (conclude: boolean): EditorPayload => {
    // Sugestão ainda não confirmada só entra quando a pessoa conclui.
    // Salvar em andamento guarda apenas o que foi tocado ou editado.
    const kept = setsWithLadder.map((set, index) => {
      if (conclude || !suggested) return set;
      const opened = openedSets[index];
      const keep = (key: string, value: number | null, initial: number | null | undefined) =>
        confirmed[key] || value !== (initial ?? null) ? value : null;
      return {
        ...set,
        reps: keep(`r-${index}`, set.reps, opened?.reps),
        loadKg: keep(`l-${index}`, set.loadKg, opened?.loadKg),
        drops: set.drops.map((drop, dropIndex) => ({
          ...drop,
          reps: keep(`dr-${index}-${dropIndex}`, drop.reps, opened?.drops[dropIndex]?.reps),
          loadKg: keep(`dl-${index}-${dropIndex}`, drop.loadKg, opened?.drops[dropIndex]?.loadKg),
        })),
      };
    });
    const status = recordSaveStatus(kept, bodyweight, conclude);
    return {
      status,
      techniques: techniqueIds.map((id) => {
        const tech = techniqueById.get(id)!;
        const fromPrescription = prescribed.find((t) => t.techniqueId === id);
        return withTechniqueParamDefaults({ id, name: tech.name, kind: tech.kind, params: fromPrescription?.params ?? tech.params ?? {} });
      }),
      // Concluído limpa as linhas em branco; em andamento preserva
      // tudo, para reabrir do mesmo jeito.
      sets: status === "done" ? cleanSets(kept) : kept,
      comment,
    };
  };

  const snapshot = JSON.stringify({ sets, comment, techniqueIds });
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  useEffect(() => {
    registerApi({
      payload: buildPayload,
      dirty: () => snapshot !== savedSnapshot,
    });
  });

  const embed = youtubeEmbedUrl(video);
  return (
    <section className="card">
      {grouped && <h4>{item.display_name || exercise?.name}</h4>}
      {(bodyweight || (display.personalRecord && pr !== null) || item.note) && (
        <p className="hint">
          {bodyweight ? "peso corporal (métrica por repetições)" : ""}
          {display.personalRecord && pr !== null ? ` · máxima nesta combinação: ${pr} kg` : ""}
          {item.note ? ` · ${item.note}` : ""}
        </p>
      )}
      {prescribed.map((t) => {
        const ownDrops = techniqueRecordFields([t]).drops;
        const chip = ownDrops
          ? techniqueShortLabel(t.name, ownDrops.count, ownDrops.pauseSec, t.scope)
          : t.name;
        return (
          <TechniqueInfo key={t.techniqueId} name={chip}
            scopeLabel=""
            description={display.techniqueInfo ? techniqueById.get(t.techniqueId)?.description ?? null : null}
            detail={fields.cluster && t.name.toLowerCase() === "cluster"
              ? `blocos de ${fields.cluster.blockReps} reps · ${fields.cluster.blockRestSec}s entre blocos`
              : null} />
        );
      })}
      {prescribed.length === 0 && fields.cluster && (
        <p className="hint">
          Cluster · blocos de {fields.cluster.blockReps} reps · {fields.cluster.blockRestSec}s entre blocos
        </p>
      )}
      <div className="chips">
        {display.exerciseVideo && exercise?.video_url && (
          <button type="button" className="chip" onClick={() => setVideo(exercise.video_url)}>
            Vídeo do exercício
          </button>
        )}
        {display.techniqueVideo && prescribed.filter((t) => techniqueById.get(t.techniqueId)?.video_url).map((t) => (
          <button key={t.techniqueId} type="button" className="chip"
            onClick={() => setVideo(techniqueById.get(t.techniqueId)!.video_url)}>
            Vídeo: {t.name}
          </button>
        ))}
      </div>
      {embed && (
        <div className="video"><iframe src={embed} title="Vídeo" allowFullScreen /></div>
      )}
      {display.lastSuggestion && last && (
        <p className="hint">
          Última vez ({fmtDate(last.recordedOn)}):{" "}
          {last.sets.map((s) => `${s.reps ?? "-"}${s.loadKg !== null ? `×${s.loadKg}kg` : ""}`).join(" · ")}
          {" "}
          <button type="button" className="chip"
            onClick={() => {
              const suggested = last.sets.map((s) => ({ ...s, drops: s.drops.map((d) => ({ ...d })) }));
              setSets(display.otherSide ? ensureOtherSidePerSet(suggested) : suggested);
            }}>
            Usar como sugestão
          </button>
        </p>
      )}

      <div className={bodyweight ? "set-row set-head bodyweight" : "set-row set-head"} aria-hidden="true">
        <span />
        <span>reps</span>
        {!bodyweight && <span>carga (kg)</span>}
        <span />
      </div>
      {sets.map((set, index) => {
        const normalTotal = sets.filter((x) => x.kind === "normal").length;
        const normalNumber = sets.slice(0, index + 1).filter((x) => x.kind === "normal").length;
        const seriesNumber = seriesNumberForRow(sets.map((x) => x.kind), index)
          ?? normalNumber;
        const rowName = set.kind === "warmup" ? "aquecimento" : set.kind === "extra" ? "extra"
          : set.kind === "other_side" ? `outro lado da série ${seriesNumber}` : `série ${normalNumber}`;
        const rowVisible = set.kind === "normal"
          || (set.kind === "warmup" && display.warmup)
          || (set.kind === "other_side" && display.otherSide)
          || (set.kind === "extra" && display.extraSet);
        if (!rowVisible) return null;
        // Divisor embaixo do bloco: descanso só entre séries; entre
        // um lado e o outro, nem linha nem texto.
        const nextVisible = sets.slice(index + 1).find((x) => x.kind === "normal"
          || (x.kind === "warmup" && display.warmup)
          || (x.kind === "other_side" && display.otherSide)
          || (x.kind === "extra" && display.extraSet));
        const divider = setDividerAfter(set.kind, nextVisible?.kind ?? null);
        // Copiar série anterior: um botão só, embaixo da série
        // completa (depois do outro lado), copiando a série toda.
        const isSeriesEnd = (set.kind === "normal" || set.kind === "extra"
            || set.kind === "other_side")
          && nextVisible?.kind !== "other_side";
        const seriesStartsBefore = sets.slice(0, index)
          .filter((x) => x.kind === "normal" || x.kind === "extra").length;
        const hasPreviousSeries = set.kind === "other_side"
          ? seriesStartsBefore >= 2 : seriesStartsBefore >= 1;
        const ladderTech = fields.ladder
          && prescribed.some((t) => t.name.toLowerCase().includes("tensão progressiva")
            && techniqueAppliesToRow(t, set.kind, seriesNumber, normalTotal))
          ? fields.ladder : null;
        const ladder = set.ladder ?? { step: 0, partial: 0 };
        const shownSteps = ladderTech
          ? Math.max(ladderShownSteps(ladderTech.prescribedStep, ladder.step),
              ladderShown[index] ?? 0)
          : 0;
        const clusterTech = fields.cluster
          && prescribed.some((t) => t.name.toLowerCase() === "cluster"
            && techniqueAppliesToRow(t, set.kind, seriesNumber, normalTotal))
          ? fields.cluster : null;
        const reading = clusterTech ? clusterReading(set.reps, clusterTech.blockReps) : null;
        const restText = divider === "rest" && display.restHint && (item.rest_min || item.rest_max)
          ? `descanso ${item.rest_min ?? item.rest_max}${
            item.rest_max && item.rest_max !== item.rest_min ? `–${item.rest_max}` : ""}s`
          : null;
        return (
        <div key={index} className="set-block">
          <div className={bodyweight ? "set-row bodyweight" : "set-row"}>
            <strong className="set-label">
              {set.kind === "warmup" ? "Aquecimento" : set.kind === "extra" ? "Extra"
                : set.kind === "other_side" ? "Outro lado" : `Série ${normalNumber}`}
            </strong>
            <input type="number" min={0} inputMode="numeric" className={fieldClass(`r-${index}`, set.reps)}
              aria-label={`Repetições da ${rowName}`}
              readOnly={ladderTech !== null}
              value={ladderTech && ladder.step > 0
                ? ladderTotal(ladder.step, ladder.partial) : set.reps ?? ""}
              onFocus={() => confirmField(`r-${index}`)}
              onChange={(e) => patchSet(index, { reps: numOrNull(e.target.value) })} />
            {!bodyweight && (
              <input type="number" min={0} step="0.5" inputMode="decimal" className={fieldClass(`l-${index}`, set.loadKg)}
                aria-label={`Carga da ${rowName}`}
                value={set.loadKg ?? ""}
                onFocus={() => confirmField(`l-${index}`)}
                onChange={(e) => patchSet(index, { loadKg: numOrNull(e.target.value) })} />
            )}
            {set.kind === "other_side" ? <span /> : (
              <button type="button" className="set-remove" aria-label={`Remover ${rowName}`}
                onClick={() => setSets(sets.filter((_, i) => i !== index))}>✕</button>
            )}
          </div>
          {set.drops.map((drop, dropIndex) => (
            <div key={dropIndex} className={bodyweight ? "set-row drop-row bodyweight" : "set-row drop-row"}>
              <span className="set-label hint">
                Queda {dropIndex + 1}{drop.pauseSec > 0 ? ` · pausa ${drop.pauseSec}s` : ""}
              </span>
              <input type="number" min={0} inputMode="numeric" className={fieldClass(`dr-${index}-${dropIndex}`, drop.reps)}
                aria-label={`Repetições da queda ${dropIndex + 1} da ${rowName}`}
                value={drop.reps ?? ""}
                onFocus={() => confirmField(`dr-${index}-${dropIndex}`)}
                onChange={(e) => patchDrop(index, dropIndex, { reps: numOrNull(e.target.value) })} />
              {!bodyweight && (
                <input type="number" min={0} step="0.5" inputMode="decimal" className={fieldClass(`dl-${index}-${dropIndex}`, drop.loadKg)}
                  aria-label={`Carga da queda ${dropIndex + 1} da ${rowName}`}
                  value={drop.loadKg ?? ""}
                  onFocus={() => confirmField(`dl-${index}-${dropIndex}`)}
                  onChange={(e) => patchDrop(index, dropIndex, { loadKg: numOrNull(e.target.value) })} />
              )}
              {display.drops ? (
                <button type="button" className="set-remove"
                  aria-label={`Remover queda ${dropIndex + 1} da ${rowName}`}
                  onClick={() => patchSet(index, { drops: set.drops.filter((_, j) => j !== dropIndex) })}>✕</button>
              ) : <span />}
            </div>
          ))}
          {ladderTech && (
            <div className="ladder" aria-label={`Escada da ${rowName}`}>
              {Array.from({ length: shownSteps }, (_, i) => i + 1).map((step) => (
                <button key={step} type="button"
                  className={step <= ladder.step ? "ladder-step done" : "ladder-step"}
                  aria-pressed={step <= ladder.step}
                  aria-label={`Degrau ${step} da ${rowName}`}
                  onClick={() => patchSet(index, {
                    ladder: { step: ladder.step === step ? step - 1 : step, partial: ladder.partial },
                  })}>
                  {step} rep{step > 1 ? "s" : ""} + {step * ladderTech.stepSec}s de pico
                  {step <= ladder.step ? " ✓" : ""}
                  {ladderTech.prescribedStep > 0 && step > ladderTech.prescribedStep ? " · extra" : ""}
                </button>
              ))}
              <button type="button" className="ladder-add"
                aria-label={`Adicionar degrau na ${rowName}`}
                onClick={() => {
                  if (ladder.step < shownSteps) {
                    patchSet(index, { ladder: { step: ladder.step + 1, partial: ladder.partial } });
                  } else {
                    setLadderShown({ ...ladderShown, [index]: shownSteps + 1 });
                    patchSet(index, { ladder: { step: shownSteps + 1, partial: ladder.partial } });
                  }
                }}>
                + Degrau {shownSteps + 1} ({shownSteps + 1} reps + {(shownSteps + 1) * ladderTech.stepSec}s)
              </button>
              <label className="ladder-partial">Parcial no próximo degrau
                <input type="number" min={0} inputMode="numeric" className="set-input"
                  aria-label={`Reps parciais do próximo degrau da ${rowName}`}
                  value={ladder.partial || ""}
                  onChange={(e) => patchSet(index, {
                    ladder: { step: ladder.step, partial: numOrNull(e.target.value) ?? 0 },
                  })} />
                reps
              </label>
              <p className="hint">
                Escada até o degrau {ladder.step}
                {ladderTech.prescribedStep > 0 ? ` de ${ladderTech.prescribedStep} prescritos` : ""}
                {" · parcial "}{ladder.partial}
                {" · total "}{ladderTotal(ladder.step, ladder.partial)} reps
              </p>
            </div>
          )}
          {clusterTech && reading && (
            <p className="hint cluster-reading">{reading.shortLabel}</p>
          )}
          <div className={bodyweight ? "chips copy-row bodyweight" : "chips copy-row"}>
            {display.copyPrevious && isSeriesEnd && hasPreviousSeries && (
              <button type="button" className="chip copy-previous"
                aria-label="Copiar série anterior" title="Copiar série anterior"
                onClick={() => setSets(copyPreviousSeries(sets, index))}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                  strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="12" height="12" rx="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                Copiar anterior
              </button>
            )}
            {display.drops && (
              <button type="button" className="chip" onClick={() =>
                patchSet(index, { drops: [...set.drops, { reps: null, loadKg: null, pauseSec: set.drops[0]?.pauseSec ?? 0 }] })}>
                + Queda
              </button>
            )}
          </div>
          {divider !== "none" && (
            <div className="set-divider" aria-hidden={restText === null}>
              {restText && <span>{restText}</span>}
            </div>
          )}
        </div>
        );
      })}
      {(display.warmup || display.extraSet) && (
        <div className="chips">
          {display.warmup && (
            <button type="button" className="chip"
              onClick={() => setSets([{ kind: "warmup", reps: null, loadKg: null, drops: [] }, ...sets])}>
              + Aquecimento
            </button>
          )}
          {display.extraSet && (
            <button type="button" className="chip"
              onClick={() => {
                const totalNormal = sets.filter((x) => x.kind === "normal").length;
                const extraNumber = totalNormal
                  + sets.filter((x) => x.kind === "extra").length + 1;
                const extraDrops = fields.drops && techniqueAppliesToRow(
                  fields.drops, "extra", extraNumber, totalNormal)
                  ? Array.from({ length: fields.drops.count }, () => ({
                    reps: null, loadKg: null, pauseSec: fields.drops!.pauseSec,
                  })) : [];
                setSets([...sets,
                  { kind: "extra", reps: null, loadKg: null, drops: extraDrops },
                  ...(display.otherSide
                    ? [{ kind: "other_side" as const, reps: null, loadKg: null,
                      drops: extraDrops.map((d) => ({ ...d })) }] : []),
                ]);
              }}>
              + Extra
            </button>
          )}
        </div>
      )}

      {display.editTechniques && (
      <Collapsible title={`Técnicas feitas (${techniqueIds.length})`}>
        <input className="search" placeholder="Buscar técnica" aria-label="Buscar técnica"
          value={techQuery} onChange={(e) => setTechQuery(e.target.value)} />
        <div className="chips">
          {allTechniques
            .filter((t) => t.name.toLowerCase().includes(techQuery.toLowerCase()))
            .slice(0, 30)
            .map((t) => (
              <button key={t.id} type="button"
                className={techniqueIds.includes(t.id) ? "chip active" : "chip"}
                aria-pressed={techniqueIds.includes(t.id)}
                onClick={() => toggleTechnique(t.id)}>
                {t.name}
              </button>
            ))}
        </div>
        {errors.map((e) => <p key={e} className="missing">{e}</p>)}
      </Collapsible>
      )}
      {display.comment && (
        <label>Comentário
          <input value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
      )}
      {errors.length > 0 && errors.map((error) => <p key={error} className="missing">{error}</p>)}
      {display.personalRecord && maxLoad(cleanSets(sets)) !== null && (
        <p className="hint">Maior carga deste registro: {maxLoad(cleanSets(sets))} kg</p>
      )}
    </section>
  );
}
