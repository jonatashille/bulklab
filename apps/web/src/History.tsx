import { useEffect, useMemo, useState } from "react";
import {
  chartPoints, weekdayLabel, comboLabel, comboOptions, dayFocusLabel,
  exerciseHistory, exerciseMaximumSummaries, filterByCombo,
  filterHistoryDaySummaries, historyDaySummaries, historyMaximum,
  historyPeriodSummary, historyWeekSummary, latestReset, localTodayIso,
  normalizeText, recordMetric, resolveDateRange,
  type DatePreset, type DayStatus, type HistoryRecord, type RecordReset,
  type RecordStatus, type RecordedSet,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { loadCache, queueMutation } from "./sync";
import { DateFilter } from "./ui";
import { MuscleIcon } from "./MuscleIcon";
import { EffortTag, RatingStars } from "./EffortFace";

// Bloco 4 — Histórico e máximas. A mesma tela de histórico do
// exercício abre do treino (menu do card) e da área Histórico —
// catálogo é só catálogo, sem histórico (29/12/2026); as regras
// (o que conta, combinação exata, métrica, máxima/reset, volume)
// moram no core (history.ts).

export interface HistoryPlan { id: string; name: string }
export interface HistoryPlanDay {
  id: string; plan_id: string; day_key: string; focus: string;
}
export interface HistoryItem {
  id: string; day_id: string; exercise_id: number;
  display_name: string; position: number;
}
export interface HistoryExercise {
  id: number; name: string; muscle_group: string; modality: string | null;
}
export interface HistoryExecution { id: string; plan_id: string }
export interface HistoryExecDay {
  id: string; execution_id: string; plan_day_id: string;
  week_number: number; day_key: string; planned_date: string;
  status: DayStatus; comment: string;
  rating?: number | null;
}
export interface HistoryRecordRow {
  id: string; owner_id: string; execution_day_id: string;
  plan_item_id: string | null; extra_exercise_id?: string | null; exercise_id: number; status: RecordStatus;
  techniques: { id: number; name: string; kind: string; params: Record<string, unknown> }[];
  sets: RecordedSet[]; comment: string; recorded_on: string;
  updated_at: string;
  perceived_effort?: number | null;
  effort_group_key?: string | null;
}
export interface ResetRow {
  id: string; owner_id: string; exercise_id: number;
  technique_combo: string; reset_at: string;
  created_at?: string; updated_at?: string;
}

export interface HistoryData {
  ownerId: string;
  plans: HistoryPlan[];
  planDays: HistoryPlanDay[];
  items: HistoryItem[];
  exercises: HistoryExercise[];
  executions: HistoryExecution[];
  execDays: HistoryExecDay[];
  records: HistoryRecordRow[];
  resets: ResetRow[];
}

export const EMPTY_HISTORY: HistoryData = {
  ownerId: "", plans: [], planDays: [], items: [], exercises: [],
  executions: [], execDays: [], records: [], resets: [],
};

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

/** Snapshot do treino em cache já serve de histórico offline. */
function cachedHistory(): HistoryData | null {
  const cache = loadCache<Partial<HistoryData>>();
  if (!cache || !Array.isArray(cache.records)) return null;
  return { ...EMPTY_HISTORY, ...cache, resets: cache.resets ?? [] };
}

async function loadHistoryData(): Promise<HistoryData> {
  if (!supabase) return cachedHistory() ?? EMPTY_HISTORY;
  try {
    const { data: session } = await supabase.auth.getSession();
    const [plans, planDays, items, exercises, executions, execDays, records, resets] =
      await Promise.all([
        fetchAll<HistoryPlan>("plans"), fetchAll<HistoryPlanDay>("plan_days"),
        fetchAll<HistoryItem>("plan_items"), fetchAll<HistoryExercise>("exercises"),
        fetchAll<HistoryExecution>("executions"),
        fetchAll<HistoryExecDay>("execution_days"),
        fetchAll<HistoryRecordRow>("execution_records"),
        fetchAll<ResetRow>("personal_record_resets"),
      ]);
    return {
      ownerId: session.session?.user.id ?? "",
      plans, planDays, items, exercises, executions, execDays, records, resets,
    };
  } catch {
    return cachedHistory() ?? EMPTY_HISTORY;
  }
}

function fmtDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function fmtVolume(volume: number): string {
  return `${volume.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;
}

interface Mapped {
  core: HistoryRecord;
  row: HistoryRecordRow;
  context: string;
}

export function mapHistoryRecords(data: HistoryData): Mapped[] {
  const dayById = new Map(data.execDays.map((d) => [d.id, d]));
  const executionById = new Map(data.executions.map((e) => [e.id, e]));
  const planById = new Map(data.plans.map((p) => [p.id, p]));
  const exerciseById = new Map(data.exercises.map((e) => [e.id, e]));
  return data.records.map((row) => {
    const day = dayById.get(row.execution_day_id);
    const execution = day ? executionById.get(day.execution_id) : undefined;
    const planName = execution ? planById.get(execution.plan_id)?.name : undefined;
    const exercise = exerciseById.get(row.exercise_id);
    return {
      row,
      context: [
        planName ?? "Planilha",
        day ? `Semana ${day.week_number}` : null,
        // Dia exibido é o da data planejada (troca de dias muda o
        // treino de dia, não o rótulo); só anota quando o registro
        // foi feito em dia diferente do planejado.
        day && weekdayLabel(day.planned_date) !== weekdayLabel(row.recorded_on)
          ? `treino de ${weekdayLabel(day.planned_date)}`
          : null,
      ].filter(Boolean).join(" · "),
      core: {
        id: row.id, exerciseId: row.exercise_id, status: row.status,
        dayStatus: day?.status ?? "pending",
        recordedOn: row.recorded_on, recordedAt: row.updated_at,
        techniques: row.techniques ?? [], sets: row.sets ?? [],
        comment: row.comment ?? "",
        effort: row.perceived_effort ?? null,
        effortGroupKey: row.effort_group_key ?? null,
        muscleGroup: exercise?.muscle_group ?? null,
        modality: exercise?.modality ?? null,
      },
    };
  });
}

function setLabel(set: RecordedSet, index: number, normalCount: { n: number }): string {
  const name = set.kind === "warmup" ? "Aquecimento"
    : set.kind === "other_side" ? "↳ Outro lado"
    : set.kind === "extra" ? "Extra"
    : `Série ${++normalCount.n}`;
  const ladder = set.ladder && set.ladder.step > 0
    ? ` · escada até o degrau ${set.ladder.step} + parcial ${set.ladder.partial}`
    : "";
  const main = `${set.reps ?? "-"}${set.loadKg !== null ? ` × ${set.loadKg} kg` : " reps"}`;
  const drops = set.drops.map((d) =>
    ` → ${d.reps ?? "-"}${d.loadKg !== null ? ` × ${d.loadKg} kg` : " reps"}${d.pauseSec ? ` (pausa ${d.pauseSec}s)` : ""}`,
  ).join("");
  return `${name}: ${main}${drops}${ladder}`;
}

function RecordDetail({ mapped }: { mapped: Mapped }) {
  const normalCount = { n: 0 };
  return (
    <div className="history-record-detail">
      <p className="hint">
        {fmtDate(mapped.core.recordedOn)} · {weekdayLabel(mapped.core.recordedOn)} · {mapped.context}
        {mapped.core.techniques.length > 0
          ? ` · ${comboLabel(mapped.core.techniques)}` : " · Sem técnica"}
      </p>
      <ul className="history-sets">
        {mapped.core.sets.map((set, index) => (
          <li key={index}>{setLabel(set, index, normalCount)}</li>
        ))}
      </ul>
      {mapped.core.effort ? (
        <p className="hint">
          <EffortTag effort={mapped.core.effort}
            group={Boolean(mapped.core.effortGroupKey)} />
        </p>
      ) : null}
      {mapped.core.comment && <p className="hint">“{mapped.core.comment}”</p>}
    </div>
  );
}

function EvolutionChart({ points, selectedId, onSelect }: {
  points: ReturnType<typeof chartPoints>;
  selectedId: string | null;
  onSelect: (recordId: string) => void;
}) {
  const width = 640; const height = 260;
  const pad = { left: 56, right: 18, top: 22, bottom: 38 };
  const values = points.map((p) => p.metric.value);
  const min = Math.min(...values); const max = Math.max(...values);
  const span = max - min || Math.max(1, max * 0.1);
  const low = min - span * 0.15; const high = max + span * 0.15;
  const x = (i: number) => points.length === 1
    ? (pad.left + width - pad.right) / 2
    : pad.left + (i / (points.length - 1)) * (width - pad.left - pad.right);
  const y = (v: number) => pad.top
    + (1 - (v - low) / (high - low)) * (height - pad.top - pad.bottom);
  const unit = points[points.length - 1].metric.unit;
  const ticks = [low + (high - low) * 0.08, (low + high) / 2, high - (high - low) * 0.08];
  return (
    <svg className="history-chart" viewBox={`0 0 ${width} ${height}`}
      role="img" aria-label="Gráfico de evolução do exercício">
      {ticks.map((tick, i) => (
        <g key={i}>
          <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)}
            className="history-chart-grid" />
          <text x={pad.left - 8} y={y(tick) + 4} textAnchor="end"
            className="history-chart-axis">
            {tick.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
          </text>
        </g>
      ))}
      <text x={pad.left - 8} y={14} textAnchor="end" className="history-chart-axis">
        {unit}
      </text>
      {points.length > 1 && (
        <polyline className="history-chart-line" fill="none"
          points={points.map((p, i) => `${x(i)},${y(p.metric.value)}`).join(" ")} />
      )}
      {points.map((point, i) => point.record.id === selectedId && (
        <line key={`guide-${point.record.id}`}
          className="history-chart-guide"
          x1={x(i)} x2={x(i)} y1={y(point.metric.value)} y2={height} />
      ))}
      {points.map((point, i) => (
        <g key={point.record.id}
          className={point.record.id === selectedId
            ? "history-chart-point selected" : "history-chart-point"}
          role="button" tabIndex={0}
          aria-label={`${fmtDate(point.record.recordedOn)}: ${point.metric.label}`}
          onClick={() => onSelect(point.record.id)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault(); onSelect(point.record.id);
            }
          }}>
          <circle cx={x(i)} cy={y(point.metric.value)} r={22} className="history-chart-hit" />
          <circle cx={x(i)} cy={y(point.metric.value)}
            r={point.record.id === selectedId ? 8 : 6} className="history-chart-dot" />
        </g>
      ))}
      <text x={x(0)} y={height - 12} textAnchor="middle" className="history-chart-axis">
        {fmtDate(points[0].record.recordedOn)}
      </text>
      {points.length > 1 && (
        <text x={x(points.length - 1)} y={height - 12} textAnchor="middle"
          className="history-chart-axis">
          {fmtDate(points[points.length - 1].record.recordedOn)}
        </text>
      )}
    </svg>
  );
}

export function ExerciseHistory({ exerciseId, exerciseName, data: given, onReset }: {
  exerciseId: number;
  exerciseName: string;
  /** Snapshot já em memória (treino); sem ele, busca/cache. */
  data?: HistoryData;
  /** Reset feito por quem tem o snapshot (treino); sem ele, fila direta. */
  onReset?: (row: ResetRow) => void;
}) {
  const [loaded, setLoaded] = useState<HistoryData | null>(given ?? null);
  const [combo, setCombo] = useState<string | null | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => { if (given) setLoaded(given); }, [given]);
  useEffect(() => {
    if (given) return;
    let alive = true;
    void loadHistoryData().then((data) => { if (alive) setLoaded(data); });
    return () => { alive = false; };
  }, [given]);

  const data = loaded ?? EMPTY_HISTORY;
  const mapped = useMemo(() => mapHistoryRecords(data), [data]);
  const byId = useMemo(() => new Map(mapped.map((m) => [m.core.id, m])), [mapped]);
  const history = useMemo(
    () => exerciseHistory(mapped.map((m) => m.core), exerciseId),
    [mapped, exerciseId],
  );
  const options = useMemo(() => comboOptions(history), [history]);
  // Nasce na combinação do registro mais recente; "Todas" é escolha.
  const selectedCombo = combo === undefined ? options[0]?.key ?? null : combo;
  const filtered = useMemo(
    () => filterByCombo(history, selectedCombo), [history, selectedCombo]);
  const points = useMemo(() => chartPoints(filtered), [filtered]);
  const resets: RecordReset[] = data.resets.map((r) => ({
    exerciseId: r.exercise_id, comboKey: r.technique_combo, resetAt: r.reset_at,
  }));
  const reset = selectedCombo === null
    ? null : latestReset(resets, exerciseId, selectedCombo);
  const maximum = selectedCombo === null
    ? null : historyMaximum(filtered, reset);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const mixedUnits = new Set(points.map((p) => p.metric.unit)).size > 1;

  const doReset = () => {
    if (selectedCombo === null) return;
    const label = options.find((o) => o.key === selectedCombo)?.label ?? "combinação";
    if (!window.confirm(
      `Resetar a máxima de ${exerciseName} (${label})? `
      + "O histórico continua inteiro; a máxima passa a contar só registros de agora em diante.",
    )) return;
    const existing = data.resets.find((r) =>
      r.exercise_id === exerciseId && r.technique_combo === selectedCombo);
    const now = new Date().toISOString();
    const row: ResetRow = {
      id: existing?.id ?? crypto.randomUUID(),
      owner_id: data.ownerId, exercise_id: exerciseId,
      technique_combo: selectedCombo, reset_at: now,
      created_at: existing?.created_at ?? now, updated_at: now,
    };
    if (onReset) onReset(row);
    else {
      queueMutation("personal_record_resets", "upsert", { ...row });
      setLoaded({
        ...data,
        resets: [...data.resets.filter((r) => r.id !== row.id), row],
      });
    }
    setMessage("Máxima resetada. O histórico continua inteiro.");
  };

  if (!loaded) return <p className="hint">Carregando histórico…</p>;
  if (history.length === 0) {
    return (
      <section className="history-exercise" aria-label={`Histórico de ${exerciseName}`}>
        <h3>Histórico</h3>
        <p className="hint">
          Nenhum registro feito de {exerciseName} ainda. Registro em
          andamento ou pulado não entra aqui.
        </p>
      </section>
    );
  }

  return (
    <section className="history-exercise" aria-label={`Histórico de ${exerciseName}`}>
      <h3>Histórico</h3>
      <div className="chips" role="group" aria-label="Combinação de técnicas">
        {options.map((option) => (
          <button key={option.key || "sem-tecnica"} type="button"
            className={selectedCombo === option.key ? "chip active" : "chip"}
            aria-pressed={selectedCombo === option.key}
            onClick={() => { setCombo(option.key); setSelectedId(null); }}>
            {option.label} ({option.count})
          </button>
        ))}
        <button type="button"
          className={selectedCombo === null ? "chip active" : "chip"}
          aria-pressed={selectedCombo === null}
          onClick={() => { setCombo(null); setSelectedId(null); }}>
          Todas ({history.length})
        </button>
      </div>

      {selectedCombo === null ? (
        <div className="card history-max">
          <strong>Máximas por combinação</strong>
          {options.map((option) => {
            const optionReset = latestReset(resets, exerciseId, option.key);
            const optionMax = historyMaximum(
              filterByCombo(history, option.key), optionReset);
            return (
              <button key={option.key || "sem-tecnica"} type="button"
                className="history-max-row"
                onClick={() => setCombo(option.key)}>
                <span>{option.label}</span>
                <span>{optionMax
                  ? `${optionMax.metric.label} · ${fmtDate(optionMax.record.recordedOn)}`
                  : "sem máxima desde o reset"}</span>
              </button>
            );
          })}
          <p className="hint">Escolha uma combinação para ver o gráfico dela e resetar a máxima.</p>
        </div>
      ) : (
        <div className="card history-max">
          <strong>
            {maximum
              ? `Máxima nesta combinação: ${maximum.metric.label}`
              : "Sem máxima nesta combinação desde o reset"}
          </strong>
          {maximum && (
            <p className="hint">
              {fmtDate(maximum.record.recordedOn)} · {weekdayLabel(maximum.record.recordedOn)} · {byId.get(maximum.record.id)?.context}
            </p>
          )}
          {reset && (
            <p className="hint">Reset em {fmtDate(reset.resetAt)} — só registros depois dele contam.</p>
          )}
          <button type="button" className="ghost" onClick={doReset}>
            Resetar máxima desta combinação
          </button>
        </div>
      )}
      {message && <p className="hint" role="status">{message}</p>}

      {points.length > 0 ? (
        <div className="history-chart-box">
          <EvolutionChart points={points} selectedId={selectedId}
            onSelect={setSelectedId} />
          {selected && filtered.some((r) => r.id === selected.core.id) ? (
            <div key={selected.core.id} className="history-selected"
              aria-label="Registro selecionado no gráfico">
              <div className="history-selected-head">
                <span className="history-selected-tag">
                  ● Selecionado no gráfico
                </span>
                {recordMetric(selected.core) && (
                  <strong>{recordMetric(selected.core)!.label}</strong>
                )}
              </div>
              <RecordDetail mapped={selected} />
            </div>
          ) : (
            <p className="hint history-chart-hint">
              Toque num ponto para ver o registro completo aqui.
              {mixedUnits ? " Atenção: combinações com métricas diferentes estão no mesmo gráfico." : ""}
            </p>
          )}
          {selected && mixedUnits && (
            <p className="hint history-chart-hint">
              Atenção: combinações com métricas diferentes estão no mesmo gráfico.
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="hint">Sem ponto de gráfico nesta combinação.</p>
          {selected && filtered.some((r) => r.id === selected.core.id) && (
            <div key={selected.core.id} className="history-chart-box">
              <div className="history-selected"
                aria-label="Registro selecionado">
                <div className="history-selected-head">
                  <span className="history-selected-tag">● Selecionado</span>
                  {recordMetric(selected.core) && (
                    <strong>{recordMetric(selected.core)!.label}</strong>
                  )}
                </div>
                <RecordDetail mapped={selected} />
              </div>
            </div>
          )}
        </>
      )}

      <h4 className="history-records-title">Registros</h4>

      <ul className="items history-list">
        {filtered.map((record) => {
          const entry = byId.get(record.id)!;
          const metric = recordMetric(record);
          const open = selectedId === record.id;
          return (
            <li key={record.id}>
              <button type="button" className="item" aria-expanded={open}
                onClick={() => setSelectedId(open ? null : record.id)}>
                <span className="item-name">
                  {fmtDate(record.recordedOn)} · {weekdayLabel(record.recordedOn)}{metric ? ` · ${metric.label}` : ""}
                </span>
                <span className="hint">
                  {entry.context}
                  {record.techniques.length > 0
                    ? ` · ${comboLabel(record.techniques)}` : " · Sem técnica"}
                </span>
                <span className="hint">
                  {record.sets.filter((s) => s.kind !== "warmup").length} série(s)
                  {record.comment ? ` · “${record.comment}”` : ""}
                  {record.effort ? <>{" · "}<EffortTag effort={record.effort}
                    group={Boolean(record.effortGroupKey)} /></> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type HistoryTab = "treino" | "maximas";

const HISTORY_TAB_KEY = "bulklab-history-tab";

function initialHistoryTab(): HistoryTab {
  try {
    return window.localStorage.getItem(HISTORY_TAB_KEY) === "maximas"
      ? "maximas" : "treino";
  } catch {
    return "treino";
  }
}

export default function HistoryArea() {
  const [data, setData] = useState<HistoryData | null>(null);
  const [tab, setTabState] = useState<HistoryTab>(initialHistoryTab);
  const [query, setQuery] = useState("");
  // Filtro do Histórico de Treino (29/12/2026): busca própria da aba
  // (não vaza para Máximas) combinada com o período.
  const [treinoQuery, setTreinoQuery] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [openDayId, setOpenDayId] = useState<string | null>(null);
  const [openExerciseId, setOpenExerciseId] = useState<number | null>(null);
  const [openMaximumId, setOpenMaximumId] = useState<number | null>(null);

  const setTab = (next: HistoryTab) => {
    setTabState(next);
    try {
      window.localStorage.setItem(HISTORY_TAB_KEY, next);
    } catch { /* aparelho sem armazenamento: aba vale nesta visita */ }
  };

  useEffect(() => {
    let alive = true;
    void loadHistoryData().then((loaded) => { if (alive) setData(loaded); });
    return () => { alive = false; };
  }, []);

  // Ícone da área atual tocado de novo: fecha dia/exercício abertos
  // e volta à lista da aba (a aba lembrada continua).
  useEffect(() => {
    const onHome = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== "history") return;
      setOpenDayId(null);
      setOpenExerciseId(null);
      setOpenMaximumId(null);
      setQuery("");
      setTreinoQuery("");
      setDatePreset("all");
      setCustomFrom("");
      setCustomTo("");
    };
    window.addEventListener("bulklab:area-home", onHome);
    return () => window.removeEventListener("bulklab:area-home", onHome);
  }, []);

  const mapped = useMemo(() => (data ? mapHistoryRecords(data) : []), [data]);
  const byId = useMemo(() => new Map(mapped.map((m) => [m.core.id, m])), [mapped]);

  if (!data) return <p>Carregando histórico…</p>;

  const exerciseById = new Map(data.exercises.map((e) => [e.id, e]));
  const planById = new Map(data.plans.map((p) => [p.id, p]));
  const executionById = new Map(data.executions.map((e) => [e.id, e]));
  const planDayById = new Map(data.planDays.map((d) => [d.id, d]));
  const summaries = historyDaySummaries(
    data.execDays.map((d) => ({
      ...d, executionId: d.execution_id, weekNumber: d.week_number,
      plannedDate: d.planned_date,
    })),
    (day) => mapped
      .filter((m) => m.row.execution_day_id === day.id)
      .map((m) => m.core),
  );

  const onReset = (row: ResetRow) => {
    queueMutation("personal_record_resets", "upsert", { ...row });
    setData({
      ...data,
      resets: [...data.resets.filter((r) => r.id !== row.id), row],
    });
  };

  const tabs = (
    <div className="tabs history-tabs" role="tablist" aria-label="Histórico">
      <button type="button" role="tab" aria-selected={tab === "treino"}
        className={tab === "treino" ? "tab active" : "tab"}
        onClick={() => setTab("treino")}>
        Histórico de Treino
      </button>
      <button type="button" role="tab" aria-selected={tab === "maximas"}
        className={tab === "maximas" ? "tab active" : "tab"}
        onClick={() => setTab("maximas")}>
        Histórico de Máximas
      </button>
    </div>
  );

  if (tab === "maximas") {
    const maxima = exerciseMaximumSummaries(
      mapped.map((m) => m.core),
      data.resets.map((r) => ({
        exerciseId: r.exercise_id, comboKey: r.technique_combo,
        resetAt: r.reset_at,
      })),
      data.exercises,
    );
    const visible = maxima.filter((summary) =>
      normalizeText(summary.name).includes(normalizeText(query)));
    return (
      <div className="plans history-area">
        {tabs}
        <input className="search" value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar exercício…"
          aria-label="Buscar exercício nas máximas" />
        {maxima.length === 0 ? (
          <p className="hint">
            Nenhum exercício com registro feito ainda. Quando você
            concluir exercícios no treino, as máximas aparecem aqui,
            ordenadas pelo nome do exercício.
          </p>
        ) : visible.length === 0 ? (
          <p className="hint">
            Nenhum exercício com máxima encontrado para essa busca.
          </p>
        ) : (
          <ul className="items history-maxima">
            {visible.map((summary) => {
              const exercise = exerciseById.get(summary.exerciseId);
              const open = openMaximumId === summary.exerciseId;
              return (
                <li key={summary.exerciseId} className="card history-maximum">
                  <button type="button" className="item item-with-icon" aria-expanded={open}
                    onClick={() => setOpenMaximumId(
                      open ? null : summary.exerciseId)}>
                    <MuscleIcon group={exercise?.muscle_group} small />
                    <span className="item-text">
                    <span className="item-name">{summary.name}</span>
                    <span className="hint">
                      {summary.maximum
                        ? `Máxima ${summary.maximum.metric.label} · ${fmtDate(summary.maximum.record.recordedOn)} · ${summary.maximum.comboLabel}`
                        : "Sem máxima vigente"}
                    </span>
                    <span className="hint">
                      {summary.comboCount} combinação(ões) de técnica
                      {" · "}{summary.recordCount} registro(s)
                      {" · "}último em {fmtDate(summary.latestOn)}
                    </span>
                    </span>
                  </button>
                  {open && (
                    <div className="history-maximum-detail">
                      <ExerciseHistory
                        exerciseId={summary.exerciseId}
                        exerciseName={summary.name}
                        data={data}
                        onReset={onReset} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  if (summaries.length === 0) {
    return (
      <div className="plans history-area">
        {tabs}
        <p className="hint">
          Nenhum dia treinado ainda. Quando você concluir exercícios no
          treino, eles aparecem aqui com volume e comentário do dia.
        </p>
      </div>
    );
  }

  // Filtro de data + busca do Histórico de Treino: a lista e o
  // resumo do topo respeitam o filtro. Com filtro ativo o topo vira
  // "Resumo do período" (só dias visíveis); sem filtro, continua o
  // resumo da semana mais recente. Dentro do dia aberto, a linha da
  // semana segue sendo a semana inteira, como contexto.
  const focusOf = (summary: (typeof summaries)[number]) => {
    const planDay = planDayById.get(summary.day.plan_day_id);
    const dayItems = data.items
      .filter((i) => i.day_id === summary.day.plan_day_id)
      .sort((a, b) => a.position - b.position);
    return dayFocusLabel(planDay?.focus,
      dayItems.map((i) => exerciseById.get(i.exercise_id)?.muscle_group));
  };
  const range = resolveDateRange(datePreset, localTodayIso(),
    customFrom, customTo);
  const visibleSummaries = filterHistoryDaySummaries(
    summaries, range, treinoQuery, (summary) => [
      planById.get(executionById.get(summary.day.executionId)?.plan_id ?? "")?.name ?? "",
      focusOf(summary) ?? "",
      summary.day.comment,
      fmtDate(summary.records[0].recordedOn),
      weekdayLabel(summary.records[0].recordedOn),
      ...summary.records.map((record) =>
        `${exerciseById.get(record.exerciseId)?.name ?? ""} ${record.comment}`),
    ].join(" "));
  const filterActive = datePreset !== "all" || treinoQuery.trim() !== "";
  const period = historyPeriodSummary(visibleSummaries);

  // Resumo da semana mais recente treinada, no topo (sem filtro).
  const latest = summaries[0];
  const week = historyWeekSummary(
    summaries, latest.day.executionId, latest.day.weekNumber);
  const latestPlan = planById.get(
    executionById.get(latest.day.executionId)?.plan_id ?? "")?.name;
  const topSummary = filterActive
    ? { title: "Resumo do período", dayCount: period.dayCount,
        volume: period.volume, muscleVolumes: period.muscleVolumes,
        averageRating: period.averageRating }
    : { title: `Semana ${week.weekNumber}${latestPlan ? ` · ${latestPlan}` : ""}`,
        dayCount: week.dayCount, volume: week.volume,
        muscleVolumes: week.muscleVolumes,
        averageRating: week.averageRating };

  return (
    <div className="plans history-area">
      {tabs}
      <input className="search" value={treinoQuery}
        onChange={(event) => setTreinoQuery(event.target.value)}
        placeholder="Buscar por planilha, exercício ou comentário…"
        aria-label="Buscar no histórico de treino" />
      <DateFilter
        preset={datePreset} onPreset={setDatePreset}
        customFrom={customFrom} customTo={customTo}
        onCustom={(from, to) => { setCustomFrom(from); setCustomTo(to); }}
        label="Período do histórico" />
      <section className="card" aria-label="Resumo da semana">
        <strong>{topSummary.title}</strong>
        <p className="hint">
          {topSummary.dayCount} dia(s) treinado(s) · volume {fmtVolume(topSummary.volume)}
          {topSummary.averageRating !== null
            ? ` · avaliação média ${topSummary.averageRating.toLocaleString("pt-BR")} ★`
            : ""}
        </p>
        {topSummary.muscleVolumes.length > 0 && (
          <p className="hint">
            {topSummary.muscleVolumes
              .map((v) => `${v.muscleGroup} ${fmtVolume(v.volume)}`)
              .join(" · ")}
          </p>
        )}
      </section>

      {visibleSummaries.length === 0 ? (
        <div className="history-empty">
          <p className="hint">
            Nenhum dia treinado com esse filtro. Tente outro período
            ou limpe a busca.
          </p>
          <button type="button" className="ghost" onClick={() => {
            setTreinoQuery("");
            setDatePreset("all");
            setCustomFrom("");
            setCustomTo("");
          }}>
            Limpar filtros
          </button>
        </div>
      ) : (
      <ul className="items history-days">
        {visibleSummaries.map((summary) => {
          const day = summary.day;
          const planDay = planDayById.get(day.plan_day_id);
          const dayItems = data.items
            .filter((i) => i.day_id === day.plan_day_id)
            .sort((a, b) => a.position - b.position);
          const focus = dayFocusLabel(planDay?.focus,
            dayItems.map((i) => exerciseById.get(i.exercise_id)?.muscle_group));
          const planName = planById.get(
            executionById.get(day.executionId)?.plan_id ?? "")?.name;
          const open = openDayId === day.id;
          const dayWeek = historyWeekSummary(
            summaries, day.executionId, day.weekNumber);
          return (
            <li key={day.id} className="card history-day">
              <button type="button" className="item" aria-expanded={open}
                onClick={() => {
                  setOpenDayId(open ? null : day.id);
                  setOpenExerciseId(null);
                }}>
                <span className="item-name">
                  {fmtDate(summary.records[0].recordedOn)} · {weekdayLabel(summary.records[0].recordedOn)}
                </span>
                <span className="hint">
                  {planName ?? "Planilha"} · Semana {day.weekNumber}{weekdayLabel(day.planned_date) !== weekdayLabel(summary.records[0].recordedOn)
                    ? ` · treino de ${weekdayLabel(day.planned_date)}`
                    : ""}
                  {focus ? ` · ${focus}` : ""}
                </span>
                <span className="hint">
                  {summary.exerciseCount} exercício(s) · {summary.setCount} séries
                  {" · "}volume {fmtVolume(summary.volume)}
                  {day.rating ? <>{" "}<RatingStars rating={day.rating} /></> : null}
                  {day.comment ? ` · “${day.comment}”` : ""}
                </span>
              </button>
              {open && (
                <div className="history-day-detail">
                  {summary.muscleVolumes.length > 0 && (
                    <p className="hint">
                      Volume por grupo: {summary.muscleVolumes
                        .map((v) => `${v.muscleGroup} ${fmtVolume(v.volume)}`)
                        .join(" · ")}
                    </p>
                  )}
                  <p className="hint">
                    Semana {dayWeek.weekNumber}: {dayWeek.dayCount} dia(s)
                    {" · "}volume {fmtVolume(dayWeek.volume)}
                    {dayWeek.averageRating !== null
                      ? ` · avaliação média ${dayWeek.averageRating.toLocaleString("pt-BR")} ★`
                      : ""}
                  </p>
                  {day.rating ? (
                    <p className="hint">
                      Avaliação do treino: <RatingStars rating={day.rating} />
                    </p>
                  ) : null}
                  {day.comment && <p className="hint">Comentário do dia: “{day.comment}”</p>}
                  <ul className="items">
                    {summary.records.map((record) => {
                      const entry = byId.get(record.id)!;
                      const exercise = exerciseById.get(record.exerciseId);
                      const metric = recordMetric(record);
                      const exerciseOpen = openExerciseId === record.exerciseId;
                      return (
                        <li key={record.id}>
                          <button type="button" className="item item-with-icon"
                            aria-expanded={exerciseOpen}
                            onClick={() => setOpenExerciseId(
                              exerciseOpen ? null : record.exerciseId)}>
                            <MuscleIcon group={exercise?.muscle_group} small />
                            <span className="item-text">
                              <span className="item-name">
                                {exercise?.name ?? "Exercício"}
                                {metric ? ` · ${metric.label}` : ""}
                              </span>
                              <span className="hint">
                                {record.techniques.length > 0
                                  ? comboLabel(record.techniques) : "Sem técnica"}
                                {record.comment ? ` · “${record.comment}”` : ""}
                                {record.effort ? <>{" · "}<EffortTag
                                  effort={record.effort}
                                  group={Boolean(record.effortGroupKey)} /></> : null}
                              </span>
                            </span>
                          </button>
                          <RecordDetail mapped={entry} />
                          {exerciseOpen && exercise && (
                            <ExerciseHistory
                              exerciseId={exercise.id}
                              exerciseName={exercise.name}
                              data={data}
                              onReset={onReset} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      )}
    </div>
  );
}
