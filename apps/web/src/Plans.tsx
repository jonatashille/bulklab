import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DAY_LABELS, displayDayFocus, EXERCISE_RECORD_FIELDS, PLAN_RECORD_FIELDS,
  RECORD_FIELD_LABELS, SCOPE_LABELS, defaultPlanRecordDisplay,
  exerciseRecordDisplayOverrides, filterExercises, muscleGroups,
  planRecordDisplayOverrides, planWarnings, prescriptionLabel,
  resolveRecordDisplay, validatePrescription, withTechniqueParamDefaults,
  youtubeEmbedUrl,
  type CatalogExercise, type GroupKind, type PlanRecordField,
  type PrescribedTechnique, type RecordDisplayConfig,
  type RecordDisplayOverrides, type TechniqueScope,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { Collapsible, ContextMenu, WeekGrid } from "./ui";

interface Plan { id: string; name: string; readonly: boolean; draft: boolean; availability: string; record_display: RecordDisplayOverrides | null; }
interface Week { id: string; plan_id: string; week_number: number; }
interface Day { id: string; plan_id: string; week_id: string; day_key: string; focus: string; position: number; }
interface Item {
  id: string; plan_id: string; day_id: string; exercise_id: number; display_name: string;
  position: number; sets: number | null; reps_label: string; rest_min: number | null;
  rest_max: number | null; variation: string; note: string;
  group_key: string | null; group_kind: GroupKind | null; group_rest_sec: number | null;
  record_display: RecordDisplayOverrides | null;
}
interface ItemTech {
  id: string; plan_id: string; item_id: string; technique_id: number;
  scope: TechniqueScope; set_index: number | null; params: Record<string, unknown>; position: number;
}
interface OwnItem { id: string; plan_id: string; day_id: string; kind: string; name: string; minutes: number | null; note: string; position: number; }
interface Technique { id: number; name: string; kind: string; params: Record<string, unknown>; }

const DAY_KEYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

// Nome da técnica sem acento/caixa, para decidir quais parâmetros a
// prescrição mostra (quedas/pausa, blocos do cluster, escada).
const normalizeTechniqueName = (name: string): string =>
  name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const DROP_TECHNIQUES = new Set(["drop-set", "rest-pause", "rest-pause 10s", "1 rest"]);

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

export default function Plans({ onOpenTraining }: { onOpenTraining?: () => void }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [itemTechs, setItemTechs] = useState<ItemTech[]>([]);
  const [ownItems, setOwnItems] = useState<OwnItem[]>([]);
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [techniques, setTechniques] = useState<Technique[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [weekNumber, setWeekNumber] = useState(1);
  const [dayId, setDayId] = useState<string | null>(null);
  const [videoItemId, setVideoItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newWeeks, setNewWeeks] = useState(4);
  const [newDays, setNewDays] = useState<string[]>(["seg", "qua", "sex"]);
  const [addQuery, setAddQuery] = useState("");
  const [addGroup, setAddGroup] = useState<string | null>(null);
  const [ownName, setOwnName] = useState("");
  const [ownKind, setOwnKind] = useState("aerobico");
  const [ownMinutes, setOwnMinutes] = useState("");
  const [dupTargetWeek, setDupTargetWeek] = useState<number>(1);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!supabase) return;
    try {
      await Promise.race([
        supabase.rpc("import_seed_plans"),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
      const [p, w, d, i, it, o, ex, tech, aliases] = await Promise.all([
        fetchAll<Plan>("plans"), fetchAll<Week>("plan_weeks"), fetchAll<Day>("plan_days"),
        fetchAll<Item>("plan_items"), fetchAll<ItemTech>("plan_item_techniques"),
        fetchAll<OwnItem>("plan_day_own_items"),
        fetchAll<Record<string, unknown>>("exercises"), fetchAll<Technique>("techniques"),
        fetchAll<{ exercise_id: number; alias: string }>("exercise_aliases"),
      ]);
      let currentPlan: string | null = null;
      try {
        const executions = await Promise.race([
          fetchAll<{ plan_id: string; status: string }>("executions"),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500)),
        ]);
        currentPlan = executions.find((row) => row.status === "active")?.plan_id ?? null;
      } catch { /* a lista abre mesmo sem saber qual planilha está em uso */ }
      setActivePlanId(currentPlan);
      setPlans(p.sort((a, b) => {
        if (a.id === currentPlan) return -1;
        if (b.id === currentPlan) return 1;
        return a.name.localeCompare(b.name, "pt-BR");
      }));
      setWeeks(w); setDays(d); setItems(i); setItemTechs(it); setOwnItems(o);
      const aliasMap = new Map<number, string[]>();
      for (const a of aliases) aliasMap.set(a.exercise_id, [...(aliasMap.get(a.exercise_id) ?? []), a.alias]);
      setExercises(ex.map((r) => ({
        id: r.id as number, name: r.name as string, muscleGroup: r.muscle_group as string,
        subgroup: (r.subgroup as string) ?? null, modality: (r.modality as string) ?? null,
        aliases: aliasMap.get(r.id as number) ?? [], videoUrl: (r.video_url as string) ?? null,
        videoStatus: r.video_status as CatalogExercise["videoStatus"],
        videoNote: (r.video_note as string) ?? null, archived: Boolean(r.archived),
      })));
      setTechniques(tech.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setError(null);
    } catch {
      setError("Não consegui carregar as planilhas. Tente recarregar a página.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const plan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const planWeeks = useMemo(
    () => weeks.filter((w) => w.plan_id === selectedPlanId).sort((a, b) => a.week_number - b.week_number),
    [weeks, selectedPlanId],
  );
  const week = planWeeks.find((w) => w.week_number === weekNumber) ?? planWeeks[0] ?? null;
  const weekDays = useMemo(
    () => days.filter((d) => d.week_id === week?.id).sort((a, b) => a.position - b.position),
    [days, week],
  );
  const day = weekDays.find((d) => d.id === dayId) ?? weekDays[0] ?? null;
  const dayItems = useMemo(
    () => items.filter((i) => i.day_id === day?.id).sort((a, b) => a.position - b.position),
    [items, day],
  );
  const dayOwn = ownItems.filter((o) => o.day_id === day?.id).sort((a, b) => a.position - b.position);
  const exerciseById = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const techniqueById = useMemo(() => new Map(techniques.map((t) => [t.id, t])), [techniques]);
  const techsOf = (itemId: string): PrescribedTechnique[] =>
    itemTechs.filter((t) => t.item_id === itemId).sort((a, b) => a.position - b.position)
      .map((t) => withTechniqueParamDefaults({
        techniqueId: t.technique_id, name: techniqueById.get(t.technique_id)?.name ?? "Técnica",
        kind: techniqueById.get(t.technique_id)?.kind ?? "", scope: t.scope,
        setIndex: t.set_index, params: t.params ?? {},
      }));

  const warnings = useMemo(() => {
    if (!plan || plan.readonly) return [];
    return planWarnings(planWeeks.map((w) => ({
      weekNumber: w.week_number,
      days: days.filter((d) => d.week_id === w.id).map((d) => ({
        dayKey: d.day_key,
        items: items.filter((i) => i.day_id === d.id).map((i) => ({
          sets: i.sets, repsLabel: i.reps_label, techniques: techsOf(i.id),
        })),
        ownItems: ownItems.filter((o) => o.day_id === d.id),
      })),
    })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, planWeeks, days, items, ownItems, itemTechs, techniques]);

  const run = async (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => {
    const { error: err } = await fn();
    if (err) { setMessage("Não consegui salvar. Tente de novo."); return false; }
    if (ok) setMessage(ok);
    await reload();
    return true;
  };

  const openPlan = (p: Plan) => {
    setSelectedPlanId(p.id); setWeekNumber(1); setDayId(null);
    setEditingItemId(null); setVideoItemId(null); setMessage(null);
  };

  const clone = async (p: Plan) => {
    const { data, error: err } = await supabase!.rpc("clone_plan", {
      p_plan_id: p.id, p_name: `${p.name} (cópia)`,
    });
    if (err) { setMessage("Não consegui clonar a planilha."); return; }
    await reload();
    if (typeof data === "string") { setSelectedPlanId(data); setWeekNumber(1); setDayId(null); }
    setMessage("Clone editável criado.");
  };

  const createPlan = async () => {
    if (!newName.trim() || newDays.length === 0) { setMessage("Dê um nome e escolha ao menos um dia."); return; }
    const { data: sessionData } = await supabase!.auth.getSession();
    const owner = sessionData.session?.user.id;
    if (!owner) return;
    const { data, error: err } = await supabase!.from("plans")
      .insert({ owner_id: owner, name: newName.trim(), draft: true }).select("id").single();
    if (err || !data) { setMessage("Não consegui criar a planilha."); return; }
    for (let n = 1; n <= Math.max(1, newWeeks); n++) {
      const { data: wk } = await supabase!.from("plan_weeks")
        .insert({ plan_id: data.id, week_number: n }).select("id").single();
      if (wk) {
        await supabase!.from("plan_days").insert(
          DAY_KEYS.filter((k) => newDays.includes(k)).map((k, idx) => ({
            plan_id: data.id, week_id: wk.id, day_key: k, focus: "", position: idx,
          })),
        );
      }
    }
    setShowCreate(false); setNewName("");
    await reload(); setSelectedPlanId(data.id); setWeekNumber(1); setDayId(null);
    setMessage("Rascunho criado. Ele salva a cada alteração.");
  };

  const copyDayContent = async (source: Day, targetPlanId: string, targetDayId: string) => {
    const srcItems = items.filter((i) => i.day_id === source.id).sort((a, b) => a.position - b.position);
    for (const src of srcItems) {
      const { data } = await supabase!.from("plan_items").insert({
        plan_id: targetPlanId, day_id: targetDayId, exercise_id: src.exercise_id,
        display_name: src.display_name, position: src.position, sets: src.sets,
        reps_label: src.reps_label, rest_min: src.rest_min, rest_max: src.rest_max,
        variation: src.variation, note: src.note, group_key: src.group_key,
        group_kind: src.group_kind, group_rest_sec: src.group_rest_sec,
        record_display: src.record_display ?? {},
      }).select("id").single();
      if (data) {
        const techs = itemTechs.filter((t) => t.item_id === src.id);
        if (techs.length) await supabase!.from("plan_item_techniques").insert(techs.map((t) => ({
          plan_id: targetPlanId, item_id: data.id, technique_id: t.technique_id,
          scope: t.scope, set_index: t.set_index, params: t.params, position: t.position,
        })));
      }
    }
    const srcOwn = ownItems.filter((o) => o.day_id === source.id);
    if (srcOwn.length) await supabase!.from("plan_day_own_items").insert(srcOwn.map((o) => ({
      plan_id: targetPlanId, day_id: targetDayId, kind: o.kind, name: o.name,
      minutes: o.minutes, note: o.note, position: o.position,
    })));
  };

  const renumberAfter = async (planId: string, fromNumber: number, delta: number) => {
    const affected = weeks.filter((w) => w.plan_id === planId && w.week_number >= fromNumber)
      .sort((a, b) => (delta > 0 ? b.week_number - a.week_number : a.week_number - b.week_number));
    for (const w of affected) {
      await supabase!.from("plan_weeks").update({ week_number: w.week_number + delta }).eq("id", w.id);
    }
  };

  const addWeek = async (duplicate: boolean) => {
    if (!plan || !week) return;
    const insertAt = duplicate ? week.week_number + 1 : planWeeks.length + 1;
    if (duplicate) await renumberAfter(plan.id, insertAt, 1);
    const { data } = await supabase!.from("plan_weeks")
      .insert({ plan_id: plan.id, week_number: insertAt }).select("id").single();
    if (!data) { setMessage("Não consegui adicionar a semana."); return; }
    const sourceDays = duplicate ? weekDays : weekDays.map((d) => ({ ...d, focus: "" }));
    for (const src of sourceDays) {
      const { data: newDay } = await supabase!.from("plan_days").insert({
        plan_id: plan.id, week_id: data.id, day_key: src.day_key,
        focus: duplicate ? src.focus : "", position: src.position,
      }).select("id").single();
      if (newDay && duplicate) await copyDayContent(src, plan.id, newDay.id);
    }
    await reload(); setWeekNumber(insertAt); setDayId(null);
    setMessage(duplicate ? "Semana duplicada." : "Semana adicionada.");
  };

  const removeWeek = async () => {
    if (!plan || !week) return;
    if (!window.confirm(`Remover a semana ${week.week_number} inteira?`)) return;
    await supabase!.from("plan_weeks").delete().eq("id", week.id);
    await renumberAfter(plan.id, week.week_number + 1, -1);
    await reload(); setWeekNumber(Math.max(1, week.week_number - 1)); setDayId(null);
  };

  const addDay = async (dayKey: string) => {
    if (!plan || !week) return;
    await run(() => supabase!.from("plan_days").insert({
      plan_id: plan.id, week_id: week.id, day_key: dayKey, focus: "",
      position: DAY_KEYS.indexOf(dayKey),
    }), "Dia adicionado.");
  };

  const removeDay = async () => {
    if (!day) return;
    if (!window.confirm(`Remover ${DAY_LABELS[day.day_key]} desta semana?`)) return;
    await run(() => supabase!.from("plan_days").delete().eq("id", day.id), "Dia removido.");
    setDayId(null);
  };

  const duplicateDay = async () => {
    if (!plan || !day) return;
    const targetWeek = planWeeks.find((w) => w.week_number === dupTargetWeek);
    if (!targetWeek) return;
    const existing = days.find((d) => d.week_id === targetWeek.id && d.day_key === day.day_key);
    if (existing && existing.id !== day.id) {
      if (!window.confirm("Esse dia já existe na semana de destino. Substituir o conteúdo dele?")) return;
      await supabase!.from("plan_days").delete().eq("id", existing.id);
    }
    if (existing?.id === day.id) { setMessage("Escolha outra semana para duplicar o dia."); return; }
    const { data } = await supabase!.from("plan_days").insert({
      plan_id: plan.id, week_id: targetWeek.id, day_key: day.day_key,
      focus: day.focus, position: day.position,
    }).select("id").single();
    if (data) await copyDayContent(day, plan.id, data.id);
    await reload(); setMessage(`Dia duplicado para a semana ${dupTargetWeek}.`);
  };

  const addItem = async (exercise: CatalogExercise) => {
    if (!plan || !day) return;
    await run(() => supabase!.from("plan_items").insert({
      plan_id: plan.id, day_id: day.id, exercise_id: exercise.id,
      display_name: exercise.name, position: dayItems.length,
      sets: 3, reps_label: "8-12", rest_min: 60, rest_max: 90,
    }), `${exercise.name} adicionado.`);
  };

  const groupItem = async (item: Item, kind: GroupKind | null) => {
    if (!plan) return;
    if (kind === null) {
      const members = dayItems.filter((i) => i.group_key && i.group_key === item.group_key);
      for (const m of members) {
        await supabase!.from("plan_items")
          .update({ group_key: null, group_kind: null, group_rest_sec: null }).eq("id", m.id);
      }
    } else {
      const size = kind === "bi-set" ? 2 : 3;
      const idx = dayItems.findIndex((i) => i.id === item.id);
      const members = dayItems.slice(idx, idx + size);
      if (members.length < size) { setMessage(`Não há exercícios seguintes suficientes para ${kind}.`); return; }
      const key = `g-${item.id}`;
      for (const m of members) {
        await supabase!.from("plan_items")
          .update({ group_key: key, group_kind: kind, group_rest_sec: m.group_rest_sec ?? 60 }).eq("id", m.id);
      }
    }
    await reload();
  };

  if (loading) return <p>Carregando as planilhas…</p>;
  if (error) return <p className="missing">{error}</p>;

  if (!plan) {
    return (
      <section className="plans">
        {message && <p className="hint">{message}</p>}
        {plans.length === 0 && <p>Nenhuma planilha ainda. Monte a primeira do zero.</p>}
        <ul className="items">
          {plans.map((p) => {
            const pw = weeks.filter((w) => w.plan_id === p.id);
            const pd = days.filter((d) => d.plan_id === p.id);
            const pi = items.filter((i) => i.plan_id === p.id);
            const inUse = p.id === activePlanId;
            return (
              <li key={p.id} className={inUse ? "card plan-in-use" : "card"}>
                <button className="item" onClick={() => openPlan(p)}>
                  <span className="item-name">{p.name}{inUse ? " · em uso" : ""}</span>
                  <span className="hint">
                    {p.availability === "unavailable"
                      ? "indisponível"
                      : `${pw.length} semana(s) · ${pd.length} dia(s) · ${pi.length} exercício(s) prescrito(s)`}
                    {p.readonly ? " · somente leitura" : p.draft ? " · rascunho" : " · pronta"}
                  </span>
                </button>
                {inUse && onOpenTraining && (
                  <button type="button" className="ghost" onClick={onOpenTraining}>Ir ao treino</button>
                )}
                {p.availability !== "unavailable" && (
                  <ContextMenu label={`Ações de ${p.name}`}
                    actions={[{ label: "Clonar", onClick: () => void clone(p) }]} />
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" className="ghost new-plan" onClick={() => setShowCreate(!showCreate)}>
          {showCreate ? "Fechar" : "Nova planilha"}
        </button>
        {showCreate && (
          <div className="card form">
            <label>Nome da planilha
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Minha planilha" />
            </label>
            <label>Semanas
              <input type="number" min={1} max={52} value={newWeeks}
                onChange={(e) => setNewWeeks(Number(e.target.value))} />
            </label>
            <div className="chips" aria-label="Dias da semana">
              {DAY_KEYS.map((k) => (
                <button key={k} className={newDays.includes(k) ? "chip active" : "chip"}
                  onClick={() => setNewDays(newDays.includes(k) ? newDays.filter((d) => d !== k) : [...newDays, k])}>
                  {DAY_LABELS[k].slice(0, 3)}
                </button>
              ))}
            </div>
            <button onClick={() => void createPlan()}>Criar rascunho</button>
          </div>
        )}
      </section>
    );
  }

  const editable = !plan.readonly;
  const addCandidates = filterExercises(exercises, addQuery, addGroup).slice(0, 30);

  return (
    <section className="plans">
      <button className="back-link" onClick={() => setSelectedPlanId(null)}>← Planilhas</button>
      <div className="row-between">
        <h2>{plan.name}</h2>
        <ContextMenu label="Ações da planilha" actions={[
          ...(plan.availability !== "unavailable"
            ? [{ label: "Clonar", onClick: () => void clone(plan) }] : []),
          ...(editable ? [
            { label: plan.draft ? "Marcar como pronta" : "Voltar para rascunho",
              onClick: () => void run(() => supabase!.from("plans").update({ draft: !plan.draft }).eq("id", plan.id)) },
            { label: "Excluir planilha", danger: true, onClick: () => {
              if (window.confirm("Excluir esta planilha?")) {
                void run(() => supabase!.from("plans").delete().eq("id", plan.id)).then(() => setSelectedPlanId(null));
              }
            } },
          ] : []),
        ]} />
      </div>
      <p className="hint">
        {plan.availability === "unavailable"
          ? "Programa indisponível: sem prescrição para mostrar."
          : plan.readonly
            ? "Somente leitura. Clone para adaptar."
            : plan.draft ? "Rascunho — salva a cada alteração." : "Pronta."}
      </p>
      {message && <p className="hint">{message}</p>}
      {editable && (
        <Collapsible title="Configurações da planilha">
          <div className="form">
            <label>Nome
              <input defaultValue={plan.name} key={plan.id}
                onBlur={(e) => { if (e.target.value.trim() && e.target.value !== plan.name) void run(() => supabase!.from("plans").update({ name: e.target.value.trim() }).eq("id", plan.id), "Nome salvo."); }} />
            </label>
            <div>
              <p className="hint">
                Tela do exercício nesta planilha: no treino aparece só o que
                estiver ligado aqui (e o configurado em cada exercício).
              </p>
              <div className="switches">
                {PLAN_RECORD_FIELDS.map((field) => {
                  const config = { ...defaultPlanRecordDisplay(), ...(plan.record_display ?? {}) };
                  return (
                    <label key={field} className="switch-row">
                      <span>{RECORD_FIELD_LABELS[field]}</span>
                      <input type="checkbox" role="switch"
                        aria-label={`${RECORD_FIELD_LABELS[field]} (planilha)`}
                        checked={Boolean(config[field])}
                        onChange={(e) => {
                          const next = { ...config, [field]: e.target.checked } as Record<PlanRecordField, boolean>;
                          void run(() => supabase!.from("plans")
                            .update({ record_display: planRecordDisplayOverrides(next) })
                            .eq("id", plan.id), "Tela do exercício salva.");
                        }} />
                    </label>
                  );
                })}
              </div>
            </div>
            {warnings.length > 0 && (
              <ul className="warnings">{warnings.slice(0, 8).map((w) => <li key={w}>⚠️ {w}</li>)}</ul>
            )}
          </div>
        </Collapsible>
      )}
      {plan.availability !== "unavailable" && (
        <>
          <div className="row-between">
            <p className="week-summary">Semanas</p>
            {editable && week && (
              <ContextMenu label="Ações da semana" actions={[
                { label: "Adicionar semana", onClick: () => void addWeek(false) },
                { label: "Duplicar semana", onClick: () => void addWeek(true) },
                { label: "Remover semana", danger: true, onClick: () => void removeWeek() },
              ]} />
            )}
          </div>
          <WeekGrid legend={false}
            cells={planWeeks.map((w) => ({
              weekNumber: w.week_number,
              state: days.some((d) => d.week_id === w.id) ? "planned" as const : "empty" as const,
            }))}
            selected={week?.week_number ?? 1}
            onSelect={(n) => { setWeekNumber(n); setDayId(null); }} />
          <div className="day-tabs" aria-label="Dias">
            {weekDays.map((d) => (
              <button key={d.id} className={day?.id === d.id ? "day-tab active" : "day-tab"}
                aria-pressed={day?.id === d.id} onClick={() => setDayId(d.id)}>
                {DAY_LABELS[d.day_key].slice(0, 3)}
              </button>
            ))}
            {editable && week && DAY_KEYS.filter((k) => !weekDays.some((d) => d.day_key === k)).length > 0 && (
              <ContextMenu label="Adicionar dia" actions={
                DAY_KEYS.filter((k) => !weekDays.some((d) => d.day_key === k))
                  .map((k) => ({ label: `+ ${DAY_LABELS[k]}`, onClick: () => void addDay(k) }))
              } />
            )}
          </div>
          {day && (
            <div className="card">
              <h3>{DAY_LABELS[day.day_key]}{(() => {
                const focus = displayDayFocus(day.focus, dayItems.map((item) =>
                  exercises.find((exercise) => exercise.id === item.exercise_id)?.muscleGroup ?? ""));
                return focus ? ` — ${focus}` : "";
              })()}</h3>
              {editable && (
                <Collapsible title="Opções do dia">
                  <div className="form">
                    <label>Foco do dia
                      <input defaultValue={day.focus} key={day.id}
                        onBlur={(e) => { if (e.target.value !== day.focus) void run(() => supabase!.from("plan_days").update({ focus: e.target.value }).eq("id", day.id), "Foco salvo."); }} />
                    </label>
                    <div className="row wrap">
                      <label>Duplicar dia para a semana
                        <input type="number" min={1} max={planWeeks.length} value={dupTargetWeek}
                          onChange={(e) => setDupTargetWeek(Number(e.target.value))} />
                      </label>
                      <button className="ghost" onClick={() => void duplicateDay()}>Duplicar dia</button>
                    </div>
                    <button className="text-danger" onClick={() => void removeDay()}>Remover dia</button>
                  </div>
                </Collapsible>
              )}
              {dayItems.length === 0 && dayOwn.length === 0 && <p className="hint">Dia vazio (descanso).</p>}
              <ol className="plan-items">
                {dayItems.map((item, idx) => {
                  const exercise = exerciseById.get(item.exercise_id);
                  const techs = techsOf(item.id);
                  const grouped = item.group_key !== null;
                  const groupStart = grouped && dayItems[idx - 1]?.group_key !== item.group_key;
                  return (
                    <li key={item.id} className={grouped ? "plan-item grouped" : "plan-item"}>
                      {groupStart && (
                        <p className="group-label">
                          {item.group_kind === "bi-set" ? "Bi-set" : "Tri-set"}
                          {item.group_rest_sec !== null ? ` · descanso do conjunto ${item.group_rest_sec}s` : ""}
                        </p>
                      )}
                      <div className="row-between item-head">
                        <p className="item-name">
                          {idx + 1}. {item.display_name || exercise?.name}
                          {item.variation ? ` (${item.variation})` : ""}
                        </p>
                        <ContextMenu label={`Ações de ${item.display_name || exercise?.name}`} actions={[
                          ...(exercise && youtubeEmbedUrl(exercise.videoUrl)
                            ? [{ label: videoItemId === item.id ? "Fechar vídeo" : "Vídeo",
                                 onClick: () => setVideoItemId(videoItemId === item.id ? null : item.id) }] : []),
                          ...(editable ? [
                            { label: editingItemId === item.id ? "Fechar edição" : "Editar",
                              onClick: () => setEditingItemId(editingItemId === item.id ? null : item.id) },
                            ...(!grouped ? [
                              { label: "Agrupar em bi-set", onClick: () => void groupItem(item, "bi-set") },
                              { label: "Agrupar em tri-set", onClick: () => void groupItem(item, "tri-set") },
                            ] : [
                              { label: "Desagrupar", onClick: () => void groupItem(item, null) },
                            ]),
                            { label: "Remover exercício", danger: true,
                              onClick: () => void run(() => supabase!.from("plan_items").delete().eq("id", item.id), "Exercício removido.") },
                          ] : []),
                        ]} />
                      </div>
                      <p className="hint">
                        {prescriptionLabel({ sets: item.sets, repsLabel: item.reps_label, restMin: item.rest_min, restMax: item.rest_max })}
                      </p>
                      {techs.map((t) => (
                        <p key={t.techniqueId} className="hint">
                          ⚠️ {t.name} — {SCOPE_LABELS[t.scope]}
                          {t.scope === "set" && t.setIndex ? ` ${t.setIndex}` : ""}
                          {typeof t.params.drops === "number" ? ` · ${t.params.drops} queda(s)` : ""}
                          {typeof t.params.pauseSec === "number" ? ` · pausa ${t.params.pauseSec}s` : ""}
                          {typeof t.params.blockReps === "number" ? ` · blocos de ${t.params.blockReps} reps` : ""}
                          {typeof t.params.blockRestSec === "number" ? ` · descanso de ${t.params.blockRestSec}s entre blocos` : ""}
                          {typeof t.params.ladderSteps === "number" ? ` · ${t.params.ladderSteps} degrau(s) prescritos` : ""}
                          {typeof t.params.ladderStepSec === "number" ? ` · escada de ${t.params.ladderStepSec}s por degrau` : ""}
                        </p>
                      ))}
                      {item.note && <p className="hint">{item.note}</p>}
                      {videoItemId === item.id && exercise && youtubeEmbedUrl(exercise.videoUrl) && (
                        <div className="video">
                          <iframe src={youtubeEmbedUrl(exercise.videoUrl)!} title={`Vídeo de ${exercise.name}`}
                            allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen />
                        </div>
                      )}
                      {editable && editingItemId === item.id && (
                        <ItemEditor item={item} exerciseName={item.display_name || exercise?.name || ""} techniques={techniques} current={techs}
                          onSave={async (patch, nextTechs) => {
                            const errors = validatePrescription({
                              sets: patch.sets, repsLabel: patch.reps_label, techniques: nextTechs,
                            });
                            if (errors.length) { setMessage(errors[0]); return; }
                            await supabase!.from("plan_items").update(patch).eq("id", item.id);
                            await supabase!.from("plan_item_techniques").delete().eq("item_id", item.id);
                            if (nextTechs.length) {
                              await supabase!.from("plan_item_techniques").insert(nextTechs.map((t, i) => ({
                                plan_id: plan.id, item_id: item.id, technique_id: t.techniqueId,
                                scope: t.scope, set_index: t.setIndex, params: t.params, position: i,
                              })));
                            }
                            setEditingItemId(null); await reload(); setMessage("Exercício salvo.");
                          }} />
                      )}
                    </li>
                  );
                })}
              </ol>
              {dayOwn.map((o) => (
                <div key={o.id} className="row-between own-item">
                  <span>{o.kind === "aerobico" ? "🚴" : "🧘"} {o.name}
                  {o.minutes ? ` · ${o.minutes} min` : ""}{o.note ? ` · ${o.note}` : ""}</span>
                  {editable && (
                    <ContextMenu label={`Ações de ${o.name}`} actions={[
                      { label: "Remover", danger: true,
                        onClick: () => void run(() => supabase!.from("plan_day_own_items").delete().eq("id", o.id)) },
                    ]} />
                  )}
                </div>
              ))}
              {editable && (
                <>
                  <Collapsible title="+ Adicionar exercício">
                    <div className="form">
                      <input className="search" value={addQuery} onChange={(e) => setAddQuery(e.target.value)}
                        placeholder="Buscar exercício ou apelido…" aria-label="Buscar exercício para adicionar" />
                      <label className="filter-label">
                        Grupo muscular
                        <select value={addGroup ?? ""} onChange={(e) => setAddGroup(e.target.value || null)}>
                          <option value="">Todos os grupos</option>
                          {muscleGroups(exercises).map((g) => (
                            <option key={g} value={g}>{g}</option>
                          ))}
                        </select>
                      </label>
                      <ul className="items">
                        {addCandidates.map((e) => (
                          <li key={e.id}>
                            <button className="item" onClick={() => void addItem(e)}>
                              <span className="item-name">+ {e.name}</span>
                              <span className="hint">{e.muscleGroup}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </Collapsible>
                  <Collapsible title="+ Aeróbico / alongamento">
                    <div className="form">
                      <div className="row wrap">
                        <select value={ownKind} onChange={(e) => setOwnKind(e.target.value)} aria-label="Tipo do item próprio">
                          <option value="aerobico">Aeróbico</option>
                          <option value="alongamento">Alongamento</option>
                        </select>
                        <input value={ownName} onChange={(e) => setOwnName(e.target.value)} placeholder="Ex.: Bike" aria-label="Nome do item próprio" />
                        <input type="number" min={0} value={ownMinutes} onChange={(e) => setOwnMinutes(e.target.value)}
                          placeholder="min" aria-label="Minutos" />
                      </div>
                      <button className="ghost" onClick={() => {
                        if (!ownName.trim()) return;
                        void run(() => supabase!.from("plan_day_own_items").insert({
                          plan_id: plan.id, day_id: day.id, kind: ownKind, name: ownName.trim(),
                          minutes: ownMinutes ? Number(ownMinutes) : null, position: dayOwn.length,
                        }), "Item prescrito adicionado.").then(() => { setOwnName(""); setOwnMinutes(""); });
                      }}>Adicionar</button>
                    </div>
                  </Collapsible>
                </>
              )}
            </div>
          )}
          <p className="hint">Iniciar a execução chega no próximo bloco.</p>
        </>
      )}
    </section>
  );
}

function ItemEditor({ item, exerciseName, techniques, current, onSave }: {
  item: Item; exerciseName: string; techniques: Technique[]; current: PrescribedTechnique[];
  onSave: (patch: { sets: number | null; reps_label: string; rest_min: number | null; rest_max: number | null; variation: string; note: string; group_rest_sec: number | null; record_display: RecordDisplayOverrides }, techs: PrescribedTechnique[]) => Promise<void>;
}) {
  const [sets, setSets] = useState(item.sets?.toString() ?? "");
  const [reps, setReps] = useState(item.reps_label);
  const [restMin, setRestMin] = useState(item.rest_min?.toString() ?? "");
  const [restMax, setRestMax] = useState(item.rest_max?.toString() ?? "");
  const [variation, setVariation] = useState(item.variation);
  const [note, setNote] = useState(item.note);
  const [groupRest, setGroupRest] = useState(item.group_rest_sec?.toString() ?? "");
  const [selected, setSelected] = useState<PrescribedTechnique[]>(current);
  const [techQuery, setTechQuery] = useState("");
  // Tela clean: o que aparece no registro deste exercício. Começa no
  // padrão derivado da técnica; interruptor mexido vira desvio salvo.
  const [display, setDisplay] = useState<RecordDisplayConfig>(() =>
    resolveRecordDisplay(current, null, item.record_display, exerciseName));
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  const toggle = (t: Technique) => {
    const next = selected.some((s) => s.techniqueId === t.id)
      ? selected.filter((s) => s.techniqueId !== t.id)
      : [...selected, withTechniqueParamDefaults({
          techniqueId: t.id, name: t.name, kind: t.kind, scope: "exercise" as TechniqueScope,
          setIndex: null, params: { ...(t.params ?? {}) },
        })];
    // Campo não mexido na mão segue o padrão da nova técnica.
    setDisplay(resolveRecordDisplay(
      next, null, exerciseRecordDisplayOverrides(display, selected, exerciseName), exerciseName));
    setSelected(next);
  };
  const patchTech = (id: number, patch: Partial<PrescribedTechnique>) =>
    setSelected(selected.map((s) => (s.techniqueId === id ? { ...s, ...patch } : s)));

  const visibleTechniques = techniques.filter((t) =>
    normalizeTechniqueName(t.name).includes(normalizeTechniqueName(techQuery)));

  return (
    <div className="form editor">
      <div className="grid2">
        <label>Séries<input type="number" min={1} value={sets} onChange={(e) => setSets(e.target.value)} /></label>
        <label>Repetições<input value={reps} onChange={(e) => setReps(e.target.value)} placeholder="8-12, NO REPS…" /></label>
        <label>Descanso mín. (s)<input type="number" min={0} value={restMin} onChange={(e) => setRestMin(e.target.value)} /></label>
        <label>Descanso máx. (s)<input type="number" min={0} value={restMax} onChange={(e) => setRestMax(e.target.value)} /></label>
      </div>
      <Collapsible title={`Técnicas${selected.length ? ` (${selected.length})` : ""}`}>
        <div className="form">
          {selected.length > 0 && (
            <p className="hint">Selecionadas: {selected.map((t) => t.name).join(", ")}</p>
          )}
          <input className="search" value={techQuery} onChange={(e) => setTechQuery(e.target.value)}
            placeholder="Buscar técnica…" aria-label="Buscar técnica" />
          <div className="chips">
            {visibleTechniques.map((t) => (
              <button key={t.id} className={selected.some((sel) => sel.techniqueId === t.id) ? "chip active" : "chip"}
                aria-pressed={selected.some((sel) => sel.techniqueId === t.id)}
                onClick={() => toggle(t)}>{t.name}</button>
            ))}
          </div>
          {selected.map((sel) => {
            const normalized = normalizeTechniqueName(sel.name);
            const paramField = (
              label: string, key: string, ariaLabel: string, min: number, placeholder?: string,
            ) => (
              <label>{label}<input type="number" min={min} aria-label={ariaLabel} placeholder={placeholder}
                value={typeof sel.params[key] === "number" ? (sel.params[key] as number) : ""}
                onChange={(e) => patchTech(sel.techniqueId, { params: { ...sel.params, [key]: num(e.target.value) } })} /></label>
            );
            return (
            <div key={sel.techniqueId} className="row wrap">
              <span>⚠️ {sel.name}</span>
              <select value={sel.scope} aria-label={`Escopo de ${sel.name}`}
                onChange={(e) => patchTech(sel.techniqueId, { scope: e.target.value as TechniqueScope })}>
                <option value="exercise">exercício inteiro</option>
                <option value="set">uma série</option>
                <option value="last_set">só a última série</option>
              </select>
              {sel.scope === "set" && (
                <input type="number" min={1} placeholder="série nº" aria-label="Número da série"
                  value={sel.setIndex ?? ""} onChange={(e) => patchTech(sel.techniqueId, { setIndex: num(e.target.value) })} />
              )}
              {DROP_TECHNIQUES.has(normalized) && (<>
                {paramField("quedas", "drops", `Quedas de ${sel.name}`, 0)}
                {paramField("pausa (s)", "pauseSec", `Pausa de ${sel.name}`, 0)}
              </>)}
              {normalized === "cluster" && (<>
                {paramField("reps por bloco", "blockReps", `Reps por bloco de ${sel.name}`, 1)}
                {paramField("descanso entre blocos (s)", "blockRestSec", `Descanso entre blocos de ${sel.name}`, 0)}
              </>)}
              {normalized === "tensao progressiva" && (<>
                {paramField("degraus prescritos (opcional)", "ladderSteps", `Degraus prescritos de ${sel.name}`, 1, "vazio = NO REPS")}
                {paramField("segundos por degrau", "ladderStepSec", `Segundos por degrau de ${sel.name}`, 0)}
              </>)}
            </div>
            );
          })}
          <p className="hint">Até 3 técnicas, só 1 estrutural.</p>
        </div>
      </Collapsible>
      <Collapsible title="Tela do exercício (o que aparece no treino)">
        <div className="form">
          <p className="hint">
            Só estes campos são por exercício; o resto da tela se configura
            na planilha. No treino aparece só o configurado — sem botão
            para mostrar o resto. As quedas prescritas na técnica sempre
            aparecem; "Adicionar queda no treino" libera só o botão de
            adicionar outra queda durante o registro.
          </p>
          <div className="switches">
            {EXERCISE_RECORD_FIELDS.map((field) => (
              <label key={field} className="switch-row">
                <span>{RECORD_FIELD_LABELS[field]}</span>
                <input type="checkbox" role="switch" aria-label={RECORD_FIELD_LABELS[field]}
                  checked={display[field]}
                  onChange={(e) => setDisplay({ ...display, [field]: e.target.checked })} />
              </label>
            ))}
          </div>
        </div>
      </Collapsible>
      <Collapsible title="Mais opções">
        <div className="grid2">
          <label>Ângulo/variação<input value={variation} onChange={(e) => setVariation(e.target.value)} /></label>
          <label>Observação<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {item.group_key && (
            <label>Descanso do conjunto (s)<input type="number" min={0} value={groupRest} onChange={(e) => setGroupRest(e.target.value)} /></label>
          )}
        </div>
      </Collapsible>
      <button onClick={() => void onSave({
        sets: num(sets), reps_label: reps, rest_min: num(restMin), rest_max: num(restMax),
        variation, note, group_rest_sec: num(groupRest),
        // Preserva configuração antiga salva no item em campo que virou
        // de planilha; só os campos de exercício são regravados aqui.
        record_display: {
          ...Object.fromEntries(Object.entries(item.record_display ?? {})
            .filter(([key]) => !(EXERCISE_RECORD_FIELDS as string[]).includes(key))),
          ...exerciseRecordDisplayOverrides(display, selected, exerciseName),
        },
      }, selected)}>Salvar exercício</button>
    </div>
  );
}
