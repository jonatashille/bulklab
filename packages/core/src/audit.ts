// Auditoria (29/12/2026): regras puras do que é registrado, com que
// criticidade, como a frase legível é montada e como os filtros se
// combinam. Quem grava é o banco (trigger/RPC na migração de
// auditoria); série salva não entra — só ações importantes. A tela
// de Auditoria é só do dono; usuário comum nem vê a entrada.
import { normalizeText } from "./catalog.js";
import { weekdayLabel } from "./plans.js";

export type AuditAction =
  | "invite_created" | "invite_revoked" | "first_access"
  | "model_global_on" | "model_global_off"
  | "plan_cloned" | "execution_started" | "execution_paused"
  | "execution_resumed" | "plan_created" | "model_created"
  | "model_published" | "model_edited"
  | "plan_deleted" | "model_deleted" | "record_deleted"
  | "maximum_reset" | "extra_exercise_added"
  | "extra_exercise_deleted" | "notifications_enabled"
  | "notifications_disabled"
  | "catalog_exercise_created" | "catalog_exercise_edited"
  | "catalog_exercise_deleted" | "catalog_exercise_global_on"
  | "catalog_exercise_global_off"
  | "catalog_technique_created" | "catalog_technique_edited"
  | "catalog_technique_deleted" | "catalog_technique_global_on"
  | "catalog_technique_global_off";

export type AuditFeature =
  | "acessos" | "modelos" | "planilhas" | "catalogo" | "exclusoes";
export type AuditSeverity = "normal" | "atencao" | "critico";

export interface AuditEvent {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  actorName: string | null;
  action: AuditAction;
  feature: AuditFeature;
  severity: AuditSeverity;
  itemType: string | null;
  itemId: string | null;
  itemName: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

interface AuditActionMeta {
  feature: AuditFeature;
  severity: AuditSeverity;
}

/**
 * Funcionalidade e criticidade de cada ação (desenho fechado com o
 * dono): normal é uso comum; atenção é acesso e exposição de
 * modelo; crítico é o que apaga ou reseta referência. Exclusão e
 * reset moram no filtro "Exclusões", seja planilha, modelo,
 * registro, máxima ou item do catálogo. O banco grava os mesmos
 * valores; aqui é a regra canônica que a tela e os testes seguem.
 */
export const AUDIT_ACTION_META: Record<AuditAction, AuditActionMeta> = {
  invite_created: { feature: "acessos", severity: "atencao" },
  invite_revoked: { feature: "acessos", severity: "atencao" },
  first_access: { feature: "acessos", severity: "atencao" },
  model_global_on: { feature: "modelos", severity: "atencao" },
  model_global_off: { feature: "modelos", severity: "atencao" },
  plan_cloned: { feature: "planilhas", severity: "normal" },
  execution_started: { feature: "planilhas", severity: "normal" },
  execution_paused: { feature: "planilhas", severity: "normal" },
  execution_resumed: { feature: "planilhas", severity: "normal" },
  plan_created: { feature: "planilhas", severity: "normal" },
  model_created: { feature: "modelos", severity: "normal" },
  model_published: { feature: "modelos", severity: "normal" },
  model_edited: { feature: "modelos", severity: "normal" },
  plan_deleted: { feature: "exclusoes", severity: "critico" },
  model_deleted: { feature: "exclusoes", severity: "critico" },
  record_deleted: { feature: "exclusoes", severity: "critico" },
  maximum_reset: { feature: "exclusoes", severity: "critico" },
  extra_exercise_added: { feature: "planilhas", severity: "normal" },
  extra_exercise_deleted: { feature: "exclusoes", severity: "critico" },
  notifications_enabled: { feature: "acessos", severity: "normal" },
  notifications_disabled: { feature: "acessos", severity: "normal" },
  // Catálogo: criar/editar é uso comum; ligar/desligar o global é
  // exposição (atenção, como modelo); excluir/arquivar é crítico e
  // mora em Exclusões, como toda exclusão.
  catalog_exercise_created: { feature: "catalogo", severity: "normal" },
  catalog_exercise_edited: { feature: "catalogo", severity: "normal" },
  catalog_exercise_deleted: { feature: "exclusoes", severity: "critico" },
  catalog_exercise_global_on: { feature: "catalogo", severity: "atencao" },
  catalog_exercise_global_off: { feature: "catalogo", severity: "atencao" },
  catalog_technique_created: { feature: "catalogo", severity: "normal" },
  catalog_technique_edited: { feature: "catalogo", severity: "normal" },
  catalog_technique_deleted: { feature: "exclusoes", severity: "critico" },
  catalog_technique_global_on: { feature: "catalogo", severity: "atencao" },
  catalog_technique_global_off: { feature: "catalogo", severity: "atencao" },
};

/** Meta da ação; ação desconhecida (banco mais novo) cai em normal. */
export function auditActionMeta(action: string): AuditActionMeta {
  return AUDIT_ACTION_META[action as AuditAction]
    ?? { feature: "planilhas", severity: "normal" };
}

/** Só o dono (admin) vê a auditoria, inclusive o que os outros fizeram. */
export function canViewAudit(isAdmin: boolean): boolean {
  return isAdmin;
}

export const AUDIT_FEATURE_LABELS: Record<AuditFeature, string> = {
  acessos: "Acessos",
  modelos: "Modelos",
  planilhas: "Planilhas",
  catalogo: "Catálogo",
  exclusoes: "Exclusões",
};

export const AUDIT_SEVERITY_LABELS: Record<AuditSeverity, string> = {
  normal: "Normal",
  atencao: "Atenção",
  critico: "Crítico",
};

export type AuditFeatureFilter = "all" | AuditFeature;
export type AuditSeverityFilter = "all" | "attention_critical" | "critical";

export const AUDIT_FEATURE_FILTERS: {
  key: AuditFeatureFilter; label: string;
}[] = [
  { key: "all", label: "Tudo" },
  { key: "acessos", label: "Acessos" },
  { key: "modelos", label: "Modelos" },
  { key: "planilhas", label: "Planilhas" },
  { key: "catalogo", label: "Catálogo" },
  { key: "exclusoes", label: "Exclusões" },
];

export const AUDIT_SEVERITY_FILTERS: {
  key: AuditSeverityFilter; label: string;
}[] = [
  { key: "all", label: "Todas" },
  { key: "attention_critical", label: "Atenção e crítico" },
  { key: "critical", label: "Só crítico" },
];

// ------------------------------------------------------------------
// Período (auditoria e Histórico de Treino usam a mesma regra).
// ------------------------------------------------------------------

export type DatePreset = "all" | "today" | "last7" | "last30" | "custom";

export const DATE_PRESET_OPTIONS: { key: DatePreset; label: string }[] = [
  { key: "all", label: "Tudo" },
  { key: "today", label: "Hoje" },
  { key: "last7", label: "7 dias" },
  { key: "last30", label: "30 dias" },
  { key: "custom", label: "Personalizado" },
];

/** Intervalo de datas [from, toExclusive); null é ponta aberta. */
export interface DateRange {
  from: string | null;
  toExclusive: string | null;
}

/** Data local de hoje em AAAA-MM-DD (fuso do aparelho). */
export function localTodayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Soma dias a uma data AAAA-MM-DD, sem fuso no caminho. */
export function addDaysIso(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function validIsoDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return addDaysIso(value, 0) === value ? value : null;
}

/**
 * Período do filtro: Hoje é só hoje; 7/30 dias incluem hoje
 * (últimos 7/30 dias); personalizado inclui as duas pontas, ponta
 * vazia fica aberta e pontas trocadas são endireitadas. Tudo não
 * corta nada.
 */
export function resolveDateRange(
  preset: DatePreset,
  todayIso: string,
  customFrom?: string | null,
  customTo?: string | null,
): DateRange {
  if (preset === "today") {
    return { from: todayIso, toExclusive: addDaysIso(todayIso, 1) };
  }
  if (preset === "last7" || preset === "last30") {
    const days = preset === "last7" ? 7 : 30;
    return {
      from: addDaysIso(todayIso, -(days - 1)),
      toExclusive: addDaysIso(todayIso, 1),
    };
  }
  if (preset === "custom") {
    const from = validIsoDate(customFrom);
    const to = validIsoDate(customTo);
    if (from && to && from > to) {
      return { from: to, toExclusive: addDaysIso(from, 1) };
    }
    return { from, toExclusive: to ? addDaysIso(to, 1) : null };
  }
  return { from: null, toExclusive: null };
}

/** A data (AAAA-MM-DD ou instante ISO) cai no período? */
export function isIsoDateInRange(iso: string, range: DateRange): boolean {
  const day = iso.slice(0, 10);
  if (range.from && day < range.from) return false;
  if (range.toExclusive && day >= range.toExclusive) return false;
  return true;
}

// ------------------------------------------------------------------
// Frase legível de cada evento.
// ------------------------------------------------------------------

/** Quem fez: nome da conta, senão e-mail, senão "Alguém". */
export function auditActorLabel(event: AuditEvent): string {
  const name = event.actorName?.trim();
  if (name) return name;
  const email = event.actorEmail?.trim();
  return email ? email : "Alguém";
}

/** Inicial do avatar da lista de auditoria. */
export function auditInitial(event: AuditEvent): string {
  return auditActorLabel(event).charAt(0).toUpperCase();
}

function detailText(event: AuditEvent, key: string): string | null {
  const value = event.details[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim() : null;
}

function itemLabel(event: AuditEvent, fallback: string): string {
  const name = event.itemName?.trim();
  return name ? name : fallback;
}

function fmtIsoDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

/**
 * Frase do evento, gerada sempre do mesmo jeito a partir dos
 * campos gravados pelo banco: "Jonatas Hille ligou o global do
 * modelo Protocol Black". Antes/depois resumido entra quando faz
 * sentido (nome antigo, origem do clone, combinação da máxima).
 */
export function auditSummary(event: AuditEvent): string {
  const who = auditActorLabel(event);
  const item = itemLabel(event, "sem nome");
  switch (event.action) {
    case "invite_created":
      return event.details.reactivated === true
        ? `${who} reconvidou ${item}`
        : `${who} convidou ${item}`;
    case "invite_revoked":
      return `${who} revogou o acesso de ${item}`;
    case "first_access":
      return `${who} entrou pela primeira vez`;
    case "model_global_on":
      return `${who} ligou o global do modelo ${item}`;
    case "model_global_off":
      return `${who} desligou o global do modelo ${item}`;
    case "plan_cloned": {
      const source = detailText(event, "source_name");
      const sourceKind = detailText(event, "source_kind") === "model"
        ? "o modelo" : "a planilha";
      return source
        ? `${who} clonou ${sourceKind} ${source} como ${item}`
        : `${who} clonou uma planilha como ${item}`;
    }
    case "execution_started":
      return `${who} iniciou a execução da planilha ${item}`;
    case "execution_paused":
      return `${who} pausou a execução da planilha ${item}`;
    case "execution_resumed":
      return `${who} retomou a execução da planilha ${item}`;
    case "plan_created":
      return `${who} criou a planilha ${item}`;
    case "model_created":
      return detailText(event, "visibility") === "global"
        ? `${who} criou o modelo ${item} (global)`
        : `${who} criou o modelo ${item}`;
    case "model_published": {
      const source = detailText(event, "source_name");
      const global = detailText(event, "visibility") === "global"
        ? " global" : "";
      return source
        ? `${who} publicou a planilha ${source} como modelo${global} ${item}`
        : `${who} publicou o modelo${global} ${item}`;
    }
    case "model_edited": {
      const before = detailText(event, "name_before");
      return before && before !== item
        ? `${who} editou o modelo ${before} (agora ${item})`
        : `${who} editou o modelo ${item}`;
    }
    case "plan_deleted":
      return `${who} excluiu a planilha ${item}`;
    case "model_deleted":
      return `${who} excluiu o modelo ${item}`;
    case "record_deleted": {
      const recordedOn = detailText(event, "recorded_on");
      const plan = detailText(event, "plan_name");
      const when = recordedOn ? ` de ${fmtIsoDate(recordedOn)}` : "";
      const where = plan ? ` (${plan})` : "";
      return `${who} apagou o registro de ${item}${when}${where}`;
    }
    case "extra_exercise_added": {
      const plan = detailText(event, "plan_name");
      return plan
        ? `${who} adicionou o exercício extra ${item} ao dia (${plan})`
        : `${who} adicionou o exercício extra ${item} ao dia`;
    }
    case "extra_exercise_deleted": {
      const plan = detailText(event, "plan_name");
      return plan
        ? `${who} removeu o exercício extra ${item} do dia (${plan})`
        : `${who} removeu o exercício extra ${item} do dia`;
    }
    case "notifications_enabled":
      return `${who} ativou as notificações do treino do dia`;
    case "notifications_disabled":
      return `${who} desativou as notificações do treino do dia`;
    case "maximum_reset": {
      const combo = detailText(event, "combo_label");
      return combo
        ? `${who} resetou a máxima de ${item} (${combo})`
        : `${who} resetou a máxima de ${item}`;
    }
    case "catalog_exercise_created":
    case "catalog_technique_created": {
      const noun = event.action === "catalog_exercise_created"
        ? "o exercício" : "a técnica";
      return detailText(event, "visibility") === "global"
        ? `${who} criou ${noun} ${item} (global)`
        : `${who} criou ${noun} ${item}`;
    }
    case "catalog_exercise_edited":
    case "catalog_technique_edited": {
      const noun = event.action === "catalog_exercise_edited"
        ? "o exercício" : "a técnica";
      const before = detailText(event, "name_before");
      return before && before !== item
        ? `${who} editou ${noun} ${before} (agora ${item})`
        : `${who} editou ${noun} ${item}`;
    }
    case "catalog_exercise_deleted":
    case "catalog_technique_deleted": {
      const noun = event.action === "catalog_exercise_deleted"
        ? "o exercício" : "a técnica";
      // Em uso em planilha/registro não apaga: arquiva.
      return event.details.archived === true
        ? `${who} arquivou ${noun} ${item} (estava em uso)`
        : `${who} excluiu ${noun} ${item}`;
    }
    case "catalog_exercise_global_on":
    case "catalog_technique_global_on": {
      const noun = event.action === "catalog_exercise_global_on"
        ? "do exercício" : "da técnica";
      return `${who} ligou o global ${noun} ${item}`;
    }
    case "catalog_exercise_global_off":
    case "catalog_technique_global_off": {
      const noun = event.action === "catalog_exercise_global_off"
        ? "do exercício" : "da técnica";
      return `${who} desligou o global ${noun} ${item}`;
    }
    default:
      return `${who} fez uma ação em ${item}`;
  }
}

// ------------------------------------------------------------------
// Filtros combinados e agrupamento por dia.
// ------------------------------------------------------------------

export interface AuditFilters {
  feature: AuditFeatureFilter;
  severity: AuditSeverityFilter;
  range: DateRange;
  /** E-mail exato da pessoa, ou null para todas. */
  actorEmail: string | null;
  /** Busca livre: nome de planilha/modelo, e-mail, frase. */
  query: string;
}

/** Dia local (AAAA-MM-DD) de um instante ISO, no fuso do aparelho. */
export function auditDayKey(createdAt: string): string {
  return localTodayIso(new Date(createdAt));
}

function severityMatches(
  severity: AuditSeverity, filter: AuditSeverityFilter,
): boolean {
  if (filter === "critical") return severity === "critico";
  if (filter === "attention_critical") return severity !== "normal";
  return true;
}

/**
 * Filtros da auditoria combinados (E lógico): funcionalidade,
 * criticidade, período pelo dia local, pessoa e busca sem acento
 * nem caixa sobre frase, item e conta de quem fez. A tela pede a
 * página já filtrada ao banco com a mesma semântica; esta é a
 * regra pura dela.
 */
export function filterAuditEvents(
  events: AuditEvent[], filters: AuditFilters,
): AuditEvent[] {
  const query = normalizeText(filters.query);
  const actor = filters.actorEmail?.trim().toLowerCase() || null;
  return events.filter((event) => {
    if (filters.feature !== "all" && event.feature !== filters.feature) {
      return false;
    }
    if (!severityMatches(event.severity, filters.severity)) return false;
    if (!isIsoDateInRange(auditDayKey(event.createdAt), filters.range)) {
      return false;
    }
    if (actor && (event.actorEmail ?? "").toLowerCase() !== actor) {
      return false;
    }
    if (query) {
      const haystack = normalizeText([
        auditSummary(event),
        event.actorName ?? "",
        event.actorEmail ?? "",
        event.itemName ?? "",
        AUDIT_FEATURE_LABELS[event.feature],
        AUDIT_SEVERITY_LABELS[event.severity],
      ].join(" "));
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export interface AuditDayGroup {
  dayKey: string;
  label: string;
  events: AuditEvent[];
}

/**
 * Lista agrupada por dia local, na ordem recebida (mais recente
 * primeiro): "Hoje", "Ontem" ou "Terça-feira · 29/12/2026".
 */
export function groupAuditEventsByDay(
  events: AuditEvent[], todayIso: string,
): AuditDayGroup[] {
  const yesterday = addDaysIso(todayIso, -1);
  const groups: AuditDayGroup[] = [];
  for (const event of events) {
    const dayKey = auditDayKey(event.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.dayKey === dayKey) {
      last.events.push(event);
      continue;
    }
    const label = dayKey === todayIso ? "Hoje"
      : dayKey === yesterday ? "Ontem"
      : `${weekdayLabel(dayKey)} · ${fmtIsoDate(dayKey)}`;
    groups.push({ dayKey, label, events: [event] });
  }
  return groups;
}
