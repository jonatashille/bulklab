import {
  useCallback, useEffect, useMemo, useRef, useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  DAY_LABELS, EFFORT_LABELS, INITIAL_REST_BUBBLE_FLAGS, REST_BEEP_PARTIALS,
  REST_TIMER_PRESETS, REST_TIMER_STEP_SEC,
  adjustRemainingSeconds, applySyncOps, applyTechniqueStructure, canAddExtraExercise, celebrationLevel, clampRestBubblePosition, chooseActiveExecution, cleanSets, clusterReading,
  copyPreviousSeries,
  averageRating, countedSets, dayAutoCompletes, dayIsReadOnly, displayDayKey, dayFocusLabel, effortGroupKey, ensureOtherSidePerSet,
  exerciseHistory, filterByCombo, formatRestClock, historyMaximum,
  historyVolume, initialSets, initialTrainingDay, isExecutionFinished,
  isRecordComplete,
  isRecordConcluded, isWeekClosed, isWeekUnlocked, ladderShownSteps, ladderTotal,
  latestReset, maxLoad, nextRestBubbleFlags, normalizeText, openWeek,
  parseRestBubblePosition,
  parseWeeksOpenPreference, planCompletionSummary,
  prescriptionLabel, pushWeek,
  recordSaveStatus, resolveRecordDisplay, restBeepPlan,
  restBubbleMode, restBubblePositionValue, restTimerProgress,
  seriesNumberForRow, setDividerAfter, shouldPromptEffort, sortExecutionDays, setsReps, setsVolume, skipWeek,
  suggestedRestSeconds, swapDays, techniqueAppliesToRow, techniqueComboKey,
  trainingFocusTarget, validScaleValue,
  toggleExtraTechnique,
  techniqueRecordFields, techniqueTagLabel, validateTechniques,
  weekSummary, weeksOpenPreferenceValue, withTechniqueParamDefaults,
  availableVideoSources,
  type DayStatus, type EffortLevel, type ExecutionStatus, type PlanCompletionSummary,
  type PrescribedTechnique,
  type RecordDisplayOverrides, type RecordedSet, type RecordStatus,
  type RestBubbleFlags, type RestBubblePosition, type RestTimerPhase,
  type TrainingFocusTrigger,
  type SetKind, type TechniqueScope,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { Collapsible, ContextMenu, WeekGrid } from "./ui";
import { MuscleIcon } from "./MuscleIcon";
import { EffortFace, EffortTag, RatingStars } from "./EffortFace";
import { VideoButton, videosFromRow } from "./Video";
import { flushQueue, loadCacheForOwner, loadQueue, onQueueChange, queueMutation, saveCache, syncError } from "./sync";
import {
  ExerciseHistory, mapHistoryRecords,
  type HistoryData, type ResetRow,
} from "./History";

interface Plan {
  id: string; name: string; readonly: boolean; draft: boolean;
  availability: string; record_display: RecordDisplayOverrides | null;
  kind?: "model" | "own"; archived_at?: string | null;
}
interface Week { id: string; plan_id: string; week_number: number; }
interface PlanDay { id: string; plan_id: string; week_id: string; day_key: string; focus: string; position: number; }
interface Item {
  id: string; plan_id: string; day_id: string; exercise_id: number; display_name: string;
  position: number; sets: number | null; reps_label: string; rest_min: number | null;
  rest_max: number | null; variation: string; note: string;
  group_key: string | null; group_kind: string | null; group_rest_sec: number | null;
  record_display: RecordDisplayOverrides | null;
  /** Exercício extra ao fim do dia (fora da prescrição). */
  is_extra?: boolean;
}
interface ItemTech {
  id: string; item_id: string; technique_id: number; scope: TechniqueScope;
  set_index: number | null; params: Record<string, unknown>; position: number;
}
interface PlanOwn { id: string; day_id: string; kind: string; name: string; minutes: number | null; position: number; }
interface Exercise {
  id: number; name: string; muscle_group: string; modality: string | null;
  archived?: boolean;
  video_url?: string | null; video_status?: string; video_note?: string | null;
  youtube_video_url?: string | null; youtube_video_status?: string;
  youtube_video_note?: string | null;
  tiktok_video_url?: string | null; tiktok_video_status?: string;
  tiktok_video_note?: string | null;
  instagram_video_url?: string | null; instagram_video_status?: string;
  instagram_video_note?: string | null;
}
interface Technique {
  id: number; name: string; kind: string; description: string | null;
  archived?: boolean;
  params: Record<string, unknown>;
  video_url?: string | null; video_status?: string; video_note?: string | null;
  youtube_video_url?: string | null; youtube_video_status?: string;
  youtube_video_note?: string | null;
  tiktok_video_url?: string | null; tiktok_video_status?: string;
  tiktok_video_note?: string | null;
  instagram_video_url?: string | null; instagram_video_status?: string;
  instagram_video_note?: string | null;
}
interface Execution {
  id: string; owner_id: string; plan_id: string; status: ExecutionStatus;
  started_on: string; created_at?: string; updated_at: string;
}
interface ExecDay {
  id: string; owner_id: string; execution_id: string; plan_day_id: string;
  week_number: number; day_key: string; planned_date: string;
  status: DayStatus; comment: string; closed_at: string | null;
  /** Avaliação do treino 1–5 estrelas (30/12/2026). */
  rating?: number | null;
}
interface DoneTechnique { id: number; name: string; kind: string; params: Record<string, unknown>; }
interface RecordRow {
  id: string; owner_id: string; execution_day_id: string;
  plan_item_id: string | null; extra_exercise_id?: string | null;
  exercise_id: number; status: RecordStatus; techniques: DoneTechnique[];
  sets: RecordedSet[]; comment: string; recorded_on: string; updated_at: string;
  /** Esforço percebido 1–5 e chave do conjunto (30/12/2026). */
  perceived_effort?: number | null;
  effort_group_key?: string | null;
}
interface ExecOwn {
  id: string; owner_id: string; execution_day_id: string;
  plan_own_item_id: string | null; kind: string; name: string;
  minutes: number | null; done: boolean; position: number;
}
interface ExtraExercise {
  id: string; owner_id: string; execution_day_id: string;
  exercise_id: number; position: number; created_at?: string;
  /** Técnica escolhida na hora, só do extra (29/12/2026). */
  techniques?: DoneTechnique[];
}
interface Snapshot {
  ownerId: string; plans: Plan[]; weeks: Week[]; planDays: PlanDay[];
  items: Item[]; itemTechs: ItemTech[]; planOwn: PlanOwn[];
  exercises: Exercise[]; techniques: Technique[]; executions: Execution[];
  execDays: ExecDay[]; records: RecordRow[]; execOwn: ExecOwn[];
  resets: ResetRow[]; extraExercises: ExtraExercise[];
}

const EMPTY: Snapshot = {
  ownerId: "", plans: [], weeks: [], planDays: [], items: [], itemTechs: [],
  planOwn: [], exercises: [], techniques: [], executions: [], execDays: [],
  records: [], execOwn: [], resets: [], extraExercises: [],
};

const DAY_SHORT: Record<string, string> = {
  dom: "Dom", seg: "Seg", ter: "Ter", qua: "Qua", qui: "Qui", sex: "Sex", sab: "Sáb",
};
/** Rótulo do dia na execução: dia da semana da data planejada. */
const displayKey = (d: { planned_date: string }): string =>
  displayDayKey({ plannedDate: d.planned_date });

const STATUS_LABEL: Record<DayStatus, string> = {
  pending: "pendente", completed: "concluído", incomplete: "incompleto", skipped: "pulado",
};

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

// ---------------- Relógio de descanso ----------------
// Especificação de Jonatas em 28/12/2026 (com mockup): sempre
// visível e fixo na parte inferior da tela do exercício, tempo da
// planilha carregado e selecionado (faixa nasce no maior), botões
// 30/60/90/120, ±15s ao lado do relógio, barra de progresso e
// play/pausa/stop. Fora da tela do exercício ele some (o componente
// continua montado no App: fechar a folha não mata a contagem nem
// os apitos agendados). Fechar o exercício com o descanso correndo
// (ou pausado com tempo restante) mostra a bolha flutuante só com o
// tempo, arrastável para qualquer lugar dentro do app; tocar nela
// volta ao exercício. A posição fica salva no aparelho. Ao zerar
// fora da tela, a bolha fica em 00:00 piscando verde/vermelho até
// tocar nela ou fechar no ✕ ao lado — o ✕ só esconde a bolha
// (contagem e apitos continuam; reabrir e fechar o exercício traz
// a bolha de volta).

/** Exercício aberto na folha, para o relógio e para a bolha voltar. */
export interface ExerciseTimerContext {
  key: string;
  suggestedSeconds: number | null;
  itemIds: string[];
  execId: string | null;
  weekNumber: number | null;
  execDayId: string | null;
}

// Largura do conjunto bolha + ✕ ao lado (88 + 4 de respiro + 28).
const BUBBLE_WIDTH = 120;
const BUBBLE_HEIGHT = 60;
const BUBBLE_STORAGE_KEY = "bulklab-rest-bubble-position";

function clampBubble(position: RestBubblePosition): RestBubblePosition {
  return clampRestBubblePosition(
    position, window.innerWidth, window.innerHeight,
    BUBBLE_WIDTH, BUBBLE_HEIGHT);
}

function loadBubblePosition(): RestBubblePosition | null {
  try {
    const saved = parseRestBubblePosition(
      window.localStorage.getItem(BUBBLE_STORAGE_KEY));
    return saved ? clampBubble(saved) : null;
  } catch { return null; }
}

export function RestTimer({ suggestedSeconds, contextKey, visible, onBubbleTap }: {
  suggestedSeconds: number | null;
  contextKey: string | null;
  visible: boolean;
  onBubbleTap: () => void;
}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [phase, setPhase] = useState<RestTimerPhase>("idle");
  const [selected, setSelected] = useState(60);
  const [remaining, setRemaining] = useState(60);
  const [total, setTotal] = useState(60);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [pausedMs, setPausedMs] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  // Bolha flutuante: posição salva no aparelho (como tema/semanas).
  // Sem posição salva, nasce no canto inferior direito, acima da
  // barra inferior, sem cobrir a navegação de forma permanente.
  const [bubblePos, setBubblePos] = useState<RestBubblePosition | null>(
    loadBubblePosition);
  // Sinais da bolha: escondida no ✕ e alerta do 00:00 piscando
  // (regras puras nextRestBubbleFlags/restBubbleMode no core).
  const [bubbleFlags, setBubbleFlags] = useState<RestBubbleFlags>(
    INITIAL_REST_BUBBLE_FLAGS);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const bubbleDragRef = useRef<{
    pointerId: number; startX: number; startY: number;
    origin: RestBubblePosition; moved: boolean;
  } | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; nodes: OscillatorNode[] } | null>(null);
  const warnedRef = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const appliedContextRef = useRef<string | null>(null);
  const pendingSuggestedRef = useRef<number | null>(null);

  const cancelBeeps = useCallback(() => {
    for (const node of audioRef.current?.nodes ?? []) {
      try { node.stop(); } catch { /* já parou */ }
      node.disconnect();
    }
    if (audioRef.current) audioRef.current.nodes = [];
  }, []);

  // Apitos agendados no relógio do Web Audio já no toque de iniciar:
  // 1 apito faltando 5s; ao zerar, 2 curtos + 1 longo. Agendar (em
  // vez de criar o som no fim) é o que dá chance de tocar mesmo se a
  // tela bloquear durante o descanso. Ajustar com ±15s reagenda tudo
  // a partir do novo tempo restante.
  //
  // Volume/timbre (28/12/2026): Jonatas achou os apitos antigos —
  // seno de 660/880 Hz a 0,9 — baixos na academia com música. Agora
  // cada apito é uma fundamental quadrada aguda (1760 Hz no aviso,
  // 2093 Hz no fim) com harmônicos em 2× e 3×, envelope no pico 1 e
  // um compressor segurando a soma dos harmônicos: é o máximo que o
  // Web Audio entrega sem clipar a ponto de quebrar. Acima disso só
  // o volume do aparelho — e no silencioso o sistema pode segurar o
  // som, limite que a página não contorna.
  const scheduleBeeps = useCallback((seconds: number) => {
    cancelBeeps();
    try {
      const ctx = audioRef.current?.ctx ?? new AudioContext();
      void ctx.resume();
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      let bus: AudioNode = master;
      if (typeof ctx.createDynamicsCompressor === "function") {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 0;
        compressor.ratio.value = 20;
        compressor.attack.value = 0.001;
        compressor.release.value = 0.12;
        compressor.connect(master);
        bus = compressor;
      }
      const nodes: OscillatorNode[] = [];
      for (const beep of restBeepPlan(seconds)) {
        const startAt = ctx.currentTime + beep.offsetSec;
        const envelope = ctx.createGain();
        envelope.gain.setValueAtTime(0.0001, startAt);
        envelope.gain.exponentialRampToValueAtTime(
          beep.peakGain, startAt + 0.008);
        envelope.gain.setValueAtTime(
          beep.peakGain, startAt + Math.max(0.008, beep.durationSec - 0.03));
        envelope.gain.exponentialRampToValueAtTime(
          0.0001, startAt + beep.durationSec);
        envelope.connect(bus);
        for (const partial of REST_BEEP_PARTIALS) {
          const osc = ctx.createOscillator();
          const partialGain = ctx.createGain();
          osc.type = partial.wave;
          osc.frequency.value = beep.frequencyHz * partial.multiple;
          partialGain.gain.value = partial.gain;
          osc.connect(partialGain); partialGain.connect(envelope);
          osc.start(startAt); osc.stop(startAt + beep.durationSec + 0.05);
          nodes.push(osc);
        }
      }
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

  const releaseWakeLock = useCallback((delayMs = 0) => {
    const lock = wakeRef.current;
    wakeRef.current = null;
    if (!lock) return;
    if (delayMs > 0) {
      window.setTimeout(() => void lock.release().catch(() => undefined), delayMs);
    } else {
      void lock.release().catch(() => undefined);
    }
  }, []);

  const begin = useCallback((seconds: number, totalSec: number) => {
    if (seconds <= 0) return;
    warnedRef.current = seconds <= 5;
    setBubbleFlags((flags) => nextRestBubbleFlags(flags, { type: "started" }));
    setPausedMs(null);
    setEndsAt(Date.now() + seconds * 1000);
    setRemaining(Math.ceil(seconds));
    setTotal(totalSec);
    setPhase("running");
    scheduleBeeps(seconds);
    acquireWakeLock();
  }, [scheduleBeeps, acquireWakeLock]);

  const finish = useCallback(() => {
    if (pendingSuggestedRef.current !== null) {
      setSelected(pendingSuggestedRef.current);
      pendingSuggestedRef.current = null;
    }
    setRemaining(0);
    setEndsAt(null);
    setPausedMs(null);
    setPhase("finished");
    // Zerou fora da tela do exercício: a bolha fica em 00:00
    // piscando até tocar nela ou fechar no ✕. Dentro da tela, sem
    // bolha duplicada. Escondida no ✕, não ressuscita.
    setBubbleFlags((flags) => nextRestBubbleFlags(flags,
      { type: "finished", sheetVisible: visibleRef.current }));
    navigator.vibrate?.([300, 100, 300, 100, 600]);
    // Só libera a tela depois da sequência final (2 curtos + 1
    // longo ≈ 1,2s): liberar no zero deixava o sistema apagar/
    // suspender o áudio antes dos apitos do fim.
    releaseWakeLock(2000);
  }, [releaseWakeLock]);

  // Abrir um exercício carrega o tempo da planilha já selecionado.
  // Reabrir o mesmo exercício não desfaz uma seleção manual; com a
  // contagem correndo/pausada, o descanso em andamento não é
  // interrompido — o tempo do novo exercício vale ao parar/zerar.
  useEffect(() => {
    if (!contextKey) {
      setInfoOpen(false);
      return;
    }
    if (appliedContextRef.current === contextKey) return;
    appliedContextRef.current = contextKey;
    setInfoOpen(false);
    const seconds = suggestedSeconds ?? 60;
    if (phaseRef.current === "idle" || phaseRef.current === "finished") {
      pendingSuggestedRef.current = null;
      setSelected(seconds);
      setRemaining(seconds);
      setTotal(seconds);
      setPhase("idle");
    } else {
      pendingSuggestedRef.current = seconds;
    }
  }, [contextKey, suggestedSeconds]);

  // Selecionar outro tempo atualiza o relógio: parado/pausado troca
  // o restante; correndo, recomeça a contagem no novo tempo.
  const selectPreset = (seconds: number) => {
    pendingSuggestedRef.current = null;
    setSelected(seconds);
    setInfoOpen(false);
    if (phase === "running") {
      begin(seconds, seconds);
    } else if (phase === "paused") {
      setPausedMs(seconds * 1000);
      setRemaining(seconds);
      setTotal(seconds);
    } else {
      cancelBeeps();
      setRemaining(seconds);
      setTotal(seconds);
      setPhase("idle");
    }
  };

  // ±15s: ajusta o restante sem ficar negativo. Correndo, reagenda
  // os apitos (5s e zero) para o novo fim; subtrair até zerar
  // encerra o descanso com a sequência final.
  const adjust = (deltaSec: number) => {
    if (phase === "running" && endsAt !== null) {
      const leftMs = endsAt - Date.now() + deltaSec * 1000;
      if (leftMs <= 0) {
        scheduleBeeps(0);
        finish();
        return;
      }
      warnedRef.current = leftMs <= 5000;
      setEndsAt(Date.now() + leftMs);
      setRemaining(Math.ceil(leftMs / 1000));
      setTotal((current) => Math.max(current, Math.ceil(leftMs / 1000)));
      scheduleBeeps(leftMs / 1000);
    } else if (phase === "paused" && pausedMs !== null) {
      const leftMs = Math.max(0, pausedMs + deltaSec * 1000);
      setPausedMs(leftMs);
      setRemaining(Math.ceil(leftMs / 1000));
      setTotal((current) => Math.max(current, Math.ceil(leftMs / 1000)));
    } else {
      const next = adjustRemainingSeconds(remaining, deltaSec);
      setRemaining(next);
      setTotal((current) => Math.max(current, next));
      if (phase === "finished" && next > 0) setPhase("idle");
    }
  };

  const play = () => {
    if (phase === "paused" && pausedMs !== null) {
      begin(pausedMs / 1000, total);
    } else if (phase !== "running") {
      if (remaining > 0) begin(remaining, total);
      else begin(selected, selected);
    }
  };

  // Pausar cancela os apitos agendados e solta a tela; retomar
  // reagenda os apitos (5s e zero) a partir do tempo que restava.
  // Pausado, o ícone continua pause (destacado) — tocar retoma.
  const pause = () => {
    if (phase === "paused") { play(); return; }
    if (endsAt === null) return;
    const leftMs = Math.max(0, endsAt - Date.now());
    setPausedMs(leftMs);
    setRemaining(Math.ceil(leftMs / 1000));
    setEndsAt(null);
    setPhase("paused");
    cancelBeeps();
    releaseWakeLock();
  };

  // Stop interrompe e restaura o tempo selecionado.
  const stop = () => {
    const seconds = pendingSuggestedRef.current ?? selected;
    pendingSuggestedRef.current = null;
    setSelected(seconds);
    setEndsAt(null);
    setPausedMs(null);
    setRemaining(seconds);
    setTotal(seconds);
    setPhase("idle");
    setBubbleFlags((flags) => nextRestBubbleFlags(flags, { type: "stopped" }));
    cancelBeeps();
    releaseWakeLock();
  };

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
      if (left <= 0) finish();
      else setRemaining(left);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [endsAt, finish]);

  // A folha reserva a altura atual do relógio (--timer-h): ele nunca
  // cobre campo de série/reps/carga. Escondido, a reserva é zero.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const publish = () => document.documentElement.style
      .setProperty("--timer-h", visible ? `${el.offsetHeight}px` : "0px");
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  // Abrir a folha do exercício mostra o relógio completo: encerra o
  // alerta piscando e desfaz o ✕ (fechar de novo traz a bolha de
  // volta). Fechar a folha não muda os sinais.
  const prevVisibleRef = useRef(visible);
  useEffect(() => {
    if (prevVisibleRef.current === visible) return;
    prevVisibleRef.current = visible;
    setBubbleFlags((flags) => nextRestBubbleFlags(flags,
      { type: visible ? "sheet-opened" : "sheet-closed" }));
  }, [visible]);

  // Bolha flutuante: aparece ao fechar o exercício com o descanso
  // correndo ou pausado com tempo restante e, ao zerar fora da
  // tela, fica em 00:00 piscando; some com a folha aberta, ao parar
  // e no ✕ (que só esconde: contagem e apitos continuam). Arrastar
  // move sem voltar ao exercício; tocar (sem arrastar) volta. A
  // posição fica salva no aparelho.
  const bubbleMode = restBubbleMode(phase, remaining, visible, bubbleFlags);
  const bubbleVisible = bubbleMode !== "hidden";
  useEffect(() => {
    if (!bubbleVisible) return;
    setBubblePos((current) => clampBubble(current ?? {
      x: window.innerWidth - BUBBLE_WIDTH - 16,
      y: window.innerHeight - BUBBLE_HEIGHT - 96,
    }));
  }, [bubbleVisible]);
  // Girar o aparelho ou mudar a janela não deixa a bolha fora da tela.
  useEffect(() => {
    const onResize = () =>
      setBubblePos((current) => (current ? clampBubble(current) : current));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Tocar na bolha encerra o alerta piscando e volta ao exercício.
  const bubbleTap = () => {
    setBubbleFlags((flags) => nextRestBubbleFlags(flags, { type: "tapped" }));
    onBubbleTap();
  };
  // ✕ ao lado da bolha: só esconde a bolha (e encerra o piscando).
  // A contagem continua por trás e os apitos tocam no fim; reabrir
  // o exercício mostra o relógio e, ao fechar de novo, a bolha
  // volta. Não dispara o toque de voltar nem o arrastar.
  const bubbleDismiss = () => {
    bubbleDragRef.current = null;
    setBubbleFlags((flags) => nextRestBubbleFlags(flags, { type: "dismissed" }));
  };
  const bubblePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button > 0 || !bubblePos) return;
    bubbleDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY,
      origin: bubblePos, moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const bubblePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = bubbleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) {
      setBubblePos(clampBubble({ x: drag.origin.x + dx, y: drag.origin.y + dy }));
    }
  };
  const bubblePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = bubbleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    bubbleDragRef.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); }
    catch { /* captura já liberada */ }
    if (drag.moved) {
      const next = clampBubble({
        x: drag.origin.x + event.clientX - drag.startX,
        y: drag.origin.y + event.clientY - drag.startY,
      });
      setBubblePos(next);
      try {
        window.localStorage.setItem(
          BUBBLE_STORAGE_KEY, restBubblePositionValue(next));
      } catch { /* aparelho sem armazenamento: vale só nesta sessão */ }
    } else {
      bubbleTap();
    }
  };

  // Tempo sugerido fora dos botões fixos (ex.: 45s) entra como opção
  // própria selecionada, sem arredondar o que a planilha prescreveu.
  const options = [...REST_TIMER_PRESETS];
  if (suggestedSeconds !== null && !options.includes(suggestedSeconds)) {
    options.push(suggestedSeconds);
    options.sort((a, b) => a - b);
  }
  const progress = restTimerProgress(remaining, total);

  return (
    <>
    <section ref={rootRef} hidden={!visible}
      className={`card timer timer-${phase}`}
      data-timer-state={phase}
      aria-label="Relógio de descanso">
      <div className="timer-progress" aria-hidden="true">
        <div className="timer-progress-bar" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="timer-main">
        <div className="timer-title">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <path d="M10 2.5h4M12 2.5v3" />
            <circle cx="12" cy="13.5" r="8" />
            <path d="M12 9.5v4l2.8 1.8" />
          </svg>
          <span>Descanso</span>
          {suggestedSeconds !== null && (
            <span className="timer-suggested-wrap">
              <span className="timer-suggested">
                {suggestedSeconds} s
                <button type="button" className="timer-info-button"
                  aria-label="Sobre o tempo sugerido"
                  aria-expanded={infoOpen}
                  onClick={() => setInfoOpen((open) => !open)}>ⓘ</button>
              </span>
              {infoOpen && (
                <span className="timer-info-box" role="status">Tempo da planilha</span>
              )}
            </span>
          )}
        </div>
        <div className="timer-clock-group">
          <button type="button" className="timer-adjust"
            aria-label={`Diminuir ${REST_TIMER_STEP_SEC} segundos`}
            onClick={() => adjust(-REST_TIMER_STEP_SEC)}>
            <span aria-hidden="true">−</span>
            <span aria-hidden="true">{REST_TIMER_STEP_SEC}s</span>
          </button>
          <span className="timer-clock" role="timer">{formatRestClock(remaining)}</span>
          <button type="button" className="timer-adjust"
            aria-label={`Aumentar ${REST_TIMER_STEP_SEC} segundos`}
            onClick={() => adjust(REST_TIMER_STEP_SEC)}>
            <span aria-hidden="true">+</span>
            <span aria-hidden="true">{REST_TIMER_STEP_SEC}s</span>
          </button>
        </div>
      </div>
      <div className="timer-controls">
        <div className="timer-presets" role="group" aria-label="Tempo de descanso">
          {options.map((seconds) => (
            <button key={seconds} type="button"
              className={selected === seconds
                ? "chip timer-preset selected" : "chip timer-preset"}
              aria-pressed={selected === seconds}
              onClick={() => selectPreset(seconds)}>{seconds}s</button>
          ))}
        </div>
        <div className="timer-actions">
          <button type="button" className="timer-play"
            aria-label="Iniciar tempo" title="Iniciar"
            disabled={phase === "running"}
            onClick={play}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 4.5v15l13-7.5-13-7.5Z" />
            </svg>
          </button>
          <button type="button"
            className={phase === "paused" ? "timer-pause active" : "timer-pause"}
            aria-label={phase === "paused" ? "Retomar tempo" : "Pausar tempo"}
            aria-pressed={phase === "paused"}
            title={phase === "paused" ? "Retomar" : "Pausar"}
            disabled={phase !== "running" && phase !== "paused"}
            onClick={pause}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="4.5" width="4" height="15" rx="1" />
              <rect x="14" y="4.5" width="4" height="15" rx="1" />
            </svg>
          </button>
          <button type="button" className="timer-stop"
            aria-label="Parar" title="Parar"
            disabled={phase === "idle" && remaining === selected && pendingSuggestedRef.current === null}
            onClick={stop}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="5.5" y="5.5" width="13" height="13" rx="2" />
            </svg>
          </button>
        </div>
      </div>
    </section>
    {bubbleVisible && bubblePos && (
      <div className="timer-bubble-wrap"
        style={{ left: bubblePos.x, top: bubblePos.y }}>
        <button type="button"
          className={bubbleMode === "paused"
            ? "timer-bubble timer-bubble-paused"
            : bubbleMode === "finished"
              ? "timer-bubble timer-bubble-finished" : "timer-bubble"}
          data-timer-bubble={bubbleMode}
          aria-label={bubbleMode === "finished"
            ? "Descanso concluído: 00:00. Tocar para voltar ao exercício; arrastar para mover. O botão ao lado fecha o aviso."
            : bubbleMode === "paused"
              ? `Descanso pausado em ${formatRestClock(remaining)}. Tocar para voltar ao exercício; arrastar para mover. O botão ao lado fecha a bolha sem parar o descanso.`
              : `Descanso: ${formatRestClock(remaining)} restantes. Tocar para voltar ao exercício; arrastar para mover. O botão ao lado fecha a bolha sem parar o descanso.`}
          title="Voltar ao exercício"
          onPointerDown={bubblePointerDown}
          onPointerMove={bubblePointerMove}
          onPointerUp={bubblePointerUp}
          onPointerCancel={() => { bubbleDragRef.current = null; }}
          onClick={(event) => {
            // Toque/clique de verdade já foi tratado no pointerup
            // (para arrastar não voltar); aqui só teclado (detail 0).
            if (event.detail === 0) bubbleTap();
          }}>
          {formatRestClock(remaining)}
        </button>
        <button type="button" className="timer-bubble-close"
          aria-label="Fechar bolha do descanso"
          title="Fechar bolha (o descanso continua)"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={bubbleDismiss}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"
            aria-hidden="true">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      </div>
    )}
    </>
  );
}

// Celebração de conclusão em três níveis (29/12/2026, mock
// aprovado): dia pede confirmação, semana e planilha comemoram o
// fechamento que o dia causou. Os números são fotografados na
// transição, para o modal não mudar embaixo da pessoa.
type Celebration =
  | {
      kind: "day"; dayId: string;
      exercises: number; sets: number; reps: number; volume: number;
      /** Avaliação/comentário já guardados no dia (rascunho ou final). */
      rating: number | null; comment: string;
    }
  | {
      kind: "week"; dayId: string; weekNumber: number;
      days: { dayKey: string; status: DayStatus }[];
      volume: number; averageRating: number | null;
    }
  | {
      kind: "plan"; dayId: string; planName: string;
      summary: PlanCompletionSummary;
    };

interface EffortPrompt {
  dayId: string;
  groupKind: string | null; // "bi-set" | "tri-set" | null
  groupKey: string | null;
  initialEffort: number | null;
  entries: { itemId: string; name: string; comment: string }[];
}

// ---------------- Tela de treino ----------------

// Cada montagem do Treino é uma chegada (abrir o app, voltar de
// outra área ou tocar na notificação): seleciona o treino do dia e
// foca o card "Agora" (30/12/2026). Dentro da tela, trocar de
// semana/dia manualmente não puxa a rolagem.

export default function Training({ ownerId, onGoPlans, onGoHistory }: {
  ownerId: string; onGoPlans?: () => void; onGoHistory?: () => void;
}) {
  const [data, setData] = useState<Snapshot>(() => {
    // Cache só do dono e só como ponto de partida offline. Com rede,
    // quem decide a planilha em uso é o servidor: mostrar o cache
    // antes da confirmação fazia abrir uma hora uma, outra hora outra.
    if (navigator.onLine) return EMPTY;
    const cached = loadCacheForOwner<Partial<Snapshot> & { ownerId: string }>(ownerId);
    return cached ? { ...EMPTY, ...cached, resets: cached.resets ?? [],
      extraExercises: cached.extraExercises ?? [] } : EMPTY;
  });
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  // Execução que concluiu nesta sessão continua na tela até sair
  // dela; ao voltar, sem ativa, a gestão é em Planilhas.
  const [finishedExecId, setFinishedExecId] = useState<string | null>(null);
  const [weekNumber, setWeekNumber] = useState<number | null>(null);
  const [execDayId, setExecDayId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string[] | null>(null); // plan_item ids (grupo)
  const [historyExercise, setHistoryExercise] =
    useState<{ id: number; name: string } | null>(null);
  const [swapWith, setSwapWith] = useState<string | null>(null);
  // Busca do exercício extra ao fim do dia (flag da planilha).
  const [addExtraOpen, setAddExtraOpen] = useState(false);
  const [addExtraQuery, setAddExtraQuery] = useState("");
  const [closeMode, setCloseMode] = useState<DayStatus | null>(null);
  // Grade de semanas recolhível com preferência salva no aparelho
  // (como o tema): deixou aberta, amanhã abre aberta; recolhida,
  // abre recolhida. Primeira vez nasce recolhida.
  const [weeksOpen, setWeeksOpen] = useState<boolean>(() => {
    try {
      return parseWeeksOpenPreference(window.localStorage.getItem("bulklab-weeks-open"));
    } catch { return false; }
  });
  const toggleWeeks = () => {
    const next = !weeksOpen;
    setWeeksOpen(next);
    try {
      window.localStorage.setItem("bulklab-weeks-open", weeksOpenPreferenceValue(next));
    } catch { /* aparelho sem armazenamento: vale só nesta sessão */ }
  };
  const [closeComment, setCloseComment] = useState("");
  // Celebração de conclusão (29/12/2026): o modal do dia é a
  // confirmação — registros já salvos, dia só fecha no "Concluir
  // treino"; "Continuar treinando" mantém aberto para extra/aeróbico.
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  // Esforço percebido (30/12/2026): modal depois de concluir o
  // exercício/conjunto e antes do modal do dia, quando os dois
  // caem juntos (último exercício do dia).
  const [effortPrompt, setEffortPrompt] = useState<EffortPrompt | null>(null);
  const effortPendingRef = useRef(false);
  // Salvar o último exercício dentro da folha não joga a celebração
  // por cima do editor: ela espera a folha fechar.
  const pendingCelebration = useRef<Celebration | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const scrollBeforeModal = useRef<number | null>(null);
  const editorRequestClose = useRef<(() => void) | null>(null);
  const trainingRootRef = useRef<HTMLDivElement | null>(null);
  // Foco automático só nas chegadas e ao voltar da folha salva.
  // `arrivalReady` espera a seleção do dia de hoje desta montagem,
  // para não focar um dia provisório enquanto os dados chegam.
  const [arrivalReady, setArrivalReady] = useState(false);
  const arrivalDayChosen = useRef(false);
  const [focusRequest, setFocusRequest] = useState<{
    trigger: TrainingFocusTrigger; nonce: number;
  } | null>({ trigger: "arrival", nonce: 0 });
  const handledFocusNonce = useRef(-1);
  const savedInEditor = useRef(false);
  const suppressEditorFocus = useRef(false);

  const [, setQueueTick] = useState(0);
  useEffect(() => onQueueChange((count) => {
    setPending(count);
    // Erro de sincronização com a mesma contagem também re-renderiza
    // o aviso, em vez de ficar silencioso.
    setQueueTick((t) => t + 1);
  }), []);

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
        techniques, executions, execDays, records, execOwn, resets,
        extraExercises] = await Promise.all([
        fetchAll<Plan>("plans"), fetchAll<Week>("plan_weeks"),
        fetchAll<PlanDay>("plan_days"), fetchAll<Item>("plan_items"),
        fetchAll<ItemTech>("plan_item_techniques"), fetchAll<PlanOwn>("plan_day_own_items"),
        fetchAll<Exercise>("exercises"), fetchAll<Technique>("techniques"),
        fetchAll<Execution>("executions"), fetchAll<ExecDay>("execution_days"),
        fetchAll<RecordRow>("execution_records"), fetchAll<ExecOwn>("execution_own_items"),
        fetchAll<ResetRow>("personal_record_resets"),
        fetchAll<ExtraExercise>("execution_extra_exercises"),
      ]);
      // Fila ainda pendente depois de tentar drenar: o estado do
      // aparelho entra por cima do servidor. Sem isso, recarregar
      // com a fila travada fazia registro não sincronizado sumir da
      // tela (incidente de 29/12/2026).
      const pendingOps = loadQueue();
      const snap: Snapshot = {
        ownerId,
        plans: applySyncOps("plans", plans, pendingOps),
        weeks: applySyncOps("plan_weeks", weeks, pendingOps),
        planDays: applySyncOps("plan_days", planDays, pendingOps),
        items: applySyncOps("plan_items", items, pendingOps),
        itemTechs: applySyncOps("plan_item_techniques", itemTechs, pendingOps),
        planOwn: applySyncOps("plan_day_own_items", planOwn, pendingOps),
        exercises: applySyncOps("exercises", exercises, pendingOps),
        techniques: applySyncOps("techniques", techniques, pendingOps),
        executions: applySyncOps("executions", executions, pendingOps),
        execDays: applySyncOps("execution_days", execDays, pendingOps),
        records: applySyncOps("execution_records", records, pendingOps),
        execOwn: applySyncOps("execution_own_items", execOwn, pendingOps),
        resets: applySyncOps("personal_record_resets", resets, pendingOps),
        extraExercises: applySyncOps(
          "execution_extra_exercises", extraExercises, pendingOps),
      };
      setData(snap);
      saveCache(snap);
      setOffline(false);
    } catch {
      const cached = loadCacheForOwner<Partial<Snapshot> & { ownerId: string }>(ownerId);
      if (cached) {
        setData({ ...EMPTY, ...cached, resets: cached.resets ?? [],
          extraExercises: cached.extraExercises ?? [] });
      }
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => { void reload(); }, [reload]);

  // Chegar ao Treino cai direto no treino de hoje (ou próximo
  // pendente). Bolha do descanso reabrindo um exercício manda no
  // dia/semana dela: nesse caso não há seleção nem foco de chegada.
  useEffect(() => {
    if (arrivalDayChosen.current || loading) return;
    if (editing) {
      arrivalDayChosen.current = true;
      setFocusRequest(null);
      setArrivalReady(true);
      return;
    }
    const activeExec = chooseActiveExecution(data.executions);
    if (!activeExec) {
      arrivalDayChosen.current = true;
      setArrivalReady(true);
      return;
    }
    const days = data.execDays.filter((d) => d.execution_id === activeExec.id);
    if (days.length === 0) return; // ainda carregando do servidor
    arrivalDayChosen.current = true;
    const target = initialTrainingDay(days.map((d) => ({
      id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
      plannedDate: d.planned_date, status: d.status,
    })), todayIso());
    if (target) {
      setWeekNumber(target.weekNumber);
      setExecDayId(target.id);
    }
    setArrivalReady(true);
  }, [data, loading, editing]);

  const mutate = useCallback((next: Snapshot, ops: [string, "upsert" | "delete", Record<string, unknown>][]) => {
    setData(next);
    saveCache(next);
    for (const [table, kind, row] of ops) queueMutation(table, kind, row);
  }, []);

  const openEditor = (groupItems: Item[]) => {
    scrollBeforeModal.current = window.scrollY;
    savedInEditor.current = false;
    suppressEditorFocus.current = false;
    setEditing(groupItems.map((i) => i.id));
  };
  const closeEditor = useCallback(() => {
    setEditing(null);
    if (pendingCelebration.current && !effortPendingRef.current) {
      setCelebration(pendingCelebration.current);
      pendingCelebration.current = null;
    }
    const y = scrollBeforeModal.current;
    scrollBeforeModal.current = null;
    // Salvou/concluiu na folha: volta focando o próximo "Agora"
    // (ou o topo, se o dia acabou). Fechou sem salvar: volta ao
    // mesmo ponto em que estava, sem puxar a tela.
    if (savedInEditor.current && !suppressEditorFocus.current) {
      setFocusRequest((current) => ({
        trigger: "editor-saved", nonce: (current?.nonce ?? 0) + 1,
      }));
    } else if (y !== null) {
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
    savedInEditor.current = false;
    suppressEditorFocus.current = false;
  }, []);

  // Bolha flutuante do descanso: tocar nela volta ao exercício.
  // Se o Treino já está montado, o App avisa por evento; se ele
  // estava em outra área, o pedido vem guardado na sessão e é
  // consumido na montagem, reabrindo o mesmo exercício/dia/semana.
  useEffect(() => {
    const reopen = (target: ExerciseTimerContext | null) => {
      if (!target || target.itemIds.length === 0) return;
      // Bolha de uma execução que não está mais em uso não reabre
      // exercício de outra planilha por cima do treino atual.
      const current = chooseActiveExecution(dataRef.current.executions);
      if (target.execId && current && target.execId !== current.id) return;
      if (target.weekNumber) setWeekNumber(target.weekNumber);
      if (target.execDayId) setExecDayId(target.execDayId);
      arrivalDayChosen.current = true;
      setArrivalReady(true);
      setFocusRequest(null);
      scrollBeforeModal.current = window.scrollY;
      savedInEditor.current = false;
      suppressEditorFocus.current = false;
      setEditing(target.itemIds);
    };
    const onReopen = (event: Event) =>
      reopen((event as CustomEvent<ExerciseTimerContext>).detail);
    window.addEventListener("bulklab:reopen-exercise", onReopen);
    try {
      const raw = window.sessionStorage.getItem("bulklab-reopen-exercise");
      if (raw) {
        window.sessionStorage.removeItem("bulklab-reopen-exercise");
        reopen(JSON.parse(raw) as ExerciseTimerContext);
      }
    } catch { /* sem armazenamento de sessão: evento cobre o caso montado */ }
    return () => window.removeEventListener("bulklab:reopen-exercise", onReopen);
  }, []);

  // Avisa o App quando a folha de registro abre/fecha, para a barra
  // inferior sumir no celular e o cronômetro descer para a base.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("bulklab:sheet", {
      detail: editing !== null || historyExercise !== null,
    }));
    return () => {
      window.dispatchEvent(new CustomEvent("bulklab:sheet", { detail: false }));
    };
  }, [editing, historyExercise]);

  // Ícone do Treino tocado de novo: fecha sub-telas (histórico,
  // troca/encerramento) e a folha passa pela pergunta de salvar,
  // para não perder registro digitado. A rolagem ao topo é do App.
  useEffect(() => {
    const onHome = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== "training") return;
      setHistoryExercise(null);
      setSwapWith(null);
      setCloseMode(null);
      // Tocar no ícone de novo é voltar ao topo: esse gesto vence
      // o foco do próximo "Agora" se a folha fechar salvando.
      setFocusRequest(null);
      suppressEditorFocus.current = true;
      if (editing && editorRequestClose.current) {
        editorRequestClose.current();
      }
    };
    window.addEventListener("bulklab:area-home", onHome);
    return () => window.removeEventListener("bulklab:area-home", onHome);
  }, [editing]);

  // Modal aberto: trava a rolagem da lista atrás; Esc fecha.
  useEffect(() => {
    if (!editing) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (editorRequestClose.current) editorRequestClose.current();
        else closeEditor();
      }
    };
    document.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", esc);
    };
  }, [editing, closeEditor]);

  const exerciseById = useMemo(() => new Map(data.exercises.map((e) => [e.id, e])), [data.exercises]);
  const techniqueById = useMemo(() => new Map(data.techniques.map((t) => [t.id, t])), [data.techniques]);
  const planById = useMemo(() => new Map(data.plans.map((p) => [p.id, p])), [data.plans]);

  // Bloco 4: mesmo snapshot alimenta histórico, máxima e volume.
  const historyData: HistoryData = {
    ownerId: data.ownerId, plans: data.plans, planDays: data.planDays,
    items: data.items, exercises: data.exercises,
    executions: data.executions, execDays: data.execDays,
    records: data.records, resets: data.resets,
  };
  const historyRecords = mapHistoryRecords(historyData).map((m) => m.core);
  const historyResets = data.resets.map((r) => ({
    exerciseId: r.exercise_id, comboKey: r.technique_combo,
    resetAt: r.reset_at,
  }));
  const maximumFor = (exerciseId: number, techniqueIds: number[]) => {
    const comboKey = techniqueComboKey(techniqueIds);
    return historyMaximum(
      filterByCombo(exerciseHistory(historyRecords, exerciseId), comboKey),
      latestReset(historyResets, exerciseId, comboKey),
    );
  };

  const active = chooseActiveExecution(data.executions);
  const execution = active
    ?? data.executions.find((e) => e.id === finishedExecId) ?? null;
  // Ordem de exibição (core sortExecutionDays): semana e dia da
  // semana da data planejada, Dom a Sex sempre nessa ordem. Com
  // troca de dias o treino muda de dia, a posição na fileira não.
  const execDays = useMemo(() => {
    const rows = data.execDays.filter((d) => d.execution_id === execution?.id);
    const order = new Map(sortExecutionDays(rows.map((d) => ({
      id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
      plannedDate: d.planned_date, status: d.status,
    }))).map((d, i) => [d.id, i]));
    return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }, [data.execDays, execution]);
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
  const dayItems = useMemo(() => {
    const prescribed = data.items
      .filter((i) => i.day_id === planDay?.id)
      .sort((a, b) => a.position - b.position);
    // Extras do dia entram no fim, como item sintético: registro,
    // vídeo, histórico e celebração tratam igual ao prescrito, sem
    // tocar a prescrição da planilha.
    const extras: Item[] = data.extraExercises
      .filter((x) => x.execution_day_id === execDay?.id)
      .sort((a, b) => a.position - b.position)
      .map((x) => ({
        id: x.id, plan_id: execution?.plan_id ?? "", day_id: planDay?.id ?? "",
        exercise_id: x.exercise_id, display_name: "",
        position: 10000 + x.position, sets: 3, reps_label: "",
        rest_min: 60, rest_max: 90, variation: "", note: "",
        group_key: null, group_kind: null, group_rest_sec: null,
        record_display: null, is_extra: true,
      }));
    return [...prescribed, ...extras];
  }, [data.items, data.extraExercises, planDay, execDay, execution]);
  // Relógio de descanso: só na tela do exercício (folha aberta).
  // Avisa o App qual exercício está aberto e o tempo sugerido pela
  // planilha (faixa nasce no maior; bi/tri-set usa o descanso do
  // conjunto). Fechar a folha avisa null e o relógio some, sem
  // matar uma contagem em andamento.
  const timerContextKey = useRef<string | null>(null);
  useEffect(() => {
    const groupItems = editing
      ? dayItems.filter((i) => editing.includes(i.id)) : [];
    if (!editing) {
      timerContextKey.current = null;
      window.dispatchEvent(new CustomEvent("bulklab:exercise-timer", { detail: null }));
      return;
    }
    // Folha reaberta pela bolha antes de os dados chegarem: espera
    // os itens existirem para avisar o App (senão o relógio fica
    // escondido com a folha aberta). Uma vez por exercício aberto:
    // salvar com a folha aberta não recarrega o tempo sugerido por
    // cima de uma seleção manual.
    if (groupItems.length === 0) return;
    const key = groupItems.map((i) => i.id).join(",");
    if (timerContextKey.current === key) return;
    timerContextKey.current = key;
    const groupRest = groupItems
      .map((item) => suggestedRestSeconds({ groupRestSec: item.group_rest_sec }))
      .find((seconds) => seconds !== null) ?? null;
    const candidates = groupRest !== null ? [groupRest] : groupItems
      .map((item) => suggestedRestSeconds({
        restMin: item.rest_min, restMax: item.rest_max,
      }))
      .filter((seconds): seconds is number => seconds !== null);
    window.dispatchEvent(new CustomEvent("bulklab:exercise-timer", {
      detail: {
        key,
        suggestedSeconds: candidates.length > 0 ? Math.max(...candidates) : null,
        // Para a bolha flutuante voltar a este exercício/dia.
        itemIds: groupItems.map((i) => i.id),
        execId: execution?.id ?? null,
        weekNumber: shownWeek,
        execDayId: execDay?.id ?? null,
      } satisfies ExerciseTimerContext,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, dayItems]);
  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("bulklab:exercise-timer", { detail: null }));
  }, []);

  const dayRecords = data.records.filter((r) => r.execution_day_id === execDay?.id);
  const recordOf = (itemId: string) => dayRecords.find(
    (r) => r.plan_item_id === itemId || r.extra_exercise_id === itemId) ?? null;
  const dayOwn = data.execOwn.filter((o) => o.execution_day_id === execDay?.id)
    .sort((a, b) => a.position - b.position);

  const techsOf = useCallback((itemId: string): PrescribedTechnique[] => {
    // Exercício extra não tem prescrição: a técnica dele é a que a
    // pessoa escolheu na folha, guardada na linha do extra.
    const extra = data.extraExercises.find((x) => x.id === itemId);
    if (extra) {
      return (extra.techniques ?? []).map((t) => withTechniqueParamDefaults({
        techniqueId: t.id, name: t.name, kind: t.kind,
        scope: "exercise" as TechniqueScope, setIndex: null,
        params: { ...(techniqueById.get(t.id)?.params ?? {}), ...(t.params ?? {}) },
      }));
    }
    return data.itemTechs.filter((t) => t.item_id === itemId).sort((a, b) => a.position - b.position)
      .map((t) => withTechniqueParamDefaults({
        techniqueId: t.technique_id,
        name: techniqueById.get(t.technique_id)?.name ?? "Técnica",
        kind: techniqueById.get(t.technique_id)?.kind ?? "",
        scope: t.scope, setIndex: t.set_index,
        params: { ...(techniqueById.get(t.technique_id)?.params ?? {}), ...(t.params ?? {}) },
      }));
  }, [data.itemTechs, data.extraExercises, techniqueById]);

  // ---- ações de execução ----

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
    // Pausar/concluir antes de ativar: ativar primeiro batia no
    // índice único do banco e travava a fila offline.
    const ordered = [...changed].sort((a, b) =>
      Number(a.status === "active") - Number(b.status === "active"));
    mutate({ ...data, executions },
      ordered.map((e) => ["executions", "upsert", { ...e }]));
    if (status === "completed") setFinishedExecId(exec.id);
    if (status === "active") setFinishedExecId(null);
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
      setExecutionStatus(execution, "active");
    }
  };

  // Volume/reps de registros feitos, mesma base do histórico:
  // quedas, outro lado e extras dentro; aquecimento e peso
  // corporal fora do volume (reps do peso corporal contam).
  const recordsVolume = (rows: RecordRow[]) => rows
    .filter((r) => r.status === "done"
      && exerciseById.get(r.exercise_id)?.modality !== "peso corporal")
    .reduce((acc, r) => acc + setsVolume(r.sets), 0);

  /**
   * Fecha o dia como concluído e decide a celebração pela transição
   * (core celebrationLevel). `fromDayModal` = veio do modal do dia,
   * que já comemorou: só semana/planilha abrem modal novo. Manual
   * pelo menu idem. Sem exercício feito, fecha sem comemorar.
   */
  const concludeDay = (day: ExecDay, comment: string, rating: number | null) => {
    const closedDay: ExecDay = {
      ...day, status: "completed", comment, rating,
      closed_at: new Date().toISOString(),
    };
    const nextDays = data.execDays.map((d) =>
      d.id === closedDay.id ? closedDay : d);
    const core = (days: ExecDay[]) => days
      .filter((d) => d.execution_id === execution?.id)
      .map((d) => ({
        id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
        plannedDate: d.planned_date, status: d.status,
        rating: d.rating ?? null,
      }));
    const before = core(data.execDays);
    const after = core(nextDays);
    const finished = isExecutionFinished(after);
    const level = celebrationLevel({
      dayWasPending: day.status === "pending",
      hasDoneRecord: data.records.some((r) =>
        r.execution_day_id === day.id && r.status === "done"),
      weekWasClosed: isWeekClosed(before, day.week_number),
      weekNowClosed: isWeekClosed(after, day.week_number),
      executionWasFinished: isExecutionFinished(before),
      executionNowFinished: finished,
    });
    const executions = finished && execution
      && execution.status !== "completed"
      ? data.executions.map((e) => e.id === execution.id
        ? { ...e, status: "completed" as ExecutionStatus, updated_at: new Date().toISOString() } : e)
      : data.executions;
    mutate(
      { ...data, execDays: nextDays, executions },
      [
        ["execution_days", "upsert", { ...closedDay }],
        ...executions
          .filter((e) => data.executions.find((x) => x.id === e.id)?.status !== e.status)
          .map((e) => ["executions", "upsert", { ...e }] as [string, "upsert", Record<string, unknown>]),
      ],
    );
    setWeekNumber(closedDay.week_number);
    setExecDayId(closedDay.id);
    if (finished) setFinishedExecId(execution?.id ?? null);
    if (level === "plan" && execution) {
      const execDayIds = new Set(execDays.map((d) => d.id));
      setCelebration({
        kind: "plan", dayId: day.id,
        planName: planById.get(execution.plan_id)?.name ?? "Planilha",
        // Resumo fotografado na transição, dos registros reais da
        // execução (core planCompletionSummary): anel de
        // porcentagem, período, somas e novas máximas.
        summary: planCompletionSummary(
          after,
          mapHistoryRecords(historyData)
            .filter((m) => execDayIds.has(m.row.execution_day_id))
            .map((m) => m.core),
          data.weeks.filter((w) => w.plan_id === execution.plan_id).length,
        ),
      });
      setMessage(null);
    } else if (level === "week") {
      const weekDayIds = new Set(execDays
        .filter((d) => d.week_number === day.week_number).map((d) => d.id));
      setCelebration({
        kind: "week", dayId: day.id, weekNumber: day.week_number,
        days: execDays
          .filter((d) => d.week_number === day.week_number)
          .map((d) => ({
            dayKey: displayKey(d),
            status: d.id === day.id ? "completed" as DayStatus : d.status,
          })),
        volume: recordsVolume(data.records.filter((r) =>
          weekDayIds.has(r.execution_day_id))),
        averageRating: averageRating(nextDays
          .filter((d) => d.execution_id === execution?.id
            && d.week_number === day.week_number)
          .map((d) => d.rating)),
      });
      setMessage(null);
    } else {
      setCelebration(null);
      setMessage("Dia concluído. Bom trabalho!");
    }
  };

  // Modal do dia (30/12/2026): concluir pede avaliação de 1 a 5
  // estrelas, obrigatória, e o comentário do dia como último campo.
  // Vale para o fechamento automático e para "Encerrar concluído"
  // pelo menu; pular/incompleto seguem no formulário simples, sem
  // avaliação.
  const dayCelebrationFor = (day: ExecDay): Celebration => {
    const doneRows = data.records.filter((r) =>
      r.execution_day_id === day.id && r.status === "done");
    return {
      kind: "day", dayId: day.id,
      exercises: doneRows.length,
      sets: doneRows.reduce((acc, r) => acc + countedSets(r.sets), 0),
      reps: doneRows.reduce((acc, r) => acc + setsReps(r.sets), 0),
      volume: recordsVolume(doneRows),
      rating: day.rating ?? null, comment: day.comment,
    };
  };

  // Continuar treinando não exige avaliação, mas o que a pessoa já
  // marcou/digitou no modal fica guardado no dia (ainda pendente),
  // para o modal voltar do mesmo jeito ao concluir depois.
  const saveDayDraft = (dayId: string, rating: number | null, comment: string) => {
    const day = dataRef.current.execDays.find((d) => d.id === dayId);
    if (!day || day.status !== "pending") return;
    if ((day.rating ?? null) === rating && day.comment === comment) return;
    const next = { ...day, rating, comment };
    mutate(
      {
        ...dataRef.current,
        execDays: dataRef.current.execDays.map((d) =>
          d.id === next.id ? next : d),
      },
      [["execution_days", "upsert", { ...next }]],
    );
  };

  const closeDay = (status: DayStatus) => {
    if (!execDay) return;
    setCloseMode(null);
    const comment = closeComment;
    setCloseComment("");
    if (status === "completed") {
      setCelebration(dayCelebrationFor(execDay));
      return;
    }
    const next = execDays.map((d) => d.id === execDay.id
      ? { ...d, status, comment, closed_at: new Date().toISOString() } : d);
    updateDays(next, `Dia ${STATUS_LABEL[status]}.`);
    afterDayChange(next);
  };

  const reopenDay = (day: ExecDay) => {
    const next = execDays.map((d) => d.id === day.id
      ? { ...d, status: "pending" as DayStatus, closed_at: null } : d);
    updateDays(next, "Dia reaberto para edição.");
    afterDayChange(next);
  };

  // ---- exercício extra ao fim do dia ----
  // Flag da planilha (configurações da planilha, nasce ligada):
  // desligar esconde o botão, sem apagar extra já adicionado.
  const extraExerciseEnabled = resolveRecordDisplay(
    [], execution ? planById.get(execution.plan_id)?.record_display : null,
    null).extraExercise;
  const canAddExtra = execDay !== null && canAddExtraExercise({
    enabled: extraExerciseEnabled, weekUnlocked, dayStatus: execDay.status,
  });

  const addExtraExercise = (exercise: Exercise) => {
    if (!execDay || !execution) return;
    const dayExtras = data.extraExercises
      .filter((x) => x.execution_day_id === execDay.id);
    const row: ExtraExercise = {
      id: crypto.randomUUID(), owner_id: data.ownerId,
      execution_day_id: execDay.id, exercise_id: exercise.id,
      position: dayExtras.length, created_at: new Date().toISOString(),
      techniques: [],
    };
    // Dia encerrado é somente leitura (30/12/2026): o botão nem
    // aparece fora de dia pendente (canAddExtraExercise), então o
    // extra nunca reabre o dia sozinho.
    mutate(
      { ...data, extraExercises: [...data.extraExercises, row] },
      [["execution_extra_exercises", "upsert", { ...row }]],
    );
    setAddExtraOpen(false);
    setAddExtraQuery("");
    setMessage(`${exercise.name} adicionado como extra no fim do dia.`);
    // Abre direto o registro do extra: é para treinar agora.
    scrollBeforeModal.current = window.scrollY;
    savedInEditor.current = false;
    suppressEditorFocus.current = false;
    setEditing([row.id]);
  };

  const removeExtraExercise = (item: Item) => {
    const record = recordOf(item.id);
    const name = exerciseById.get(item.exercise_id)?.name ?? "exercício";
    if (record && !window.confirm(
      `Remover o exercício extra ${name}? O registro dele também sai.`)) {
      return;
    }
    mutate(
      {
        ...data,
        extraExercises: data.extraExercises.filter((x) => x.id !== item.id),
        records: data.records.filter((r) => r.extra_exercise_id !== item.id),
      },
      // Um delete só: o banco leva o registro junto (cascade) e a
      // auditoria registra a remoção do extra.
      [["execution_extra_exercises", "delete", { id: item.id }]],
    );
    setMessage(`Exercício extra ${name} removido.`);
  };

  // Escolha/troca de técnica do extra grava na hora (fila offline
  // como o resto): fechar a folha sem salvar o registro não perde
  // a técnica, e o card já mostra ⚠️ e a etiqueta.
  const updateExtraTechniques = (extraId: string, techniques: DoneTechnique[]) => {
    const current = dataRef.current;
    const row = current.extraExercises.find((x) => x.id === extraId);
    if (!row) return;
    const next = { ...row, techniques };
    mutate(
      {
        ...current,
        extraExercises: current.extraExercises.map(
          (x) => x.id === extraId ? next : x),
      },
      [["execution_extra_exercises", "upsert", { ...next }]],
    );
  };

  // ---- progresso do dia ----
  // Concluído é done/skipped; registro em andamento (salvo sem
  // concluir) não conta no progresso nem avança o exercício atual.
  const doneCount = dayItems.filter((i) => {
    const r = recordOf(i.id);
    return r !== null && isRecordConcluded(r.status);
  }).length;
  const daySets = dayRecords.reduce((acc, r) => acc + countedSets(r.sets), 0);
  const dayVolume = historyVolume(
    historyRecords.filter((r) => dayRecords.some((d) => d.id === r.id)));
  const summary = execution ? weekSummary(coreDays,
    data.weeks.filter((w) => w.plan_id === execution.plan_id).length) : null;
  const focusLabel = dayFocusLabel(planDay?.focus,
    dayItems.map((i) => exerciseById.get(i.exercise_id)?.muscle_group));
  const currentItemId = dayItems.find((i) => {
    const r = recordOf(i.id);
    return r === null || !isRecordConcluded(r.status);
  })?.id ?? null;

  // Rola até o card "Agora" nas chegadas e ao voltar da folha
  // salva. Espera dados, dia selecionado, folha e celebração
  // fecharem; depois consome o pedido uma vez só, para leitura e
  // atualização de dados não puxarem a tela de novo. O aviso
  // transitório de sincronização pode sumir logo depois e deslocar
  // os cards: realinha uma vez ao assentar, salvo se a pessoa
  // tocar/rolar antes (aí quem manda é ela).
  useEffect(() => {
    if (!focusRequest || loading || editing || celebration || effortPrompt) return;
    if (focusRequest.trigger === "arrival" && !arrivalReady) return;
    if (handledFocusNonce.current === focusRequest.nonce) return;
    const target = trainingFocusTarget(
      focusRequest.trigger, execDay?.status ?? null, currentItemId);
    if (!target) {
      handledFocusNonce.current = focusRequest.nonce;
      setFocusRequest(null);
      return;
    }
    const card = target.kind === "current"
      ? trainingRootRef.current?.querySelector<HTMLElement>(
        `[data-current-exercise="${target.itemId}"]`)
      : null;
    if (target.kind === "current" && !card) return;
    handledFocusNonce.current = focusRequest.nonce;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
    const offset = () => {
      const header = document.querySelector<HTMLElement>(".app-header");
      const banner = document.querySelector<HTMLElement>(
        ".notification-banner");
      return (header?.offsetHeight ?? 0) + (banner?.offsetHeight ?? 0) + 12;
    };
    const align = (scrollBehavior: ScrollBehavior) => {
      if (target.kind === "top") {
        window.scrollTo({ top: 0, behavior: scrollBehavior });
        return;
      }
      if (!card) return;
      const top = card.getBoundingClientRect().top + window.scrollY - offset();
      window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
    };
    const frame = requestAnimationFrame(() => align(behavior));
    let settle: number | undefined;
    const cancelSettle = () => {
      if (settle !== undefined) window.clearTimeout(settle);
      settle = undefined;
      setFocusRequest((current) =>
        current?.nonce === focusRequest.nonce ? null : current);
    };
    settle = window.setTimeout(() => {
      settle = undefined;
      if (target.kind === "top") {
        if (window.scrollY > 2) align(behavior);
      } else if (card) {
        const y = card.getBoundingClientRect().top;
        if (y < offset() - 2 || y > offset() + 80) align(behavior);
      }
      setFocusRequest((current) =>
        current?.nonce === focusRequest.nonce ? null : current);
    }, 550);
    const interactions = ["pointerdown", "wheel", "touchstart", "keydown"] as const;
    for (const name of interactions) {
      window.addEventListener(name, cancelSettle, { passive: true });
    }
    return () => {
      cancelAnimationFrame(frame);
      if (settle !== undefined) window.clearTimeout(settle);
      for (const name of interactions) {
        window.removeEventListener(name, cancelSettle);
      }
    };
  }, [focusRequest, loading, editing, celebration, effortPrompt, arrivalReady,
    execDay?.status, currentItemId, dayItems.length]);

  if (loading) return <p>Carregando treino…</p>;

  const pausedPlans = data.executions
    .filter((e) => e.status === "paused")
    .map((e) => planById.get(e.plan_id)?.name)
    .filter((name): name is string => Boolean(name));

  return (
    <div className="plans training" ref={trainingRootRef}>
      {(offline || pending > 0) && (
        <p className="hint" role="status">
          {offline ? "Sem rede: mostrando o cache do aparelho. " : ""}
          {pending > 0 ? `${pending} alteração(ões) aguardando sincronização.` : ""}
          {pending > 0 && syncError()
            ? ` Última tentativa: ${syncError()}. `
              + "Seus registros continuam guardados neste aparelho e "
              + "a sincronização tenta de novo ao voltar ao app."
            : ""}
        </p>
      )}
      {message && <p className="hint" role="status">{message}</p>}

      {!execution && (
        <>
          <h2>Nenhuma planilha em uso</h2>
          <p className="hint">
            Iniciar, pausar, retomar e trocar de planilha é na área
            Planilhas. Aqui fica só o treino da planilha em uso.
            {pausedPlans.length > 0
              ? ` Pausada(s): ${[...new Set(pausedPlans)].join(", ")}.`
              : ""}
          </p>
          <button type="button" onClick={onGoPlans}>
            Ir para Planilhas
          </button>
        </>
      )}

      {execution && (
        <>
          <h2 className="day-head-plan">
            {planById.get(execution.plan_id)?.name ?? "Treino"}
            {summary ? ` · Semana ${shownWeek} de ${summary.total}` : ""}
          </h2>
          <p className="hint">
            {execution.status === "active" ? "Planilha em uso" : "Execução concluída"}
            {" · início em "}{fmtDate(execution.started_on)}
            {currentOpenWeek ? ` · semana aberta: ${currentOpenWeek}` : " · todas as semanas fechadas"}
          </p>

          {summary && (
              <>
                <div className="row-between weeks-row">
                  <button type="button" className="weeks-toggle"
                    aria-expanded={weeksOpen} onClick={toggleWeeks}>
                    {weeksOpen ? "Ocultar semanas" : "Semanas"}
                    <span aria-hidden="true">{weeksOpen ? " ▾" : " ▸"}</span>
                  </button>
                  <ContextMenu label="Ações da semana" actions={[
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
                  ]} />
                </div>
                {weeksOpen && (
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
                )}
              </>
          )}

          <div className="day-tabs" role="tablist" aria-label="Dias da semana">
            {weekDays.map((d) => (
              <button key={d.id} type="button" role="tab"
                aria-selected={execDay?.id === d.id}
                className={execDay?.id === d.id ? "day-tab active" : "day-tab"}
                onClick={() => { setExecDayId(d.id); setEditing(null); }}>
                {DAY_SHORT[displayKey(d)]}{d.status === "completed" ? " ✓" : d.status === "skipped" ? " ⏭" : d.status === "incomplete" ? " ◐" : ""}
              </button>
            ))}
          </div>

          {execDay && (
            <section className="day-section">
              <div className="row-between">
                <h3 className="day-title">{DAY_LABELS[displayKey(execDay)].replace("-feira", "")}</h3>
                <ContextMenu label="Ações do dia" actions={[
                  ...(execDay.status === "pending" && weekUnlocked ? [
                    { label: "Trocar com outro dia…", onClick: () => setSwapWith("") },
                    { label: "Encerrar concluído", onClick: () => setCelebration(dayCelebrationFor(execDay)) },
                    { label: "Encerrar incompleto", onClick: () => { setCloseMode("incomplete"); setCloseComment(execDay.comment); } },
                    { label: "Pular dia", onClick: () => { setCloseMode("skipped"); setCloseComment(execDay.comment); } },
                  ] : []),
                  ...(execDay.status !== "pending"
                    ? [{ label: "Reabrir dia", onClick: () => reopenDay(execDay) }] : []),
                ]} />
              </div>
              <p className="hint day-focus-line">
                {focusLabel ? `${focusLabel} · ` : ""}{fmtDate(execDay.planned_date)} · {STATUS_LABEL[execDay.status]}
                {execDay.status === "completed" && execDay.rating
                  ? <>{" "}<RatingStars rating={execDay.rating} /></> : null}
                {execDay.comment ? ` · “${execDay.comment}”` : ""}
                {!weekUnlocked && execDay.status === "pending"
                  ? " · semana bloqueada: feche a atual para registrar" : ""}
                {dayIsReadOnly(execDay.status)
                  ? " · somente leitura: reabra o dia para alterar" : ""}
              </p>
              <div className="progress" aria-label="Progresso do dia">
                <div className="progress-bar"
                  style={{ width: `${dayItems.length ? (doneCount / dayItems.length) * 100 : 0}%` }} />
              </div>
              <p className="hint">
                {doneCount}/{dayItems.length} exercícios · {daySets} séries · volume {dayVolume.toLocaleString("pt-BR")} kg
              </p>

              {swapWith !== null && (
                <div className="form" role="dialog" aria-label="Trocar dias">
                  <p>Trocar <strong>{DAY_LABELS[displayKey(execDay)]} ({fmtDate(execDay.planned_date)})</strong> com:</p>
                  <select aria-label="Dia para trocar" value={swapWith}
                    onChange={(e) => setSwapWith(e.target.value)}>
                    <option value="">Escolha o outro dia…</option>
                    {weekDays.filter((d) => d.id !== execDay.id).map((d) => (
                      <option key={d.id} value={d.id}>
                        {DAY_LABELS[displayKey(d)]} ({fmtDate(d.planned_date)})
                      </option>
                    ))}
                  </select>
                  {swapWith && (() => {
                    const other = weekDays.find((d) => d.id === swapWith)!;
                    return (
                      <p className="hint">
                        Confirmar troca: {DAY_LABELS[displayKey(execDay)]} vai para {fmtDate(other.planned_date)} e{" "}
                        {DAY_LABELS[displayKey(other)]} vai para {fmtDate(execDay.planned_date)}.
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
                          data-current-exercise={isCurrent ? currentItemId ?? undefined : undefined}
                          className={[
                            "exercise-card",
                            first.group_key ? "grouped-card" : "",
                            isCurrent ? "current-card" : "",
                          ].filter(Boolean).join(" ")}
                          onClick={() => {
                            if (weekUnlocked && execDay.status === "pending") openEditor(groupItems);
                          }}>
                          {first.group_key && (
                            <p className="group-label">
                              {first.group_kind === "tri-set" ? "Tri-set" : "Bi-set"}
                              {first.group_rest_sec ? ` · descanso do conjunto ${first.group_rest_sec}s` : ""}
                              {(() => {
                                const effort = groupItems
                                  .map((i) => recordOf(i.id)?.perceived_effort)
                                  .find((v) => validScaleValue(v) !== null);
                                return effort
                                  ? <>{" · "}<EffortTag effort={effort} group /></>
                                  : null;
                              })()}
                            </p>
                          )}
                          {chunk.entries.map(({ item, index }) => {
                            const exercise = exerciseById.get(item.exercise_id);
                            const name = item.display_name || exercise?.name || "exercício";
                            const record = recordOf(item.id);
                            const techs = techsOf(item.id);
                            const canRegister = weekUnlocked && execDay.status === "pending";
                            const baseCardDisplay = resolveRecordDisplay(
                              techs, planById.get(item.plan_id)?.record_display,
                              item.record_display, name);
                            // Técnica do extra foi escolhida na hora:
                            // etiqueta e ⚠️ aparecem no card mesmo se
                            // a planilha esconde a descrição.
                            const display = item.is_extra && techs.length > 0
                              ? { ...baseCardDisplay, techniqueInfo: true }
                              : baseCardDisplay;
                            const pr = display.personalRecord
                              ? maximumFor(item.exercise_id,
                                  techs.map((t) => t.techniqueId))
                              : null;
                            return (
                              <div key={item.id} className="exercise-entry">
                                <MuscleIcon group={exercise?.muscle_group} />
                                <div className="exercise-entry-body">
                                <div className="row-between item-head">
                                  <span className="item-name">
                                    {index + 1}. {name}
                                    {item.id === currentItemId && execDay.status === "pending" && (
                                      <svg className="current-dumbbell" width="20" height="20"
                                        viewBox="0 0 24 24" fill="currentColor" role="img"
                                        aria-label="Exercício atual">
                                        <rect x="2" y="8" width="2.6" height="8" rx="1" />
                                        <rect x="5.4" y="5.5" width="2.8" height="13" rx="1" />
                                        <rect x="8.2" y="10.8" width="7.6" height="2.4" />
                                        <rect x="15.8" y="5.5" width="2.8" height="13" rx="1" />
                                        <rect x="19.4" y="8" width="2.6" height="8" rx="1" />
                                      </svg>
                                    )}
                                    {item.id === currentItemId && execDay.status === "pending" && (
                                      <span className="now-badge">Agora</span>
                                    )}
                                    {record?.status === "done" ? " ✓" : record?.status === "skipped" ? " ⏭ pulado" : record?.status === "in_progress" ? " · em andamento" : ""}
                                    {item.is_extra && (
                                      <span className="extra-badge">extra</span>
                                    )}
                                  </span>
                                  <span className="item-actions" onClick={(e) => e.stopPropagation()}>
                                    {canRegister && <span className="card-chevron" aria-hidden="true">›</span>}
                                    <ContextMenu label={`Ações de ${name}`} actions={[
                                      {
                                        label: "Histórico",
                                        onClick: () => setHistoryExercise({
                                          id: item.exercise_id, name,
                                        }),
                                      },
                                      ...(canRegister && (!record || record.status === "in_progress") ? [{
                                        label: "Pular exercício",
                                        onClick: () => saveRecord(item, {
                                          status: "skipped", techniques: [], sets: [], comment: "",
                                        }, true),
                                      }] : []),
                                      ...(item.is_extra && canRegister ? [{
                                        label: "Remover exercício extra", danger: true,
                                        onClick: () => removeExtraExercise(item),
                                      }] : []),
                                      // Dia encerrado é somente leitura:
                                      // apagar registro exige Reabrir dia.
                                      ...(record && execDay.status === "pending" ? [{
                                        label: "Apagar registro", danger: true,
                                        onClick: () => {
                                          if (window.confirm("Apagar o registro deste exercício?")) {
                                            mutate(
                                              {
                                                ...data,
                                                records: data.records.filter((r) => r.id !== record.id),
                                              },
                                              [["execution_records", "delete", { id: record.id }]],
                                            );
                                            setMessage("Registro apagado.");
                                          }
                                        },
                                      }] : []),
                                    ]} />
                                  </span>
                                </div>
                                <span className="hint">
                                  {prescriptionLabel({
                                    sets: item.sets, repsLabel: item.reps_label,
                                    restMin: item.rest_min, restMax: item.rest_max,
                                  })}
                                  {item.variation ? ` · ${item.variation}` : ""}
                                  {pr !== null ? ` · máxima ${pr.metric.label}` : ""}
                                </span>
                                {display.techniqueInfo && techs.map((t) => (
                                  <TechniqueInfo key={t.techniqueId} name={t.name}
                                    tag={techniqueTagLabel(t)}
                                    description={techniqueById.get(t.techniqueId)?.description ?? null} />
                                ))}
                                {/* Botão Vídeo no card (mock aprovado):
                                    sempre que há vídeo; a configuração
                                    da tela clean vale na folha. */}
                                {exercise
                                  && availableVideoSources(
                                    videosFromRow(exercise as unknown as Record<string, unknown>),
                                  ).length > 0 && (
                                  <span onClick={(e) => e.stopPropagation()}>
                                    <VideoButton
                                      videos={videosFromRow(
                                        exercise as unknown as Record<string, unknown>)}
                                      title={name} />
                                  </span>
                                )}
                                {(record?.status === "done" || record?.status === "in_progress") && (
                                  <span className="hint">
                                    {(() => {
                                      const totalNormal = record.sets.filter((x) => x.kind === "normal").length;
                                      const kinds = record.sets.map((x) => x.kind);
                                      return record.sets.map((set, setIndex) => {
                                        const warn = display.techniqueInfo
                                          && techs.some((t) => techniqueAppliesToRow(
                                            t, set.kind, seriesNumberForRow(kinds, setIndex), totalNormal));
                                        return `${warn ? "⚠️ " : ""}${set.kind === "warmup" ? "aq. " : set.kind === "other_side" ? "outro lado " : set.kind === "extra" ? "extra " : ""}${set.reps ?? "-"}${set.loadKg !== null ? `×${set.loadKg}kg` : ""}${set.drops.map((d) => ` → ${d.reps ?? "-"}×${d.loadKg ?? "-"}kg${d.pauseSec ? ` (pausa ${d.pauseSec}s)` : ""}`).join("")}`;
                                      }).join(" · ");
                                    })()}
                                    {record.comment ? ` · “${record.comment}”` : ""}
                                    {!item.group_key && record.perceived_effort
                                      ? <>{" · "}<EffortTag effort={record.perceived_effort} /></>
                                      : null}
                                  </span>
                                )}
                                </div>
                              </div>
                            );
                          })}
                        </li>
                      );
                    })}
                  </ol>
                );
              })()}

              {canAddExtra && (
                <div className="add-extra">
                  {!addExtraOpen ? (
                    <button type="button" className="ghost add-extra-button"
                      onClick={() => setAddExtraOpen(true)}>
                      + Adicionar exercício
                    </button>
                  ) : (
                    <div className="form" role="dialog"
                      aria-label="Adicionar exercício ao dia">
                      <label>Buscar no catálogo
                        <input className="search" autoFocus
                          value={addExtraQuery}
                          onChange={(e) => setAddExtraQuery(e.target.value)}
                          placeholder="Nome ou grupo muscular…"
                          aria-label="Buscar exercício extra" />
                      </label>
                      <ul className="items add-extra-results">
                        {data.exercises
                          .filter((exercise) => !exercise.archived)
                          .filter((exercise) => {
                            const q = normalizeText(addExtraQuery.trim());
                            return q === ""
                              || normalizeText(exercise.name).includes(q)
                              || normalizeText(exercise.muscle_group).includes(q);
                          })
                          .slice(0, 30)
                          .map((exercise) => (
                            <li key={exercise.id}>
                              <button type="button" className="ghost add-extra-option item-with-icon"
                                onClick={() => addExtraExercise(exercise)}>
                                <MuscleIcon group={exercise.muscle_group} small />
                                <span className="item-text">
                                  <span className="item-name">{exercise.name}</span>
                                </span>
                              </button>
                            </li>
                          ))}
                      </ul>
                      <button type="button" className="ghost"
                        onClick={() => { setAddExtraOpen(false); setAddExtraQuery(""); }}>
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              )}

              {dayOwn.length > 0 && (
                <ul className="items">
                  {dayOwn.map((own) => (
                    <li key={own.id} className="own-item row-between">
                      <span>{own.kind === "aerobico" ? "🏃" : "🧘"} {own.name}
                        {own.minutes ? ` · ${own.minutes} min` : ""}{own.done ? " ✓ feito" : ""}</span>
                      <button type="button" className="ghost"
                        disabled={!weekUnlocked || execDay.status !== "pending"}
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
              <DayComment key={`${execDay.id}-${execDay.status}`}
                initial={execDay.comment}
                readOnly={dayIsReadOnly(execDay.status)}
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
        </>
      )}

      {editing && execDay && (() => {
        const groupItems = dayItems.filter((i) => editing.includes(i.id));
        if (groupItems.length === 0) return null;
        const title = groupItems
          .map((i) => i.display_name || exerciseById.get(i.exercise_id)?.name || "exercício")
          .join(" + ");
        return (
          <div className="modal-overlay" onClick={() => editorRequestClose.current ? editorRequestClose.current() : closeEditor()}>
            <section className="modal-sheet" role="dialog" aria-modal="true"
              aria-label={`Registrar ${title}`}
              onClick={(e) => e.stopPropagation()}>
              <div className="row-between modal-head">
                <h3>{title}</h3>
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
                historyData={historyData}
                planDisplay={execution ? planById.get(execution.plan_id)?.record_display ?? null : null}
                onExtraTechniquesChange={updateExtraTechniques}
                onCancel={closeEditor}
                onRegisterClose={(fn) => { editorRequestClose.current = fn; }}
                onSave={(itemId, payload) => {
                  const target = dayItems.find((i) => i.id === itemId)!;
                  saveRecord(target, payload);
                }}
                onSaveAll={(entries) => saveRecords(entries.map(({ itemId, payload }) => ({
                  item: dayItems.find((i) => i.id === itemId)!, payload,
                })), true)}
                onCloseWithEffort={() => {
                  closeEditor();
                  openEffortPrompt(groupItems);
                }}
                onDone={closeEditor}
              />
            </section>
          </div>
        );
      })()}

      {historyExercise && (
        <div className="modal-overlay" onClick={() => setHistoryExercise(null)}>
          <section className="modal-sheet" role="dialog" aria-modal="true"
            aria-label={`Histórico de ${historyExercise.name}`}
            onClick={(e) => e.stopPropagation()}>
            <div className="row-between modal-head">
              <h3>{historyExercise.name}</h3>
              <button type="button" className="icon-button"
                aria-label="Fechar histórico"
                onClick={() => setHistoryExercise(null)}>✕</button>
            </div>
            <ExerciseHistory exerciseId={historyExercise.id}
              exerciseName={historyExercise.name} data={historyData}
              onReset={(row) => mutate(
                {
                  ...data,
                  resets: [...data.resets.filter((r) => r.id !== row.id), row],
                },
                [["personal_record_resets", "upsert", { ...row }]],
              )} />
          </section>
        </div>
      )}

      {effortPrompt && (
        <EffortModal
          prompt={effortPrompt}
          onSave={(effort, comments) => resolveEffort(effort, comments)}
          onSkip={() => resolveEffort(null, null)}
        />
      )}

      {celebration && (
        <CelebrationModal
          celebration={celebration}
          onConcludeDay={(rating, comment) => {
            const day = data.execDays.find((d) => d.id === celebration.dayId);
            if (day) concludeDay(day, comment, rating);
          }}
          onContinue={(rating, comment) => {
            if (celebration.kind === "day") {
              saveDayDraft(celebration.dayId, rating, comment);
            }
            // Dia: continua aberto (ainda não fechou). Semana: reabre
            // o dia que fechou a semana, para extra/aeróbico.
            if (celebration.kind === "week") {
              const day = data.execDays.find((d) => d.id === celebration.dayId);
              if (day) reopenDay(day);
            } else {
              setMessage("Dia aberto para extra ou aeróbico. "
                + "Conclua pelo menu do dia ou ao salvar de novo.");
            }
            setCelebration(null);
          }}
          onNextWeek={() => {
            if (celebration.kind !== "week") return;
            const nextWeek = celebration.weekNumber + 1;
            const firstPending = execDays.find((d) =>
              d.week_number === nextWeek && d.status === "pending");
            setWeekNumber(nextWeek);
            setExecDayId(firstPending?.id ?? null);
            setCelebration(null);
            window.scrollTo({ top: 0 });
          }}
          onGoPlans={() => { setCelebration(null); onGoPlans?.(); }}
          onGoHistory={() => { setCelebration(null); onGoHistory?.(); }}
          onDismiss={(rating, comment) => {
            // Tocar fora/Esc no dia = continuar treinando (nada fecha
            // sem escolha); semana/planilha já fecharam, só dispensa.
            if (celebration.kind === "day") {
              saveDayDraft(celebration.dayId, rating, comment);
              setMessage("Dia aberto para extra ou aeróbico. "
                + "Conclua pelo menu do dia ou ao salvar de novo.");
            }
            setCelebration(null);
          }}
        />
      )}

    </div>
  );

  function saveRecord(item: Item, payload: EditorPayload, promptEffort = false) {
    saveRecords([{ item, payload }], promptEffort);
  }

  // Abre o modal de esforço para um conjunto já gravado e concluído
  // (fechar a folha depois de salvar individual, por exemplo).
  function openEffortPrompt(groupItems: Item[]) {
    if (!execDay) return;
    const current = dataRef.current;
    const recordFor = (item: Item) => current.records.find((r) =>
      r.execution_day_id === execDay.id
      && (r.plan_item_id === item.id || r.extra_exercise_id === item.id)) ?? null;
    const statuses = groupItems.map((i) => recordFor(i)?.status ?? null);
    if (!shouldPromptEffort({
      groupStatuses: statuses,
      savedStatuses: statuses.filter((st): st is RecordStatus => st !== null),
    })) return;
    effortPendingRef.current = true;
    setEffortPrompt({
      dayId: execDay.id,
      groupKind: groupItems[0].group_kind,
      groupKey: effortGroupKey(execDay.id, groupItems[0].group_key),
      initialEffort: groupItems
        .map((i) => recordFor(i)?.perceived_effort)
        .find((v) => validScaleValue(v) !== null) ?? null,
      entries: groupItems.map((item) => ({
        itemId: item.id,
        name: item.display_name
          || exerciseById.get(item.exercise_id)?.name || "exercício",
        comment: recordFor(item)?.comment ?? "",
      })),
    });
  }

  // Salvar esforço grava esforço + comentários nos mesmos registros;
  // Pular não mexe em nada (comentário existente fica). Depois, a
  // celebração do dia que esperava entra.
  function resolveEffort(
    effort: EffortLevel | null,
    comments: Record<string, string> | null,
  ) {
    const prompt = effortPrompt;
    setEffortPrompt(null);
    effortPendingRef.current = false;
    if (prompt && effort !== null && comments) {
      const current = dataRef.current;
      const updated = current.records.map((r) => {
        if (r.execution_day_id !== prompt.dayId) return r;
        const itemId = r.plan_item_id ?? r.extra_exercise_id ?? "";
        if (!(itemId in comments)) return r;
        return {
          ...r, perceived_effort: effort,
          effort_group_key: prompt.groupKey,
          comment: comments[itemId],
          updated_at: new Date().toISOString(),
        };
      });
      const changed = updated.filter((r) =>
        current.records.find((x) => x.id === r.id) !== r);
      mutate(
        { ...current, records: updated },
        changed.map((row) =>
          ["execution_records", "upsert", { ...row }] as [string, "upsert", Record<string, unknown>]),
      );
    }
    if (pendingCelebration.current) {
      setCelebration(pendingCelebration.current);
      pendingCelebration.current = null;
    }
  }

  function saveRecords(
    entries: { item: Item; payload: EditorPayload }[],
    promptEffort = false,
  ) {
    if (!execDay || entries.length === 0) return;
    if (editing) savedInEditor.current = true;
    const rows: RecordRow[] = entries.map(({ item, payload }) => {
      const existing = recordOf(item.id);
      return {
        id: existing?.id ?? crypto.randomUUID(),
        owner_id: data.ownerId, execution_day_id: execDay.id,
        plan_item_id: item.is_extra ? null : item.id,
        extra_exercise_id: item.is_extra ? item.id : null,
        exercise_id: item.exercise_id,
        status: payload.status, techniques: payload.techniques,
        sets: payload.sets, comment: payload.comment,
        recorded_on: todayIso(), updated_at: new Date().toISOString(),
        // Esforço já gravado sobrevive a regravar concluído (o modal
        // volta preenchido); desfazer a conclusão limpa o esforço.
        perceived_effort: payload.status === "done"
          ? existing?.perceived_effort ?? null : null,
        effort_group_key: payload.status === "done"
          ? existing?.effort_group_key ?? null : null,
      };
    });
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const records = [
      ...data.records.map((r) => rowById.get(r.id) ?? r),
      ...rows.filter((r) => !data.records.some((x) => x.id === r.id)),
    ];
    // Todos os exercícios encerrados: os registros já estão salvos
    // e o modal de celebração pede a confirmação do dia (29/12/2026).
    // O dia só fecha no "Concluir treino"; "Continuar treinando"
    // mantém aberto para extra/aeróbico, sem cair no dia seguinte.
    const autoComplete = dayAutoCompletes(
      execDay.status, dayItems.map((i) => i.id),
      records.filter((r) => r.execution_day_id === execDay.id)
        .map((r) => ({
          planItemId: r.plan_item_id ?? r.extra_exercise_id ?? "",
          status: r.status,
        })));
    // Extra salvo leva a técnica junto na linha dele, para card e
    // folha reabrirem na mesma combinação do registro.
    const extraUpdates: ExtraExercise[] = entries
      .filter(({ item }) => item.is_extra)
      .flatMap(({ item, payload }) => {
        const row = data.extraExercises.find((x) => x.id === item.id);
        return row ? [{ ...row, techniques: payload.techniques }] : [];
      });
    mutate(
      {
        ...data, records,
        extraExercises: data.extraExercises.map((x) =>
          extraUpdates.find((u) => u.id === x.id) ?? x),
      },
      // Extra antes do registro dele: o registro aponta para o
      // extra (FK) e o servidor recusa se o extra ainda não subiu.
      [
        ...extraUpdates.map((row) =>
          ["execution_extra_exercises", "upsert", { ...row }] as [string, "upsert", Record<string, unknown>]),
        ...rows.map((row) =>
          ["execution_records", "upsert", { ...row }] as [string, "upsert", Record<string, unknown>]),
      ]);
    // Esforço percebido: concluir o exercício/conjunto pelos
    // caminhos de fechar (Concluir registro, salvar e fechar, pular
    // o último do conjunto) abre o modal. Salvar individual dentro
    // da folha não abre — abre ao fechar, se concluiu.
    let effortOpened = false;
    if (promptEffort) {
      const first = entries[0].item;
      const groupItems = first.group_key
        ? dayItems.filter((i) => i.group_key === first.group_key)
        : [first];
      const recordAfter = (item: Item) => records.find((r) =>
        r.execution_day_id === execDay.id
        && (r.plan_item_id === item.id || r.extra_exercise_id === item.id)) ?? null;
      if (shouldPromptEffort({
        groupStatuses: groupItems.map((i) => recordAfter(i)?.status ?? null),
        savedStatuses: entries.map((e) => e.payload.status),
      })) {
        effortOpened = true;
        effortPendingRef.current = true;
        setEffortPrompt({
          dayId: execDay.id,
          groupKind: first.group_kind,
          groupKey: effortGroupKey(execDay.id, first.group_key),
          initialEffort: groupItems
            .map((i) => recordAfter(i)?.perceived_effort)
            .find((v) => validScaleValue(v) !== null) ?? null,
          entries: groupItems.map((item) => ({
            itemId: item.id,
            name: item.display_name
              || exerciseById.get(item.exercise_id)?.name || "exercício",
            comment: recordAfter(item)?.comment ?? "",
          })),
        });
      }
    }
    if (!autoComplete) return;
    // Fixa semana/dia na tela: sem isso a semana aberta avança e o
    // dia some debaixo do modal.
    setWeekNumber(execDay.week_number);
    setExecDayId(execDay.id);
    const dayRows = records.filter((r) => r.execution_day_id === execDay.id);
    const doneRows = dayRows.filter((r) => r.status === "done");
    if (doneRows.length === 0) {
      // Tudo pulado: fecha sem comemorar.
      const closedDay: ExecDay = {
        ...execDay, status: "completed", closed_at: new Date().toISOString(),
      };
      const nextDays = data.execDays.map((d) =>
        d.id === closedDay.id ? closedDay : d);
      const finished = isExecutionFinished(nextDays
        .filter((d) => d.execution_id === execution?.id)
        .map((d) => ({
          id: d.id, weekNumber: d.week_number, dayKey: d.day_key,
          plannedDate: d.planned_date, status: d.status,
        })));
      const executions = finished && execution
        && execution.status !== "completed"
        ? data.executions.map((e) => e.id === execution.id
          ? { ...e, status: "completed" as ExecutionStatus, updated_at: new Date().toISOString() } : e)
        : data.executions;
      mutate(
        {
          ...data, records, execDays: nextDays, executions,
          extraExercises: data.extraExercises.map((x) =>
            extraUpdates.find((u) => u.id === x.id) ?? x),
        },
        [
          ["execution_days", "upsert", { ...closedDay }],
          ...executions
            .filter((e) => data.executions.find((x) => x.id === e.id)?.status !== e.status)
            .map((e) => ["executions", "upsert", { ...e }] as [string, "upsert", Record<string, unknown>]),
        ],
      );
      if (finished) setFinishedExecId(execution?.id ?? null);
      setMessage("Todos os exercícios pulados: dia encerrado.");
      return;
    }
    const dayCelebration: Celebration = {
      kind: "day", dayId: execDay.id,
      exercises: doneRows.length,
      sets: doneRows.reduce((acc, r) => acc + countedSets(r.sets), 0),
      reps: doneRows.reduce((acc, r) => acc + setsReps(r.sets), 0),
      volume: recordsVolume(doneRows),
      rating: execDay.rating ?? null, comment: execDay.comment,
    };
    // Esforço primeiro, modal do dia depois (último exercício).
    if (editing || effortOpened) pendingCelebration.current = dayCelebration;
    else setCelebration(dayCelebration);
    setMessage(null);
  }
}

/**
 * Modal de esforço percebido (30/12/2026, mock v3 aprovado): escala
 * de 1 a 5 com rostos monocromáticos e botões grandes, comentário
 * no mesmo campo do exercício (um por exercício no bi/tri-set).
 * Não é obrigatório: Pular conclui sem esforço e sem apagar
 * comentário. Sem tocar fora para dispensar — a saída é Pular ou
 * Salvar esforço.
 */
function EffortModal({ prompt, onSave, onSkip }: {
  prompt: EffortPrompt;
  onSave: (effort: EffortLevel, comments: Record<string, string>) => void;
  onSkip: () => void;
}) {
  const [effort, setEffort] = useState<EffortLevel | null>(
    validScaleValue(prompt.initialEffort));
  const [comments, setComments] = useState<Record<string, string>>(
    Object.fromEntries(prompt.entries.map((e) => [e.itemId, e.comment])));
  const group = prompt.entries.length > 1;
  const groupLabel = prompt.groupKind === "tri-set" ? "tri-set" : "bi-set";
  return createPortal(
    <div className="celebration-overlay effort-overlay">
      <section className="celebration-sheet effort-sheet" role="dialog"
        aria-modal="true" aria-label="Esforço percebido">
        <h3>Esforço percebido</h3>
        <p>
          De 1 a 5, como foi {group
            ? `o ${groupLabel} inteiro`
            : prompt.entries[0].name}?
        </p>
        <div className="effort-face-big" aria-hidden="true">
          <EffortFace level={effort ?? 3} />
        </div>
        <div className="effort-value" aria-live="polite">
          {effort ? <>{effort} · {EFFORT_LABELS[effort]}</> : "Toque em um número"}
        </div>
        <div className="effort-scale" role="group" aria-label="Esforço de 1 a 5">
          {([1, 2, 3, 4, 5] as EffortLevel[]).map((level) => (
            <button key={level} type="button"
              className={effort === level ? "effort-option on" : "effort-option"}
              aria-pressed={effort === level}
              aria-label={`${level} · ${EFFORT_LABELS[level]}`}
              onClick={() => setEffort(level)}>
              {level}
            </button>
          ))}
        </div>
        <div className="effort-ends" aria-hidden="true">
          <span>1 · Tranquilo</span><span>5 · Morte</span>
        </div>
        {prompt.entries.map((entry) => (
          <label key={entry.itemId} className="effort-comment">
            {group ? `Comentário · ${entry.name}` : "Comentário"}
            <textarea rows={2} value={comments[entry.itemId] ?? ""}
              placeholder="Opcional"
              onChange={(e) => setComments({
                ...comments, [entry.itemId]: e.target.value,
              })} />
          </label>
        ))}
        <div className="effort-actions">
          <button type="button" className="ghost" onClick={onSkip}>
            Pular
          </button>
          <button type="button" disabled={effort === null}
            onClick={() => { if (effort) onSave(effort, comments); }}>
            Salvar esforço
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

/**
 * Modal de celebração (29/12/2026): sobe por baixo, selo verde ✓ e
 * resumo curto; cresce com o feito sem ficar bobo. Na planilha, o
 * confete cai na tela toda, por cima do modal (CSS respeita
 * prefers-reduced-motion: sem confete, sem animação).
 */
function CelebrationModal({ celebration, onConcludeDay, onContinue,
  onNextWeek, onGoPlans, onGoHistory, onDismiss }: {
  celebration: Celebration;
  onConcludeDay: (rating: number | null, comment: string) => void;
  onContinue: (rating: number | null, comment: string) => void;
  onNextWeek: () => void;
  onGoPlans: () => void;
  onGoHistory: () => void;
  onDismiss: (rating: number | null, comment: string) => void;
}) {
  // Avaliação do treino (30/12/2026): 5 estrelas, padrão em branco
  // (ou a já guardada no dia), obrigatória para concluir. O
  // comentário do dia é o último campo antes dos botões, no mesmo
  // campo de sempre.
  const [rating, setRating] = useState<number | null>(
    celebration.kind === "day" ? celebration.rating : null);
  const [comment, setComment] = useState(
    celebration.kind === "day" ? celebration.comment : "");
  const [ratingError, setRatingError] = useState(false);
  const [shake, setShake] = useState(false);
  const dismiss = () => onDismiss(rating, comment);
  useEffect(() => {
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rating, comment]);

  const fmt = (value: number) =>
    value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const stat = (value: string, label: string) => (
    <div className="celebration-stat"><strong>{value}</strong><span>{label}</span></div>
  );

  return createPortal(
    <>
      {celebration.kind === "plan" && (
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 36 }, (_, i) => (
            <i key={i} style={{
              left: `${(i * 37) % 100}%`,
              animationDelay: `${(i % 9) * 0.12}s`,
              animationDuration: `${2.4 + (i % 5) * 0.25}s`,
            }} />
          ))}
        </div>
      )}
      <div className="celebration-overlay celebration-centered" onClick={dismiss}>
        <section className={shake
          ? "celebration-sheet celebration-shake" : "celebration-sheet"}
          role="dialog" aria-modal="true"
          aria-label={celebration.kind === "day" ? "Treino concluído"
            : celebration.kind === "week"
              ? `Semana ${celebration.weekNumber} concluída`
              : `${celebration.planName} concluída`}
          onClick={(e) => e.stopPropagation()}>
          <div className="celebration-seal" aria-hidden="true">✓</div>
          {celebration.kind === "day" && (
            <>
              <h3>Treino concluído</h3>
              <p>Todos os exercícios do dia feitos. Bom trabalho!</p>
              <div className="celebration-stats">
                {stat(String(celebration.exercises), "exercícios")}
                {stat(String(celebration.sets), "séries")}
                {stat(fmt(celebration.reps), "reps")}
                {stat(`${fmt(celebration.volume)} kg`, "volume")}
              </div>
              <div className={ratingError
                ? "day-rating day-rating-error" : "day-rating"}>
                <h4>Como foi o treino?</h4>
                <p>Avaliação obrigatória para concluir</p>
                <div className="day-stars" role="group"
                  aria-label="Avaliação do treino, de 1 a 5 estrelas">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button key={star} type="button"
                      className={rating !== null && rating >= star
                        ? "day-star on" : "day-star"}
                      aria-pressed={rating === star}
                      aria-label={`${star} estrela${star > 1 ? "s" : ""}`}
                      onClick={() => { setRating(star); setRatingError(false); }}>
                      ★
                    </button>
                  ))}
                </div>
                {ratingError && (
                  <p className="day-rating-msg" role="alert">
                    Avalie o treino para concluir: toque em uma estrela.
                  </p>
                )}
              </div>
              <label className="day-comment-field">
                Comentário do dia
                <textarea rows={2} value={comment}
                  placeholder="Como foi o treino de hoje?"
                  onChange={(e) => setComment(e.target.value)} />
              </label>
              <button type="button" onClick={() => {
                if (rating === null) {
                  setRatingError(true);
                  setShake(true);
                  window.setTimeout(() => setShake(false), 350);
                  return;
                }
                onConcludeDay(rating, comment);
              }}>
                Concluir treino
              </button>
              <button type="button" className="ghost"
                onClick={() => onContinue(rating, comment)}>
                Continuar treinando
              </button>
            </>
          )}
          {celebration.kind === "week" && (
            <>
              <h3>Semana {celebration.weekNumber} concluída</h3>
              <p>
                {celebration.days.filter((d) => d.status === "completed").length}
                /{celebration.days.length} dias concluídos.
                A semana seguinte já está liberada.
              </p>
              <div className="celebration-week" aria-hidden="true">
                {celebration.days.map((d, i) => (
                  <span key={i} className={d.status === "completed"
                    ? "celebration-week-day done" : "celebration-week-day"}>
                    {DAY_SHORT[d.dayKey]}
                    {d.status === "completed" ? " ✓"
                      : d.status === "skipped" ? " ⏭"
                      : d.status === "incomplete" ? " ◐" : ""}
                  </span>
                ))}
              </div>
              <div className="celebration-stats">
                {stat(`${celebration.days.filter((d) => d.status !== "pending").length}/${celebration.days.length}`, "dias fechados")}
                {stat(`${fmt(celebration.volume)} kg`, "volume da semana")}
                {celebration.averageRating !== null
                  && stat(`${fmt(celebration.averageRating)} ★`,
                    "avaliação média")}
              </div>
              <button type="button" autoFocus onClick={onNextWeek}>
                Ver a Semana {celebration.weekNumber + 1}
              </button>
              <button type="button" className="ghost"
                onClick={() => onContinue(null, "")}>
                Continuar treinando
              </button>
            </>
          )}
          {celebration.kind === "plan" && (
            <>
              <h3>{celebration.planName} concluída</h3>
              <p>
                {celebration.summary.closedWeeks}
                {" "}semana{celebration.summary.closedWeeks === 1 ? "" : "s"} fechadas.
                Isso é constância de verdade.
              </p>
              <div className="celebration-ringwrap">
                <svg className="celebration-ring" width="76" height="76"
                  viewBox="0 0 76 76" role="img"
                  aria-label={`${celebration.summary.percent}% da planilha concluída`}>
                  <circle cx="38" cy="38" r="32" fill="none"
                    stroke="var(--border)" strokeWidth="8" />
                  <circle cx="38" cy="38" r="32" fill="none"
                    stroke="var(--accent)" strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 32}
                    strokeDashoffset={2 * Math.PI * 32
                      * (1 - celebration.summary.percent / 100)}
                    transform="rotate(-90 38 38)" />
                  <text x="38" y="44" textAnchor="middle" fontSize="17"
                    fontWeight="800" fill="var(--text)">
                    {celebration.summary.percent}%
                  </text>
                </svg>
                <div className="celebration-ringtext">
                  <strong>
                    {celebration.summary.completedWorkouts}
                    /{celebration.summary.totalWorkouts} treinos
                  </strong>
                  <span>
                    {celebration.summary.completedWorkouts} concluídos
                    {" · "}{celebration.summary.skippedWorkouts} pulados
                    {celebration.summary.incompleteWorkouts > 0
                      ? ` · ${celebration.summary.incompleteWorkouts} incompletos`
                      : ""}
                  </span>
                  <span>
                    {celebration.summary.firstOn && celebration.summary.lastOn
                      ? `${fmtDate(celebration.summary.firstOn)} a ${fmtDate(celebration.summary.lastOn)} · `
                      : ""}
                    {celebration.summary.closedWeeks}
                    /{celebration.summary.totalWeeks} semanas
                  </span>
                </div>
              </div>
              <div className="celebration-stats celebration-stats-3">
                {stat(fmt(celebration.summary.records), "registros")}
                {stat(fmt(celebration.summary.sets), "séries")}
                {stat(fmt(celebration.summary.reps), "reps")}
              </div>
              <div className="celebration-stats celebration-stats-2">
                {stat(`${fmt(celebration.summary.volume)} kg`,
                  "volume total levantado")}
                {stat(fmt(celebration.summary.newMaximums),
                  "novas máximas no caminho")}
                {celebration.summary.averageRating !== null
                  && stat(`${fmt(celebration.summary.averageRating)} ★`,
                    "avaliação média dos treinos")}
              </div>
              <button type="button" autoFocus onClick={onGoPlans}>
                Escolher a próxima planilha
              </button>
              <button type="button" className="ghost" onClick={onGoHistory}>
                Ver meu histórico
              </button>
            </>
          )}
        </section>
      </div>
    </>,
    document.body,
  );
}

/**
 * Comentário do dia: campo sempre visível no fim da tela do treino,
 * além do comentário por exercício. Salva ao sair do campo ou no
 * botão. Dia encerrado é somente leitura (30/12/2026): vira texto,
 * e alterar exige Reabrir dia.
 */
function DayComment({ initial, readOnly, onSave }: {
  initial: string;
  readOnly?: boolean;
  onSave: (comment: string) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const dirty = draft !== initial;
  if (readOnly) {
    return initial ? (
      <p className="hint day-comment-readonly">
        Comentário do dia: “{initial}”
      </p>
    ) : null;
  }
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
function TechniqueInfo({ name, tag, description }: {
  name: string; tag: string; description: string | null;
}) {
  const [open, setOpen] = useState(false);
  const head = `⚠️ ${tag}`;
  if (!description) {
    return <span className="hint technique-tag">{head}</span>;
  }
  return (
    <span className="technique-info">
      <button type="button" className="technique-info-head"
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
  recordOf, allRecords, historyData, planDisplay, onExtraTechniquesChange,
  onCancel, onRegisterClose, onSave, onSaveAll, onDone, onCloseWithEffort }: {
  items: Item[];
  exerciseById: Map<number, Exercise>;
  techniqueById: Map<number, Technique>;
  allTechniques: Technique[];
  techsOf: (itemId: string) => PrescribedTechnique[];
  recordOf: (itemId: string) => RecordRow | null;
  allRecords: RecordRow[];
  historyData: HistoryData;
  planDisplay: RecordDisplayOverrides | null;
  onExtraTechniquesChange: (extraId: string, techniques: DoneTechnique[]) => void;
  onCancel: () => void;
  onRegisterClose: (fn: () => void) => void;
  onSave: (itemId: string, payload: EditorPayload) => void;
  onSaveAll: (entries: { itemId: string; payload: EditorPayload }[]) => void;
  onDone: () => void;
  onCloseWithEffort: () => void;
}) {
  const apis = useRef(new Map<string, ItemEditorApi>());
  const [confirmClose, setConfirmClose] = useState(false);
  // Salvar individual concluindo dentro da folha: o esforço é
  // perguntado ao fechar (salvar e fechar), não no meio da folha.
  const savedConcluded = useRef(false);

  // Fechar com registro nos campos sem salvar pergunta se quer salvar,
  // num modal sobre a tela (botão Fechar, ✕, Esc ou tocar fora chegam
  // todos aqui). Com a pergunta aberta, Esc/tocar fora cancela a
  // pergunta e volta ao registro, sem fechar nada.
  const requestClose = useCallback(() => {
    if (confirmClose) { setConfirmClose(false); return; }
    const anyDirty = items.some((item) => apis.current.get(item.id)?.dirty());
    if (anyDirty) { setConfirmClose(true); return; }
    if (savedConcluded.current) { onCloseWithEffort(); return; }
    onCancel();
  }, [items, onCancel, confirmClose, onCloseWithEffort]);
  useEffect(() => { onRegisterClose(requestClose); }, [onRegisterClose, requestClose]);

  const saveAll = (conclude: boolean) => {
    onSaveAll(items.map((item) => ({
      itemId: item.id,
      payload: apis.current.get(item.id)!.payload(conclude),
    })));
    onDone();
  };

  return (
    <div className="editor form">
      {items.map((item) => (
        <ItemEditor key={item.id} item={item}
          exercise={exerciseById.get(item.exercise_id)}
          prescribed={techsOf(item.id)}
          existing={recordOf(item.id)}
          allTechniques={allTechniques}
          techniqueById={techniqueById}
          allRecords={allRecords}
          historyData={historyData}
          planDisplay={planDisplay}
          onExtraTechniquesChange={onExtraTechniquesChange}
          registerApi={(api) => { apis.current.set(item.id, api); }}
          onSave={(payload) => {
            if (payload.status === "done") savedConcluded.current = true;
            onSave(item.id, payload);
          }} />
      ))}
      <div className="row">
        <button type="button" onClick={() => saveAll(true)}>Concluir registro</button>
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
        Salvar e fechar com série em branco mantém o registro em andamento;
        tudo preenchido conclui. “Concluir registro” salva e conclui de uma vez.
      </p>
    </div>
  );
}

function ItemEditor({ item, exercise, prescribed, existing, allTechniques,
  techniqueById, allRecords, historyData, planDisplay,
  onExtraTechniquesChange, registerApi, onSave }: {
  item: Item;
  exercise: Exercise | undefined;
  prescribed: PrescribedTechnique[];
  existing: RecordRow | null;
  allTechniques: Technique[];
  techniqueById: Map<number, Technique>;
  allRecords: RecordRow[];
  historyData: HistoryData;
  planDisplay: RecordDisplayOverrides | null;
  onExtraTechniquesChange: (extraId: string, techniques: DoneTechnique[]) => void;
  registerApi: (api: ItemEditorApi) => void;
  onSave: (payload: EditorPayload) => void;
}) {
  const [techniqueIds, setTechniqueIds] = useState<number[]>(
    existing ? existing.techniques.map((t) => t.id) : prescribed.map((t) => t.techniqueId),
  );
  // Parâmetros por técnica (Cluster no extra ajusta blocos/pausa;
  // prescrito mantém o da planilha).
  const [techniqueParams, setTechniqueParams] = useState<
    Record<number, Record<string, unknown>>>(() => Object.fromEntries([
      ...prescribed.map((t) => [t.techniqueId, t.params] as const),
      ...(existing?.techniques.map((t) => [t.id, t.params] as const) ?? []),
    ]));
  const [techNote, setTechNote] = useState<string | null>(null);
  // Técnica que monta a folha: no extra, a escolhida na hora
  // (exercício inteiro); no prescrito, a da planilha, como sempre.
  const effective: PrescribedTechnique[] = item.is_extra
    ? techniqueIds.flatMap((id) => {
        const tech = techniqueById.get(id);
        return tech ? [withTechniqueParamDefaults({
          techniqueId: id, name: tech.name, kind: tech.kind,
          scope: "exercise" as TechniqueScope, setIndex: null,
          params: techniqueParams[id] ?? tech.params ?? {},
        })] : [];
      })
    : prescribed;
  // Tela clean: só o configurado na planilha aparece. Sem "mostrar
  // tudo" — para mudar, edita o exercício na planilha. Dado já gravado
  // em campo escondido continua no estado e é preservado ao salvar.
  // Exceção combinada: técnica que pede campo próprio mostra esse
  // campo mesmo combinada com outras (No-Stop => outro lado,
  // drop-set/rest => quedas, escada, cluster).
  const fields = techniqueRecordFields(effective);
  const baseDisplay = resolveRecordDisplay(
    effective, planDisplay, item.record_display,
    item.display_name || exercise?.name || "");
  // No extra, a técnica escolhida sempre mostra descrição, vídeo,
  // ⚠️ e o botão de queda dela — foi escolha da hora, não da
  // configuração da planilha.
  const display = {
    ...baseDisplay,
    otherSide: baseDisplay.otherSide || fields.otherSide,
    ...(item.is_extra ? {
      techniqueInfo: effective.length > 0,
      techniqueVideo: true,
      drops: baseDisplay.drops || fields.drops !== null,
    } : {}),
  };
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
    return initialSets({
      prescribedSets: item.sets,
      drops: dropSpec?.count ?? 0, pauseSec: dropSpec?.pauseSec ?? 0,
      scope: dropSpec?.scope ?? null, setIndex: dropSpec?.setIndex ?? null,
      otherSide: display.otherSide,
    });
  });
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [techQuery, setTechQuery] = useState("");
  // Técnica do extra nasce recolhida (29/12/2026): a grade de tags
  // aberta poluía a folha. Recolhido mostra só a selecionada (ou
  // nenhuma); a setinha abre busca e lista para escolher/trocar.
  const [techOpen, setTechOpen] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [ladderShown, setLadderShown] = useState<Record<number, number>>({});
  const bodyweight = exercise?.modality === "peso corporal";

  // Sugestão da última vez e máxima: só registro feito, fora de dia
  // pulado, na combinação exata; a máxima respeita o reset dela.
  const comboHistory = filterByCombo(
    exerciseHistory(
      mapHistoryRecords(historyData).map((m) => m.core), item.exercise_id),
    techniqueComboKey(techniqueIds),
  );
  const lastCore = comboHistory.find((r) => r.id !== existing?.id) ?? null;
  const last = lastCore
    ? allRecords.find((r) => r.id === lastCore.id) ?? null : null;
  const pr = historyMaximum(comboHistory, latestReset(
    historyData.resets.map((r) => ({
      exerciseId: r.exercise_id, comboKey: r.technique_combo,
      resetAt: r.reset_at,
    })),
    item.exercise_id, techniqueComboKey(techniqueIds),
  ));

  const patchSet = (index: number, patch: Partial<RecordedSet>) =>
    setSets(sets.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const patchDrop = (index: number, dropIndex: number, patch: Partial<RecordedSet["drops"][number]>) =>
    setSets(sets.map((s, i) => i === index
      ? { ...s, drops: s.drops.map((d, j) => (j === dropIndex ? { ...d, ...patch } : d)) } : s));

  const doneTechniques = (
    list: PrescribedTechnique[],
    params: Record<number, Record<string, unknown>> = techniqueParams,
  ): DoneTechnique[] => list.map((t) => withTechniqueParamDefaults({
    id: t.techniqueId, name: t.name, kind: t.kind,
    params: params[t.techniqueId] ?? t.params,
  }));

  const toggleTechnique = (id: number) => {
    if (!item.is_extra) {
      setTechniqueIds(techniqueIds.includes(id)
        ? techniqueIds.filter((x) => x !== id) : [...techniqueIds, id]);
      return;
    }
    const tech = techniqueById.get(id);
    if (!tech) return;
    const candidate: PrescribedTechnique = withTechniqueParamDefaults({
      techniqueId: id, name: tech.name, kind: tech.kind,
      scope: "exercise", setIndex: null,
      params: techniqueParams[id] ?? tech.params ?? {},
    });
    const result = toggleExtraTechnique(effective, candidate);
    if (result.error) {
      setTechNote(result.error);
      return;
    }
    // Estrutura remonta na hora preservando o digitado; o que sai
    // (só estrutura em branco) é avisado.
    const keepOtherSide = resolveRecordDisplay(
      [], null, null, exercise?.name ?? "").otherSide;
    const structured = applyTechniqueStructure(
      sets, result.techniques, { keepOtherSide });
    setSets(structured.sets);
    setTechniqueIds(result.techniques.map((t) => t.techniqueId));
    setTechNote(structured.removed.length > 0
      ? `Estrutura ajustada: saiu ${structured.removed.join(" e ")}. `
        + "O que já estava digitado foi mantido."
      : null);
    onExtraTechniquesChange(item.id, doneTechniques(result.techniques));
  };

  // Parâmetro do Cluster no extra: grava junto da escolha.
  const patchClusterParam = (key: "blockReps" | "blockRestSec", value: number | null) => {
    const cluster = effective.find((t) => t.name.toLowerCase() === "cluster");
    if (!cluster || value === null || value < 1) return;
    const nextParams = {
      ...techniqueParams,
      [cluster.techniqueId]: {
        ...(techniqueParams[cluster.techniqueId] ?? cluster.params),
        [key]: value,
      },
    };
    setTechniqueParams(nextParams);
    if (item.is_extra) {
      onExtraTechniquesChange(item.id, doneTechniques(effective, nextParams));
    }
  };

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
    const status = recordSaveStatus(setsWithLadder, bodyweight, conclude);
    return {
      status,
      techniques: techniqueIds.map((id) => {
        const tech = techniqueById.get(id)!;
        const fromPrescription = prescribed.find((t) => t.techniqueId === id);
        return withTechniqueParamDefaults({ id, name: tech.name, kind: tech.kind, params: techniqueParams[id] ?? fromPrescription?.params ?? tech.params ?? {} });
      }),
      // Concluído limpa as linhas em branco; em andamento preserva
      // tudo, para reabrir do mesmo jeito.
      sets: status === "done" ? cleanSets(setsWithLadder) : setsWithLadder,
      comment,
    };
  };

  const snapshot = JSON.stringify({ sets, comment, techniqueIds, techniqueParams });
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  useEffect(() => {
    registerApi({
      payload: buildPayload,
      dirty: () => snapshot !== savedSnapshot,
    });
  });

  const save = () => {
    const payload = buildPayload(false);
    onSave(payload);
    setSavedSnapshot(snapshot);
    setSavedNote(payload.status === "done"
      ? "Salvo e concluído (tudo preenchido)."
      : "Salvo em andamento — as séries em branco ficam para depois.");
  };

  return (
    <section className="card">
      <div className="record-title">
        <MuscleIcon group={exercise?.muscle_group} small />
        <h4>{item.display_name || exercise?.name}</h4>
      </div>
      {(bodyweight || (display.personalRecord && pr !== null) || item.note) && (
        <p className="hint">
          {bodyweight ? "peso corporal (métrica por repetições)" : ""}
          {display.personalRecord && pr !== null ? ` · máxima nesta combinação: ${pr.metric.label}` : ""}
          {item.note ? ` · ${item.note}` : ""}
        </p>
      )}
      {display.techniqueInfo && effective.map((t) => (
        <TechniqueInfo key={t.techniqueId} name={t.name}
          tag={techniqueTagLabel(t)}
          description={techniqueById.get(t.techniqueId)?.description ?? null} />
      ))}
      {!display.techniqueInfo && fields.cluster && (
        <p className="hint">
          ⚠️ Cluster — blocos de {fields.cluster.blockReps} reps · {fields.cluster.blockRestSec}s entre blocos
        </p>
      )}
      <div className="chips">
        {display.exerciseVideo && exercise && (
          <VideoButton
            videos={videosFromRow(exercise as unknown as Record<string, unknown>)}
            title={item.display_name || exercise.name}
            label="▶ Vídeo do exercício" />
        )}
        {display.techniqueVideo && effective.map((t) => {
          const technique = techniqueById.get(t.techniqueId);
          if (!technique) return null;
          return (
            <VideoButton key={t.techniqueId}
              videos={videosFromRow(technique as unknown as Record<string, unknown>)}
              title={t.name}
              label={`▶ Vídeo: ${t.name}`} />
          );
        })}
      </div>
      {item.is_extra && (
        <div className="form extra-technique">
          <div className="extra-technique-head">
            <span className="extra-technique-label">Técnica</span>
            {effective.length > 0 ? (
              <span className="chips">
                {effective.map((t) => (
                  <button key={t.techniqueId} type="button" className="chip active"
                    aria-pressed="true"
                    aria-label={`Remover técnica ${t.name}`}
                    onClick={() => toggleTechnique(t.techniqueId)}>
                    ⚠️ {t.name} ✕
                  </button>
                ))}
              </span>
            ) : (
              <span className="hint">nenhuma</span>
            )}
            <button type="button" className="extra-technique-toggle"
              aria-expanded={techOpen}
              aria-label={techOpen
                ? "Recolher técnicas"
                : effective.length > 0
                  ? `Técnica: ${effective.map((t) => t.name).join(", ")}. Escolher técnicas`
                  : "Técnica: nenhuma. Escolher técnicas"}
              onClick={() => setTechOpen(!techOpen)}>
              <span aria-hidden="true">{techOpen ? "▾" : "▸"}</span>
            </button>
          </div>
          {techOpen && (
            <>
              <input className="search" placeholder="Buscar técnica"
                aria-label="Buscar técnica"
                value={techQuery} onChange={(e) => setTechQuery(e.target.value)} />
              <div className="chips">
                {allTechniques
                  .filter((t) => !t.archived && !techniqueIds.includes(t.id)
                    && normalizeText(t.name).includes(normalizeText(techQuery.trim())))
                  .slice(0, 30)
                  .map((t) => (
                    <button key={t.id} type="button" className="chip"
                      aria-pressed="false"
                      onClick={() => toggleTechnique(t.id)}>
                      {t.name}
                    </button>
                  ))}
              </div>
            </>
          )}
          {fields.cluster && (
            <div className="row">
              <label>Reps por bloco
                <input type="number" min={1} inputMode="numeric"
                  aria-label="Reps por bloco do Cluster"
                  value={fields.cluster.blockReps}
                  onChange={(e) => patchClusterParam(
                    "blockReps", numOrNull(e.target.value))} />
              </label>
              <label>Descanso entre blocos (s)
                <input type="number" min={1} inputMode="numeric"
                  aria-label="Descanso entre blocos do Cluster"
                  value={fields.cluster.blockRestSec}
                  onChange={(e) => patchClusterParam(
                    "blockRestSec", numOrNull(e.target.value))} />
              </label>
            </div>
          )}
          {techNote && <p className="missing" role="status">{techNote}</p>}
          {techOpen && (
            <p className="hint">
              Até 3 técnicas, só 1 estrutural. A estrutura do registro
              monta na hora; trocar preserva o que já foi digitado.
            </p>
          )}
        </div>
      )}
      {display.lastSuggestion && last && (
        <p className="hint">
          Última vez ({fmtDate(last.recorded_on)}):{" "}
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
        const setTechniques = display.techniqueInfo
          ? effective.filter((t) => techniqueAppliesToRow(t, set.kind, seriesNumber, normalTotal))
          : [];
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
          && effective.some((t) => t.name.toLowerCase().includes("tensão progressiva")
            && techniqueAppliesToRow(t, set.kind, seriesNumber, normalTotal))
          ? fields.ladder : null;
        const ladder = set.ladder ?? { step: 0, partial: 0 };
        const shownSteps = ladderTech
          ? Math.max(ladderShownSteps(ladderTech.prescribedStep, ladder.step),
              ladderShown[index] ?? 0)
          : 0;
        const clusterTech = fields.cluster
          && effective.some((t) => t.name.toLowerCase() === "cluster"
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
                : set.kind === "other_side" ? "↳ Outro lado" : `Série ${normalNumber}`}
              {setTechniques.length > 0 && (
                <span className="set-technique-warn" role="img"
                  aria-label={`Técnica nesta série: ${setTechniques.map((t) => t.name).join(", ")}`}
                  title={setTechniques.map((t) => t.name).join(", ")}> ⚠️</span>
              )}
            </strong>
            <input type="number" min={0} inputMode="numeric" className="set-input"
              aria-label={`Repetições da ${rowName}`}
              readOnly={ladderTech !== null}
              value={ladderTech && ladder.step > 0
                ? ladderTotal(ladder.step, ladder.partial) : set.reps ?? ""}
              onChange={(e) => patchSet(index, { reps: numOrNull(e.target.value) })} />
            {!bodyweight && (
              <input type="number" min={0} step="0.5" inputMode="decimal" className="set-input"
                aria-label={`Carga da ${rowName}`}
                value={set.loadKg ?? ""} onChange={(e) => patchSet(index, { loadKg: numOrNull(e.target.value) })} />
            )}
            {set.kind === "other_side" ? <span /> : (
              <button type="button" className="set-remove" aria-label={`Remover ${rowName}`}
                onClick={() => setSets(sets.filter((_, i) => i !== index))}>✕</button>
            )}
          </div>
          {set.drops.map((drop, dropIndex) => (
            <div key={dropIndex} className={bodyweight ? "set-row drop-row bodyweight" : "set-row drop-row"}>
              <span className="set-label hint">
                ↳ queda {dropIndex + 1}{drop.pauseSec > 0 ? ` (pausa ${drop.pauseSec}s)` : " (sem pausa)"}
              </span>
              <input type="number" min={0} inputMode="numeric" className="set-input"
                aria-label={`Repetições da queda ${dropIndex + 1} da ${rowName}`}
                value={drop.reps ?? ""}
                onChange={(e) => patchDrop(index, dropIndex, { reps: numOrNull(e.target.value) })} />
              {!bodyweight && (
                <input type="number" min={0} step="0.5" inputMode="decimal" className="set-input"
                  aria-label={`Carga da queda ${dropIndex + 1} da ${rowName}`}
                  value={drop.loadKg ?? ""}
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

      {!item.is_extra && display.editTechniques && (
      <Collapsible title={`Técnicas feitas (${techniqueIds.length})`}>
        <input className="search" placeholder="Buscar técnica" aria-label="Buscar técnica"
          value={techQuery} onChange={(e) => setTechQuery(e.target.value)} />
        <div className="chips">
          {allTechniques
            .filter((t) => !t.archived
              && t.name.toLowerCase().includes(techQuery.toLowerCase()))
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
      <button type="button" disabled={errors.length > 0} onClick={save}>
        Salvar {item.display_name || exercise?.name}
      </button>
      {savedNote && <p className="hint" role="status">{savedNote}</p>}
      {display.personalRecord && maxLoad(cleanSets(sets)) !== null && (
        <p className="hint">Maior carga deste registro: {maxLoad(cleanSets(sets))} kg</p>
      )}
    </section>
  );
}
