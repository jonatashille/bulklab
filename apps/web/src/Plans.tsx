import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DAY_LABELS, EXERCISE_RECORD_FIELDS, PLAN_RECORD_FIELDS,
  RECORD_FIELD_LABELS, dayFocusLabel, defaultPlanRecordDisplay,
  exerciseRecordDisplayOverrides, filterExercises, muscleGroups,
  canStartPlan, chooseActiveExecution, isPlanNameTaken, orderPlansActiveFirst,
  canDeletePlan, canEditPlan, canPublishAsModel,
  canToggleModelVisibility, isGlobalModel, modelAuthorLabel,
  planHasTraining, planListSection,
  planRecordDisplayOverrides, planWarnings, suggestModelName,
  suggestUniquePlanName,
  prescriptionLabel, techniqueTagLabel,
  resolveRecordDisplay, validatePrescription, withTechniqueParamDefaults,
  availableVideoSources,
  type CatalogExercise, type GroupKind, type PlanRecordField,
  type ModelVisibility, type PlanKind, type PrescribedTechnique,
  type RecordDisplayConfig,
  type RecordDisplayOverrides, type TechniqueScope,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { patchCache } from "./sync";
import { Collapsible, ContextMenu, WeekGrid } from "./ui";
import { MuscleIcon } from "./MuscleIcon";
import { VideoPlayer, videosFromRow } from "./Video";

interface Plan {
  id: string; name: string; readonly: boolean; draft: boolean;
  availability: string; record_display: RecordDisplayOverrides | null;
  kind?: PlanKind; archived_at?: string | null; deleted_at?: string | null;
  owner_id?: string; visibility?: ModelVisibility | null;
  author_name?: string | null;
}
type ExecutionStatus = "active" | "paused" | "completed" | "archived";
interface Execution {
  id: string; owner_id: string; plan_id: string; status: ExecutionStatus;
  started_on: string; created_at?: string; updated_at: string;
}
interface ExecutionDay {
  id: string; execution_id: string; week_number: number; status: string;
}
interface ExecutionRecordRef { id: string; execution_day_id: string; status: string; }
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

const planKind = (plan: Plan): PlanKind =>
  plan.kind ?? (plan.readonly ? "model" : "own");
const isModel = (plan: Plan): boolean => planKind(plan) === "model";
const isArchived = (plan: Plan): boolean => Boolean(plan.archived_at);
const planSharing = (plan: Plan) => ({
  kind: planKind(plan), visibility: plan.visibility ?? "personal",
  ownerId: plan.owner_id ?? null, authorName: plan.author_name ?? null,
  archivedAt: plan.archived_at ?? null, deletedAt: plan.deleted_at ?? null,
});
const EXECUTION_STATUS_LABEL: Record<ExecutionStatus, string> = {
  active: "em uso", paused: "pausada", completed: "concluída",
  archived: "arquivada",
};
const todayIso = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const fmtDate = (iso: string): string => {
  const [y, m, d] = iso.split("-");
  return d ? `${d}/${m}/${y}` : iso;
};

type NameModal =
  | { kind: "from-model"; plan: Plan }
  | { kind: "clone"; plan: Plan }
  | { kind: "publish"; plan: Plan }
  | { kind: "rename"; plan: Plan };
type SwitchAction =
  | { kind: "start"; plan: Plan }
  | { kind: "resume"; execution: Execution; plan: Plan };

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

async function fetchColumns<T>(table: string, columns: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from(table)
      .select(columns).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export default function Plans({ ownerId, onGoTraining }: {
  ownerId: string; onGoTraining?: () => void;
}) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [itemTechs, setItemTechs] = useState<ItemTech[]>([]);
  const [ownItems, setOwnItems] = useState<OwnItem[]>([]);
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [techniques, setTechniques] = useState<Technique[]>([]);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [executionDays, setExecutionDays] = useState<ExecutionDay[]>([]);
  const [executionRecords, setExecutionRecords] =
    useState<ExecutionRecordRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [nameModal, setNameModal] = useState<NameModal | null>(null);
  const [nameValue, setNameValue] = useState("");
  const [startTarget, setStartTarget] = useState<Plan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null);
  const [startDate, setStartDate] = useState(todayIso());
  const [startPauseCurrent, setStartPauseCurrent] = useState(false);
  const [switchAction, setSwitchAction] = useState<SwitchAction | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [weekNumber, setWeekNumber] = useState(1);
  const [dayId, setDayId] = useState<string | null>(null);
  const [videoItemId, setVideoItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newKind, setNewKind] = useState<PlanKind>("own");
  const [newGlobal, setNewGlobal] = useState(false);
  const [publishGlobal, setPublishGlobal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newWeeks, setNewWeeks] = useState(4);
  const [newDays, setNewDays] = useState<string[]>(["seg", "qua", "sex"]);
  const [addQuery, setAddQuery] = useState("");
  const [addGroup, setAddGroup] = useState<string | null>(null);
  const [ownName, setOwnName] = useState("");
  const [ownKind, setOwnKind] = useState("aerobico");
  const [ownMinutes, setOwnMinutes] = useState("");
  const [dupTargetWeek, setDupTargetWeek] = useState<number>(1);
  // Ícone da área atual tocado de novo: volta à lista de planilhas,
  // fechando detalhe/edição/modais abertos.
  useEffect(() => {
    const onHome = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== "plans") return;
      setSelectedPlanId(null);
      setEditingItemId(null);
      setVideoItemId(null);
      setShowCreate(false);
      setNameModal(null);
      setStartTarget(null);
      setDeleteTarget(null);
      setSwitchAction(null);
    };
    window.addEventListener("bulklab:area-home", onHome);
    return () => window.removeEventListener("bulklab:area-home", onHome);
  }, []);
  const reload = useCallback(async () => {
    if (!supabase) return;
    try {
      await Promise.race([
        supabase.rpc("import_seed_plans"),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
      const [p, w, d, i, it, o, ex, tech, aliases, execs, execDays, execRecords] =
        await Promise.all([
        fetchAll<Plan>("plans"), fetchAll<Week>("plan_weeks"), fetchAll<Day>("plan_days"),
        fetchAll<Item>("plan_items"), fetchAll<ItemTech>("plan_item_techniques"),
        fetchAll<OwnItem>("plan_day_own_items"),
        fetchAll<Record<string, unknown>>("exercises"), fetchAll<Technique>("techniques"),
        fetchAll<{ exercise_id: number; alias: string }>("exercise_aliases"),
        fetchAll<Execution>("executions"),
        fetchColumns<ExecutionDay>(
          "execution_days", "id,execution_id,week_number,status"),
        fetchColumns<ExecutionRecordRef>(
          "execution_records", "id,execution_day_id,status"),
        ]);
      setPlans(p.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setWeeks(w); setDays(d); setItems(i); setItemTechs(it); setOwnItems(o);
      const aliasMap = new Map<number, string[]>();
      for (const a of aliases) aliasMap.set(a.exercise_id, [...(aliasMap.get(a.exercise_id) ?? []), a.alias]);
      setExercises(ex.map((r) => ({
        id: r.id as number, name: r.name as string, muscleGroup: r.muscle_group as string,
        subgroup: (r.subgroup as string) ?? null, modality: (r.modality as string) ?? null,
        aliases: aliasMap.get(r.id as number) ?? [],
        videos: videosFromRow(r), archived: Boolean(r.archived),
      })));
      setTechniques(tech.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setExecutions(execs); setExecutionDays(execDays);
      setExecutionRecords(execRecords);
      // O Treino não pode reabrir com a execução antiga do cache.
      patchCache(ownerId, { plans: p, executions: execs });
      setError(null);
    } catch {
      setError("Não consegui carregar as planilhas. Tente recarregar a página.");
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => { void reload(); }, [reload]);

  const plan = plans.find((p) => p.id === selectedPlanId) ?? null;
  // Fonte da verdade da execução em uso: o servidor, nesta tela.
  // Nada de cache decidindo "em uso" (era uma das causas da troca).
  const activeExecution = useMemo(
    () => chooseActiveExecution(executions), [executions]);
  const activePlanId = activeExecution?.plan_id ?? null;
  const planById = useMemo(
    () => new Map(plans.map((p) => [p.id, p])), [plans]);
  const executionsOf = (planId: string): Execution[] => executions
    .filter((e) => e.plan_id === planId)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const recordsOfExecution = (executionId: string): number => {
    const dayIds = new Set(executionDays
      .filter((d) => d.execution_id === executionId).map((d) => d.id));
    return executionRecords.filter((r) => dayIds.has(r.execution_day_id)).length;
  };
  // Planilha com treino (execução viva/concluída ou registro) nunca
  // some de "Minhas planilhas", mesmo com dado antigo marcando
  // modelo/arquivada — era o sumiço das semanas registradas.
  const planHasTrainingOf = (planId: string): boolean =>
    planHasTraining(executionsOf(planId).map((e) => ({
      status: e.status, recordCount: recordsOfExecution(e.id),
    })));
  const sectionOf = (target: Plan) => planListSection(
    planSharing(target), planHasTrainingOf(target.id), ownerId);
  const isMine = (target: Plan): boolean =>
    !target.owner_id || target.owner_id === ownerId;
  const executionWeek = (execution: Execution): number | null => {
    const ownDays = executionDays.filter((d) => d.execution_id === execution.id);
    if (ownDays.length === 0) return null;
    const pending = ownDays.filter((d) => d.status === "pending")
      .map((d) => d.week_number);
    return pending.length > 0
      ? Math.min(...pending)
      : Math.max(...ownDays.map((d) => d.week_number));
  };
  // Nome único só entre as planilhas do dono: modelo global de outra
  // pessoa pode ter o mesmo nome, a assinatura diferencia.
  const myPlanNames = plans.filter(isMine).map((p) => p.name);
  const nameTaken = (name: string, exceptPlanId?: string): boolean =>
    isPlanNameTaken(name, plans
      .filter((p) => isMine(p) && p.id !== exceptPlanId)
      .map((p) => p.name));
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
        setIndex: t.set_index,
        params: { ...(techniqueById.get(t.technique_id)?.params ?? {}), ...(t.params ?? {}) },
      }));

  const warnings = useMemo(() => {
    if (!plan || !canEditPlan(planSharing(plan), ownerId)) return [];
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
    if (err) {
      const detail = (err as { message?: string }).message ?? "";
      setMessage(detail.includes("nome") || detail.includes("duplicate")
        ? "Já existe uma planilha sua com esse nome. Escolha outro."
        : "Não consegui salvar. Tente de novo.");
      return false;
    }
    if (ok) setMessage(ok);
    await reload();
    return true;
  };

  const openPlan = (p: Plan) => {
    setSelectedPlanId(p.id); setWeekNumber(1); setDayId(null);
    setEditingItemId(null); setVideoItemId(null); setMessage(null);
  };

  const openNameModal = (modal: NameModal) => {
    const desired = modal.kind === "rename"
      ? modal.plan.name
      : modal.kind === "from-model"
        ? `${modal.plan.name} (minha)`
        : `${modal.plan.name} (cópia)`;
    setPublishGlobal(false);
    setNameValue(modal.kind === "rename"
      ? desired
      : modal.kind === "publish"
        ? suggestModelName(modal.plan.name, myPlanNames)
        : suggestUniquePlanName(desired, myPlanNames));
    setNameModal(modal);
    setMessage(null);
  };

  const submitNameModal = async () => {
    if (!nameModal || busy) return;
    const name = nameValue.trim();
    if (!name) { setMessage("Dê um nome para a planilha."); return; }
    if (nameTaken(name, nameModal.kind === "rename" ? nameModal.plan.id : undefined)) {
      setMessage("Já existe uma planilha sua com esse nome. Escolha outro.");
      return;
    }
    setBusy(true);
    try {
      if (nameModal.kind === "rename") {
        const ok = await run(() => supabase!.from("plans")
          .update({ name }).eq("id", nameModal.plan.id), "Nome salvo.");
        if (ok) setNameModal(null);
        return;
      }
      if (nameModal.kind === "publish") {
        const { data, error: err } = await supabase!.rpc(
          "publish_plan_as_model", {
            p_plan_id: nameModal.plan.id, p_name: name,
            p_global: publishGlobal,
          });
        if (err) {
          setMessage("Não consegui publicar o modelo. Confira o nome e tente de novo.");
          return;
        }
        setNameModal(null);
        await reload();
        if (typeof data === "string") {
          setSelectedPlanId(data); setWeekNumber(1); setDayId(null);
        }
        setMessage(publishGlobal
          ? "Modelo publicado como global: todo mundo vê e pode clonar, assinado por você."
          : "Modelo pessoal criado: só você vê.");
        return;
      }
      const { data, error: err } = await supabase!.rpc("clone_plan", {
        p_plan_id: nameModal.plan.id, p_name: name,
      });
      if (err) {
        setMessage("Não consegui criar a planilha. Confira o nome e tente de novo.");
        return;
      }
      setNameModal(null);
      await reload();
      if (typeof data === "string") {
        setSelectedPlanId(data); setWeekNumber(1); setDayId(null);
      }
      setMessage(nameModal.kind === "from-model"
        ? "Sua planilha foi criada a partir do modelo."
        : "Cópia criada com nome próprio.");
    } finally {
      setBusy(false);
    }
  };

  const requestStart = (target: Plan) => {
    if (!canStartPlan({
      kind: planKind(target), availability: target.availability,
      archivedAt: target.archived_at ?? null,
    })) {
      setMessage(isModel(target)
        ? "Modelo não inicia direto: crie sua planilha a partir dele."
        : "Esta planilha não pode ser iniciada agora.");
      return;
    }
    if (activeExecution?.plan_id === target.id) {
      onGoTraining?.();
      return;
    }
    setStartDate(todayIso());
    if (activeExecution) {
      setSwitchAction({ kind: "start", plan: target });
    } else {
      setStartPauseCurrent(false);
      setStartTarget(target);
    }
  };

  const confirmStart = async () => {
    if (!startTarget || busy) return;
    setBusy(true);
    try {
      const { error: err } = await supabase!.rpc("start_execution", {
        p_plan_id: startTarget.id,
        p_started_on: startDate,
        p_pause_current: startPauseCurrent,
      });
      if (err) {
        setMessage("Não consegui iniciar. Confira a planilha em uso e tente de novo.");
        await reload();
        return;
      }
      setStartTarget(null);
      await reload();
      setMessage(`Execução de ${startTarget.name} iniciada. Bom treino!`);
      onGoTraining?.();
    } finally {
      setBusy(false);
    }
  };

  const setExecutionStatus = async (
    execution: Execution, status: ExecutionStatus, goTraining = false,
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      const { error: err } = await supabase!.rpc("set_execution_status", {
        p_execution_id: execution.id, p_status: status,
      });
      if (err) {
        setMessage("Não consegui mudar a execução. Tente de novo.");
        await reload();
        return;
      }
      await reload();
      setMessage(status === "active"
        ? "Execução retomada. Bom treino!"
        : status === "paused" ? "Execução pausada. Nada foi apagado."
        : status === "archived" ? "Execução arquivada. O histórico continua guardado."
        : "Execução concluída.");
      if (goTraining) onGoTraining?.();
    } finally {
      setBusy(false);
    }
  };

  const requestResume = (execution: Execution, target: Plan) => {
    if (activeExecution?.id === execution.id) {
      onGoTraining?.();
      return;
    }
    if (activeExecution) {
      setSwitchAction({ kind: "resume", execution, plan: target });
    } else {
      void setExecutionStatus(execution, "active", true);
    }
  };

  const confirmSwitch = () => {
    if (!switchAction) return;
    const action = switchAction;
    setSwitchAction(null);
    if (action.kind === "start") {
      setStartPauseCurrent(true);
      setStartTarget(action.plan);
    } else {
      void setExecutionStatus(action.execution, "active", true);
    }
  };

  const archivePlan = async (target: Plan, archive: boolean) => {
    if (archive && activeExecution?.plan_id === target.id) {
      setMessage("Pause a execução em uso antes de arquivar a planilha.");
      return;
    }
    const ok = await run(() => supabase!.from("plans")
      .update({ archived_at: archive ? new Date().toISOString() : null })
      .eq("id", target.id),
    archive
      ? "Planilha arquivada. O histórico continua guardado."
      : "Planilha desarquivada.");
    if (ok && archive && selectedPlanId === target.id) setSelectedPlanId(null);
  };

  const toggleModelGlobal = async (target: Plan) => {
    if (!canToggleModelVisibility(planSharing(target), ownerId)) return;
    const nextGlobal = !isGlobalModel(planSharing(target));
    await run(() => supabase!.rpc("set_model_visibility", {
      p_plan_id: target.id, p_global: nextGlobal,
    }), nextGlobal
      ? "Modelo global ligado: todo mundo vê e pode clonar, assinado por você."
      : "Modelo global desligado: voltou a ser só seu. Cópia já clonada continua com quem clonou.");
  };

  const confirmDeletePlan = async () => {
    const target = deleteTarget;
    if (!target) return;
    if (!canDeletePlan(
      planSharing(target),
      activeExecution?.plan_id === target.id, ownerId)) {
      setMessage(activeExecution?.plan_id === target.id
        ? "Pause a execução em uso antes de excluir a planilha."
        : "Esta planilha não pode ser excluída por você.");
      setDeleteTarget(null);
      return;
    }
    setBusy(true);
    const ok = await run(
      () => supabase!.rpc("delete_plan", { p_plan_id: target.id }),
      isModel(target)
        ? "Modelo excluído. Cópia já clonada continua com quem clonou."
        : "Planilha excluída. O histórico de cargas continua no Histórico.");
    setBusy(false);
    setDeleteTarget(null);
    if (ok && selectedPlanId === target.id) setSelectedPlanId(null);
  };

  const deleteExecution = async (execution: Execution) => {
    if (execution.status === "active") {
      setMessage("Pause ou arquive a execução em uso antes de excluir.");
      return;
    }
    if (recordsOfExecution(execution.id) > 0) {
      setMessage("Execução com registros não é apagada, para preservar o histórico. Arquive.");
      return;
    }
    if (!window.confirm("Excluir esta execução vazia?")) return;
    await run(
      () => supabase!.from("executions").delete().eq("id", execution.id),
      "Execução vazia excluída.");
  };

  const createPlan = async () => {
    if (!newName.trim() || newDays.length === 0) { setMessage("Dê um nome e escolha ao menos um dia."); return; }
    if (nameTaken(newName)) {
      setMessage("Já existe uma planilha sua com esse nome. Escolha outro.");
      return;
    }
    const { data, error: err } = await supabase!.from("plans")
      .insert({
        owner_id: ownerId, name: newName.trim(),
        draft: newKind === "own", kind: newKind,
        visibility: newKind === "model" && newGlobal
          ? "global" : "personal",
      }).select("id").single();
    if (err || !data) {
      setMessage(newKind === "model"
        ? "Não consegui criar o modelo." : "Não consegui criar a planilha.");
      return;
    }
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
    setShowCreate(false); setNewName(""); setNewGlobal(false);
    await reload(); setSelectedPlanId(data.id); setWeekNumber(1); setDayId(null);
    setMessage(newKind === "model"
      ? newGlobal
        ? "Modelo global criado: todo mundo vê e pode clonar, assinado por você."
        : "Modelo pessoal criado: só você vê. Ele salva a cada alteração."
      : "Rascunho criado. Ele salva a cada alteração.");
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


  const planActions = (target: Plan) => {
    // Modelo global de outra pessoa: só ver e criar a própria.
    if (isModel(target) && !isMine(target)) {
      return target.availability === "unavailable" ? [] : [
        { label: "Criar minha planilha",
          onClick: () => openNameModal({ kind: "from-model", plan: target }) },
      ];
    }
    if (isModel(target)) {
      return [
        ...(target.availability !== "unavailable" ? [
          { label: "Criar minha planilha",
            onClick: () => openNameModal({ kind: "from-model", plan: target }) },
        ] : []),
        { label: "Renomear",
          onClick: () => openNameModal({ kind: "rename", plan: target }) },
        { label: isGlobalModel(planSharing(target))
            ? "Desligar modelo global" : "Tornar modelo global",
          onClick: () => void toggleModelGlobal(target) },
        { label: "Excluir modelo", danger: true,
          onClick: () => setDeleteTarget(target) },
      ];
    }
    return [
      { label: "Renomear",
        onClick: () => openNameModal({ kind: "rename", plan: target }) },
      { label: "Duplicar com outro nome",
        onClick: () => openNameModal({ kind: "clone", plan: target }) },
      ...(canPublishAsModel(planSharing(target), ownerId) ? [
        { label: "Publicar como modelo",
          onClick: () => openNameModal({ kind: "publish", plan: target }) },
      ] : []),
      ...(isArchived(target)
        ? [{ label: "Desarquivar", onClick: () => void archivePlan(target, false) }]
        : [{ label: "Arquivar planilha", onClick: () => void archivePlan(target, true) }]),
      { label: "Excluir planilha", danger: true,
        onClick: () => setDeleteTarget(target) },
    ];
  };

  const renderPlanCard = (target: Plan) => {
    const pw = weeks.filter((w) => w.plan_id === target.id);
    const pd = days.filter((d) => d.plan_id === target.id);
    const pi = items.filter((i) => i.plan_id === target.id);
    const ownExecutions = executionsOf(target.id);
    const latest = ownExecutions[0] ?? null;
    const paused = ownExecutions.find((e) => e.status === "paused") ?? null;
    const week = latest ? executionWeek(latest) : null;
    return (
      <li key={target.id} className="card">
        <button className="item" onClick={() => openPlan(target)}>
          <span className="item-name">
            {target.name}
            {target.id === activePlanId && <span className="in-use-badge">em uso</span>}
          </span>
          <span className="hint">
            {target.availability === "unavailable"
              ? "indisponível"
              : `${pw.length} semana(s) · ${pd.length} dia(s) · ${pi.length} exercício(s) prescrito(s)`}
            {isModel(target)
              ? isGlobalModel(planSharing(target))
                ? " · modelo global" : " · modelo pessoal"
              : sectionOf(target) === "archived" ? " · arquivada"
              : target.draft ? " · rascunho" : " · pronta"}
          </span>
          {modelAuthorLabel(planSharing(target)) && (
            <span className="hint">
              {modelAuthorLabel(planSharing(target))}
            </span>
          )}
          {!isModel(target) && (
            <span className="hint">
              {latest
                ? `Execução ${EXECUTION_STATUS_LABEL[latest.status]}`
                  + (week ? ` · semana ${week}` : "")
                  + ` · início em ${fmtDate(latest.started_on)}`
                : "Sem execução ainda"}
            </span>
          )}
        </button>
        {isModel(target) && target.availability !== "unavailable" && (
          <button type="button" className="ghost" disabled={busy}
            onClick={() => openNameModal({ kind: "from-model", plan: target })}>
            Criar minha planilha
          </button>
        )}
        {sectionOf(target) === "own" && target.id === activePlanId && (
          <button type="button" className="ghost" onClick={onGoTraining}>
            Ir ao treino
          </button>
        )}
        {sectionOf(target) === "own"
          && target.id !== activePlanId && paused && (
          <button type="button" className="ghost" disabled={busy}
            onClick={() => requestResume(paused, target)}>
            Retomar
          </button>
        )}
        {!isModel(target) && isMine(target) && !isArchived(target)
          && target.id !== activePlanId && !paused
          && target.availability !== "unavailable" && (
          <button type="button" className="ghost" disabled={busy}
            onClick={() => requestStart(target)}>
            Iniciar
          </button>
        )}
        {!isModel(target) && isMine(target) && isArchived(target) && (
          <button type="button" className="ghost" disabled={busy}
            onClick={() => void archivePlan(target, false)}>
            Desarquivar
          </button>
        )}
        <ContextMenu label={`Ações de ${target.name}`}
          actions={planActions(target)} />
      </li>
    );
  };

  const renderManagementModals = () => (
    <>
      {nameModal && (
        <div className="confirm-overlay" onClick={() => setNameModal(null)}>
          <section className="confirm-sheet" role="dialog" aria-modal="true"
            aria-label={nameModal.kind === "rename"
              ? "Renomear planilha"
              : nameModal.kind === "from-model"
                ? "Criar minha planilha"
                : nameModal.kind === "publish"
                  ? "Publicar como modelo" : "Duplicar planilha"}
            onClick={(e) => e.stopPropagation()}>
            <h3>{nameModal.kind === "rename"
              ? "Renomear planilha"
              : nameModal.kind === "from-model"
                ? "Criar minha planilha"
                : nameModal.kind === "publish"
                  ? "Publicar como modelo" : "Duplicar planilha"}</h3>
            <p>{nameModal.kind === "from-model"
              ? `A partir do modelo ${nameModal.plan.name}. Dê um nome só seu: é esta planilha que você vai iniciar e adaptar.`
              : nameModal.kind === "publish"
                ? "Copia só a prescrição, sem registro nenhum. Você continua dono do modelo e pode editar depois; quem clonar não é afetado."
                : nameModal.kind === "clone"
                  ? "A cópia nasce com nome próprio, sem confundir com a original."
                  : "O histórico continua o mesmo; só o nome muda."}</p>
            <div className="form">
              <label>Nome da planilha
                <input value={nameValue} autoFocus
                  onChange={(e) => setNameValue(e.target.value)} />
              </label>
              {nameValue.trim() !== ""
                && nameTaken(nameValue,
                  nameModal.kind === "rename" ? nameModal.plan.id : undefined) && (
                <p className="missing">
                  Já existe uma planilha sua com esse nome. Escolha outro.
                </p>
              )}
              {nameModal.kind === "publish" && (
                <label className="switch-row">
                  <span>Modelo global (todo mundo vê e pode clonar, assinado por você)</span>
                  <input type="checkbox" role="switch"
                    aria-label="Modelo global"
                    checked={publishGlobal}
                    onChange={(e) => setPublishGlobal(e.target.checked)} />
                </label>
              )}
            </div>
            <div className="confirm-actions">
              <button type="button" disabled={busy || !nameValue.trim()
                || nameTaken(nameValue,
                  nameModal.kind === "rename" ? nameModal.plan.id : undefined)}
                onClick={() => void submitNameModal()}>
                {nameModal.kind === "rename" ? "Salvar nome"
                  : nameModal.kind === "publish" ? "Publicar modelo"
                  : "Criar planilha"}
              </button>
              <button type="button" className="ghost"
                onClick={() => setNameModal(null)}>Cancelar</button>
            </div>
          </section>
        </div>
      )}
      {switchAction && activeExecution && (
        <div className="confirm-overlay" onClick={() => setSwitchAction(null)}>
          <section className="confirm-sheet" role="dialog" aria-modal="true"
            aria-label="Pausar a planilha atual primeiro"
            onClick={(e) => e.stopPropagation()}>
            <h3>Pausar a planilha atual primeiro</h3>
            <p>
              Só uma planilha fica em uso por vez.{" "}
              <strong>{planById.get(activeExecution.plan_id)?.name ?? "A planilha atual"}</strong>{" "}
              está em uso e será pausada para{" "}
              {switchAction.kind === "start" ? "iniciar" : "retomar"}{" "}
              <strong>{switchAction.plan.name}</strong>.
              Pausar não apaga nada — dá para retomar depois de onde parou.
            </p>
            <div className="confirm-actions">
              <button type="button" disabled={busy} onClick={confirmSwitch}>
                Pausar atual e {switchAction.kind === "start" ? "iniciar" : "retomar"} outra
              </button>
              <button type="button" className="ghost"
                onClick={() => setSwitchAction(null)}>Cancelar</button>
            </div>
          </section>
        </div>
      )}
      {deleteTarget && (
        <div className="confirm-overlay" onClick={() => setDeleteTarget(null)}>
          <section className="confirm-sheet" role="dialog" aria-modal="true"
            aria-label={isModel(deleteTarget)
              ? "Excluir modelo" : "Excluir planilha"}
            onClick={(e) => e.stopPropagation()}>
            <h3>Excluir {deleteTarget.name}?</h3>
            <p>
              {isModel(deleteTarget)
                ? isGlobalModel(planSharing(deleteTarget))
                  ? "O modelo some para todo mundo. Cópia já clonada continua com quem clonou, sem mudar nada."
                  : "O modelo pessoal some da sua lista. Cópia já clonada continua com quem clonou."
                : "Some da gestão: a planilha, a prescrição e as execuções dela. Fica: o histórico de cargas, que é do exercício — os registros continuam no Histórico mesmo após excluir."}
            </p>
            {activeExecution?.plan_id === deleteTarget.id ? (
              <p className="missing">
                Esta planilha está em uso. Pause a execução antes de
                excluir.
              </p>
            ) : null}
            <div className="confirm-actions">
              <button type="button" className="danger" disabled={busy
                  || activeExecution?.plan_id === deleteTarget.id}
                onClick={() => void confirmDeletePlan()}>
                {isModel(deleteTarget) ? "Excluir modelo" : "Excluir planilha"}
              </button>
              <button type="button" className="ghost"
                onClick={() => setDeleteTarget(null)}>Cancelar</button>
            </div>
          </section>
        </div>
      )}
      {startTarget && (
        <div className="confirm-overlay" onClick={() => setStartTarget(null)}>
          <section className="confirm-sheet" role="dialog" aria-modal="true"
            aria-label="Iniciar execução"
            onClick={(e) => e.stopPropagation()}>
            <h3>Iniciar {startTarget.name}</h3>
            <div className="form">
              <label>Data de início
                <input type="date" value={startDate}
                  onChange={(e) => setStartDate(e.target.value)} />
              </label>
            </div>
            <div className="confirm-actions">
              <button type="button" disabled={busy || !startDate}
                onClick={() => void confirmStart()}>
                Iniciar execução
              </button>
              <button type="button" className="ghost"
                onClick={() => setStartTarget(null)}>Cancelar</button>
            </div>
          </section>
        </div>
      )}
    </>
  );


  const renderExecutionPanel = () => {
    if (!plan) return null;
    if (isModel(plan) && !planHasTrainingOf(plan.id)) {
      const author = modelAuthorLabel(planSharing(plan));
      return (
        <div className="card">
          <h3>{isGlobalModel(planSharing(plan))
            ? "Modelo global" : "Modelo pessoal"}</h3>
          <p className="hint">
            {author ? `${author}. ` : ""}
            {isMine(plan)
              ? "Você pode editar este modelo aqui mesmo; quem já clonou não é afetado. Para treinar, crie sua planilha a partir dele."
              : "Modelo de outra pessoa: só para ver e clonar. Para treinar, crie sua planilha a partir dele, com nome próprio."}
          </p>
          {isMine(plan) && (
            <label className="switch-row">
              <span>Modelo global (todo mundo vê e pode clonar, assinado por você)</span>
              <input type="checkbox" role="switch"
                aria-label="Modelo global"
                checked={isGlobalModel(planSharing(plan))}
                disabled={busy}
                onChange={() => void toggleModelGlobal(plan)} />
            </label>
          )}
          {plan.availability !== "unavailable" && (
            <button type="button" disabled={busy}
              onClick={() => openNameModal({ kind: "from-model", plan })}>
              Criar minha planilha
            </button>
          )}
        </div>
      );
    }
    const ownExecutions = executionsOf(plan.id);
    const paused = ownExecutions.find((e) => e.status === "paused") ?? null;
    const isActivePlan = activePlanId === plan.id;
    return (
      <div className="card">
        <div className="row-between">
          <h3>Execução</h3>
          {isActivePlan && <span className="in-use-badge">em uso</span>}
        </div>
        {ownExecutions.length === 0 && (
          <p className="hint">Nenhuma execução ainda.</p>
        )}
        {ownExecutions.map((execution) => {
          const week = executionWeek(execution);
          const recordCount = recordsOfExecution(execution.id);
          return (
            <div key={execution.id} className="row-between execution-row">
              <div>
                <p className="item-name">
                  {EXECUTION_STATUS_LABEL[execution.status]}
                  {week ? ` · semana ${week}` : ""}
                </p>
                <p className="hint">
                  Início em {fmtDate(execution.started_on)} · {recordCount} registro(s)
                </p>
              </div>
              <ContextMenu label={`Ações da execução ${EXECUTION_STATUS_LABEL[execution.status]}`}
                actions={[
                  ...(execution.status === "active" ? [
                    { label: "Ir ao treino", onClick: () => onGoTraining?.() },
                    { label: "Pausar execução",
                      onClick: () => void setExecutionStatus(execution, "paused") },
                  ] : []),
                  ...(execution.status === "paused" && !isArchived(plan) ? [
                    { label: "Retomar execução",
                      onClick: () => requestResume(execution, plan) },
                  ] : []),
                  ...(execution.status === "completed" && !isArchived(plan) ? [
                    { label: "Reativar execução",
                      onClick: () => requestResume(execution, plan) },
                  ] : []),
                  ...(execution.status !== "archived" ? [
                    { label: "Arquivar execução",
                      onClick: () => void setExecutionStatus(execution, "archived") },
                  ] : []),
                  ...(execution.status !== "active" && recordCount === 0 ? [
                    { label: "Excluir execução vazia", danger: true,
                      onClick: () => void deleteExecution(execution) },
                  ] : []),
                ]} />
            </div>
          );
        })}
        {!isArchived(plan) && plan.availability !== "unavailable" && (
          <div className="row">
            {isActivePlan ? (
              <button type="button" onClick={onGoTraining}>Ir ao treino</button>
            ) : paused ? (
              <>
                <button type="button" disabled={busy}
                  onClick={() => requestResume(paused, plan)}>
                  Retomar execução
                </button>
                <button type="button" className="ghost" disabled={busy}
                  onClick={() => requestStart(plan)}>
                  Iniciar nova execução
                </button>
              </>
            ) : (
              <button type="button" disabled={busy}
                onClick={() => requestStart(plan)}>
                {ownExecutions.length > 0 ? "Iniciar nova execução" : "Iniciar execução"}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  if (loading) return <p>Carregando as planilhas…</p>;
  if (error) return <p className="missing">{error}</p>;

  if (!plan) {
    const ownPlans = orderPlansActiveFirst(
      plans.filter((p) => sectionOf(p) === "own"), activePlanId);
    const myModelPlans = plans.filter((p) => sectionOf(p) === "my-model");
    const globalModelPlans = plans.filter(
      (p) => sectionOf(p) === "global-model");
    const archivedPlans = plans.filter((p) => sectionOf(p) === "archived");
    return (
      <section className="plans">
        <button className="primary-action" onClick={() => setShowCreate(!showCreate)}>
          {showCreate ? "Fechar" : "+ Nova planilha ou modelo"}
        </button>
        {message && <p className="hint" role="status">{message}</p>}
        {showCreate && (
          <div className="card form">
            <div className="chips" aria-label="Tipo">
              <button type="button"
                className={newKind === "own" ? "chip active" : "chip"}
                aria-pressed={newKind === "own"}
                onClick={() => setNewKind("own")}>Planilha</button>
              <button type="button"
                className={newKind === "model" ? "chip active" : "chip"}
                aria-pressed={newKind === "model"}
                onClick={() => setNewKind("model")}>Modelo</button>
            </div>
            <label>{newKind === "model" ? "Nome do modelo" : "Nome da planilha"}
              <input value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder={newKind === "model" ? "Meu modelo" : "Minha planilha"} />
            </label>
            {newKind === "model" && (
              <label className="switch-row">
                <span>Modelo global (todo mundo vê e pode clonar, assinado por você)</span>
                <input type="checkbox" role="switch"
                  aria-label="Modelo global"
                  checked={newGlobal}
                  onChange={(e) => setNewGlobal(e.target.checked)} />
              </label>
            )}
            {newName.trim() !== "" && nameTaken(newName) && (
              <p className="missing">
                Já existe uma planilha sua com esse nome. Escolha outro.
              </p>
            )}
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
            <button disabled={!newName.trim() || nameTaken(newName)}
              onClick={() => void createPlan()}>
              {newKind === "model" ? "Criar modelo" : "Criar rascunho"}
            </button>
          </div>
        )}

        <h2>Minhas planilhas</h2>
        {ownPlans.length === 0 && (
          <p className="hint">
            Nenhuma planilha sua ainda. Crie uma a partir de um modelo
            abaixo ou monte uma do zero.
          </p>
        )}
        <ul className="items">{ownPlans.map(renderPlanCard)}</ul>

        <h2>Meus modelos</h2>
        <p className="hint">
          Modelo seu, pessoal ou global: você edita quando quiser.
          Para treinar, crie sua planilha a partir dele.
        </p>
        {myModelPlans.length === 0 && (
          <p className="hint">
            Nenhum modelo seu ainda. Crie um do zero ou publique uma
            planilha sua como modelo.
          </p>
        )}
        <ul className="items">{myModelPlans.map(renderPlanCard)}</ul>

        <h2>Modelos globais</h2>
        <p className="hint">
          Modelos compartilhados por outras pessoas, assinados por
          quem criou. Dá para ver e clonar; editar, só o dono.
        </p>
        {globalModelPlans.length === 0 && (
          <p className="hint">Nenhum modelo global de outra pessoa por aqui.</p>
        )}
        <ul className="items">{globalModelPlans.map(renderPlanCard)}</ul>

        {archivedPlans.length > 0 && (
          <>
            <button type="button" className="ghost"
              aria-expanded={showArchived}
              onClick={() => setShowArchived(!showArchived)}>
              {showArchived ? "Ocultar arquivadas" : `Arquivadas (${archivedPlans.length})`}
            </button>
            {showArchived && (
              <ul className="items">{archivedPlans.map(renderPlanCard)}</ul>
            )}
          </>
        )}
        {renderManagementModals()}
      </section>
    );
  }

  const editable = canEditPlan(planSharing(plan), ownerId);
  const addCandidates = filterExercises(exercises, addQuery, addGroup).slice(0, 30);

  return (
    <section className="plans">
      <button className="back-link" onClick={() => setSelectedPlanId(null)}>← Planilhas</button>
      <div className="row-between">
        <h2>{plan.name}</h2>
        <ContextMenu label="Ações da planilha" actions={[
          ...planActions(plan),
          ...(editable && !isModel(plan) ? [
            { label: plan.draft ? "Marcar como pronta" : "Voltar para rascunho",
              onClick: () => void run(() => supabase!.from("plans").update({ draft: !plan.draft }).eq("id", plan.id)) },
          ] : []),
        ]} />
      </div>
      <p className="hint">
        {plan.availability === "unavailable"
          ? "Programa indisponível: sem prescrição para mostrar."
          : isModel(plan)
            ? isMine(plan)
              ? isGlobalModel(planSharing(plan))
                ? `Modelo global seu${modelAuthorLabel(planSharing(plan)) ? `, ${modelAuthorLabel(planSharing(plan))}` : ""}: todo mundo vê e pode clonar. Você edita aqui; cópia já clonada não muda.`
                : "Modelo pessoal seu: só você vê. Você edita aqui e pode tornar global quando quiser."
              : `Modelo global${modelAuthorLabel(planSharing(plan)) ? ` ${modelAuthorLabel(planSharing(plan))}` : ""}: veja a prescrição e crie sua planilha a partir dele para treinar.`
            : isArchived(plan)
              ? "Planilha arquivada. Desarquive para editar ou iniciar; o histórico continua guardado."
              : plan.draft ? "Rascunho — salva a cada alteração." : "Pronta."}
      </p>
      {message && <p className="hint" role="status">{message}</p>}
      {renderExecutionPanel()}
      {editable && (
        <Collapsible title={isModel(plan)
          ? "Configurações do modelo" : "Configurações da planilha"}>
          <div className="form">
            <label>Nome
              <input defaultValue={plan.name} key={plan.id}
                onBlur={(e) => {
                  const nextName = e.target.value.trim();
                  if (!nextName || nextName === plan.name) return;
                  if (nameTaken(nextName, plan.id)) {
                    setMessage("Já existe uma planilha sua com esse nome. Escolha outro.");
                    e.target.value = plan.name;
                    return;
                  }
                  void run(() => supabase!.from("plans").update({ name: nextName }).eq("id", plan.id), "Nome salvo.");
                }} />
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
              <h3>{DAY_LABELS[day.day_key].replace("-feira", "")}{(() => {
                const focus = dayFocusLabel(day.focus,
                  dayItems.map((i) => exerciseById.get(i.exercise_id)?.muscleGroup));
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
                      <div className="plan-item-head">
                        <MuscleIcon group={exercise?.muscleGroup} small />
                        <div className="plan-item-body">
                      <div className="row-between item-head">
                        <p className="item-name">
                          {idx + 1}. {item.display_name || exercise?.name}
                          {item.variation ? ` (${item.variation})` : ""}
                        </p>
                        <ContextMenu label={`Ações de ${item.display_name || exercise?.name}`} actions={[
                          ...(exercise && availableVideoSources(exercise.videos).length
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
                        {exercise?.muscleGroup ? `${exercise.muscleGroup} · ` : ""}
                        {prescriptionLabel({ sets: item.sets, repsLabel: item.reps_label, restMin: item.rest_min, restMax: item.rest_max })}
                      </p>
                      {techs.map((t) => (
                        <p key={t.techniqueId} className="hint">
                          ⚠️ {techniqueTagLabel(t)}
                        </p>
                      ))}
                      {item.note && <p className="hint">{item.note}</p>}
                        </div>
                      </div>
                      {videoItemId === item.id && exercise && (
                        <VideoPlayer videos={exercise.videos} title={exercise.name} />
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
                            <button className="item item-with-icon" onClick={() => void addItem(e)}>
                              <MuscleIcon group={e.muscleGroup} small />
                              <span className="item-text">
                                <span className="item-name">+ {e.name}</span>
                                <span className="hint">{e.muscleGroup}</span>
                              </span>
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
        </>
      )}
      {renderManagementModals()}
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
