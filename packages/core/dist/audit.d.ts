export type AuditAction = "invite_created" | "invite_revoked" | "first_access" | "model_global_on" | "model_global_off" | "plan_cloned" | "execution_started" | "execution_paused" | "execution_resumed" | "plan_created" | "model_created" | "model_published" | "model_edited" | "plan_deleted" | "model_deleted" | "record_deleted" | "maximum_reset" | "extra_exercise_added" | "extra_exercise_deleted" | "notifications_enabled" | "notifications_disabled" | "catalog_exercise_created" | "catalog_exercise_edited" | "catalog_exercise_deleted" | "catalog_exercise_global_on" | "catalog_exercise_global_off" | "catalog_technique_created" | "catalog_technique_edited" | "catalog_technique_deleted" | "catalog_technique_global_on" | "catalog_technique_global_off";
export type AuditFeature = "acessos" | "modelos" | "planilhas" | "catalogo" | "exclusoes";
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
export declare const AUDIT_ACTION_META: Record<AuditAction, AuditActionMeta>;
/** Meta da ação; ação desconhecida (banco mais novo) cai em normal. */
export declare function auditActionMeta(action: string): AuditActionMeta;
/** Só o dono (admin) vê a auditoria, inclusive o que os outros fizeram. */
export declare function canViewAudit(isAdmin: boolean): boolean;
export declare const AUDIT_FEATURE_LABELS: Record<AuditFeature, string>;
export declare const AUDIT_SEVERITY_LABELS: Record<AuditSeverity, string>;
export type AuditFeatureFilter = "all" | AuditFeature;
export type AuditSeverityFilter = "all" | "attention_critical" | "critical";
export declare const AUDIT_FEATURE_FILTERS: {
    key: AuditFeatureFilter;
    label: string;
}[];
export declare const AUDIT_SEVERITY_FILTERS: {
    key: AuditSeverityFilter;
    label: string;
}[];
export type DatePreset = "all" | "today" | "last7" | "last30" | "custom";
export declare const DATE_PRESET_OPTIONS: {
    key: DatePreset;
    label: string;
}[];
/** Intervalo de datas [from, toExclusive); null é ponta aberta. */
export interface DateRange {
    from: string | null;
    toExclusive: string | null;
}
/** Data local de hoje em AAAA-MM-DD (fuso do aparelho). */
export declare function localTodayIso(now?: Date): string;
/** Soma dias a uma data AAAA-MM-DD, sem fuso no caminho. */
export declare function addDaysIso(isoDate: string, days: number): string;
/**
 * Período do filtro: Hoje é só hoje; 7/30 dias incluem hoje
 * (últimos 7/30 dias); personalizado inclui as duas pontas, ponta
 * vazia fica aberta e pontas trocadas são endireitadas. Tudo não
 * corta nada.
 */
export declare function resolveDateRange(preset: DatePreset, todayIso: string, customFrom?: string | null, customTo?: string | null): DateRange;
/** A data (AAAA-MM-DD ou instante ISO) cai no período? */
export declare function isIsoDateInRange(iso: string, range: DateRange): boolean;
/** Quem fez: nome da conta, senão e-mail, senão "Alguém". */
export declare function auditActorLabel(event: AuditEvent): string;
/** Inicial do avatar da lista de auditoria. */
export declare function auditInitial(event: AuditEvent): string;
/**
 * Frase do evento, gerada sempre do mesmo jeito a partir dos
 * campos gravados pelo banco: "Jonatas Hille ligou o global do
 * modelo Protocol Black". Antes/depois resumido entra quando faz
 * sentido (nome antigo, origem do clone, combinação da máxima).
 */
export declare function auditSummary(event: AuditEvent): string;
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
export declare function auditDayKey(createdAt: string): string;
/**
 * Filtros da auditoria combinados (E lógico): funcionalidade,
 * criticidade, período pelo dia local, pessoa e busca sem acento
 * nem caixa sobre frase, item e conta de quem fez. A tela pede a
 * página já filtrada ao banco com a mesma semântica; esta é a
 * regra pura dela.
 */
export declare function filterAuditEvents(events: AuditEvent[], filters: AuditFilters): AuditEvent[];
export interface AuditDayGroup {
    dayKey: string;
    label: string;
    events: AuditEvent[];
}
/**
 * Lista agrupada por dia local, na ordem recebida (mais recente
 * primeiro): "Hoje", "Ontem" ou "Terça-feira · 29/12/2026".
 */
export declare function groupAuditEventsByDay(events: AuditEvent[], todayIso: string): AuditDayGroup[];
export {};
