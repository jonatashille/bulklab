import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUDIT_FEATURE_FILTERS, AUDIT_SEVERITY_FILTERS, AUDIT_SEVERITY_LABELS,
  auditInitial, auditSummary, canViewAudit, groupAuditEventsByDay,
  localTodayIso, resolveDateRange,
  type AuditEvent, type AuditFeatureFilter, type AuditSeverityFilter,
  type DatePreset,
} from "@bulklab/core";
import { supabase } from "./supabase";
import { DateFilter } from "./ui";

// Tela de Auditoria (29/12/2026), aberta pela entrada no Perfil,
// só para o dono: quem fez o quê, do mais recente ao mais antigo,
// agrupado por dia. Quem decide é o banco (is_app_admin + RLS +
// RPC list_audit_events com filtros e paginação); aqui a tela nem
// aparece para convidado comum. Série salva não entra — só ações
// importantes, gravadas por trigger no banco.

const PAGE_SIZE = 50;

interface AuditRow {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  action: AuditEvent["action"];
  feature: AuditEvent["feature"];
  severity: AuditEvent["severity"];
  item_type: string | null;
  item_id: string | null;
  item_name: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
  total_count: number;
}

interface ActorRow {
  actor_email: string;
  actor_name: string | null;
  event_count: number;
}

function toEvent(row: AuditRow): AuditEvent {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    actorName: row.actor_name,
    action: row.action,
    feature: row.feature,
    severity: row.severity,
    itemType: row.item_type,
    itemId: row.item_id,
    itemName: row.item_name,
    details: row.details ?? {},
    createdAt: row.created_at,
  };
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit", minute: "2-digit",
  });
}

/** Detalhe curto embaixo da frase, quando o banco guardou um. */
function detailLine(event: AuditEvent): string | null {
  const changes = event.details.changes;
  const lastChange = event.details.last_change;
  if (typeof changes === "number" && changes > 1
      && typeof lastChange === "string") {
    return `${changes} alterações agrupadas · última: ${lastChange}`;
  }
  return null;
}

export default function Audit() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [actors, setActors] = useState<ActorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [feature, setFeature] = useState<AuditFeatureFilter>("all");
  const [severity, setSeverity] = useState<AuditSeverityFilter>("all");
  const [preset, setPreset] = useState<DatePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [actor, setActor] = useState("");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");

  const requestRef = useRef(0);

  // Busca com respiro: não chama o banco a cada tecla.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput), 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const fetchPage = useCallback(async (offset: number) => {
    if (!supabase) return;
    const request = ++requestRef.current;
    const range = resolveDateRange(preset, localTodayIso(),
      customFrom, customTo);
    const toTimestamp = (isoDate: string | null) => isoDate
      ? new Date(`${isoDate}T00:00:00`).toISOString() : null;
    const { data, error: rpcError } = await supabase.rpc(
      "list_audit_events", {
        p_feature: feature === "all" ? null : feature,
        p_severity: severity === "all" ? null : severity,
        p_from: toTimestamp(range.from),
        p_to: toTimestamp(range.toExclusive),
        p_actor_email: actor || null,
        p_search: query.trim() || null,
        p_limit: PAGE_SIZE,
        p_offset: offset,
      });
    if (request !== requestRef.current) return;
    if (rpcError) {
      setError("Não consegui carregar a auditoria agora.");
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    const rows = (data ?? []) as AuditRow[];
    setError(null);
    setTotal(rows[0]?.total_count ?? 0);
    setEvents((previous) => offset === 0
      ? rows.map(toEvent)
      : [...previous, ...rows.map(toEvent)]);
    setLoading(false);
    setLoadingMore(false);
  }, [feature, severity, preset, customFrom, customTo, actor, query]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.rpc("is_app_admin");
      if (cancelled) return;
      const admin = data === true;
      setIsAdmin(admin);
      if (!canViewAudit(admin)) {
        setLoading(false);
        return;
      }
      const { data: actorRows } = await supabase.rpc("audit_actors");
      if (!cancelled) setActors((actorRows ?? []) as ActorRow[]);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!canViewAudit(isAdmin === true)) return;
    setLoading(true);
    void fetchPage(0);
  }, [isAdmin, fetchPage]);

  if (!canViewAudit(isAdmin === true)) return null;

  const filtersActive = feature !== "all" || severity !== "all"
    || preset !== "all" || actor !== "" || query.trim() !== "";
  const clearFilters = () => {
    setFeature("all");
    setSeverity("all");
    setPreset("all");
    setCustomFrom("");
    setCustomTo("");
    setActor("");
    setQueryInput("");
    setQuery("");
  };
  const groups = groupAuditEventsByDay(events, localTodayIso());
  const hasMore = events.length < total;

  return (
    <section className="audit" aria-label="Auditoria">
      <p className="hint">
        Quem fez o quê no app, do mais recente ao mais antigo.
        Série salva não entra aqui — só ações importantes.
      </p>
      <input className="search" value={queryInput}
        onChange={(event) => setQueryInput(event.target.value)}
        placeholder="Buscar por planilha, modelo ou e-mail…"
        aria-label="Buscar na auditoria" />
      <div className="chips" role="group" aria-label="Funcionalidade">
        {AUDIT_FEATURE_FILTERS.map((option) => (
          <button key={option.key} type="button"
            className={feature === option.key ? "chip active" : "chip"}
            aria-pressed={feature === option.key}
            onClick={() => setFeature(option.key)}>
            {option.label}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Criticidade">
        {AUDIT_SEVERITY_FILTERS.map((option) => (
          <button key={option.key} type="button"
            className={severity === option.key ? "chip active" : "chip"}
            aria-pressed={severity === option.key}
            onClick={() => setSeverity(option.key)}>
            {option.label}
          </button>
        ))}
      </div>
      <DateFilter
        preset={preset} onPreset={setPreset}
        customFrom={customFrom} customTo={customTo}
        onCustom={(from, to) => { setCustomFrom(from); setCustomTo(to); }}
        label="Período da auditoria" />
      <label className="audit-person">
        Pessoa
        <select value={actor} aria-label="Pessoa"
          onChange={(event) => setActor(event.target.value)}>
          <option value="">Todas as pessoas</option>
          {actors.map((person) => (
            <option key={person.actor_email} value={person.actor_email}>
              {person.actor_name
                ? `${person.actor_name} (${person.actor_email})`
                : person.actor_email}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <div className="audit-error" role="alert">
          <p>{error}</p>
          <button type="button" className="ghost"
            onClick={() => { setLoading(true); void fetchPage(0); }}>
            Tentar de novo
          </button>
        </div>
      )}
      {loading ? (
        <p className="hint">Carregando auditoria…</p>
      ) : !error && total === 0 ? (
        <div className="audit-empty">
          {filtersActive ? (
            <>
              <p className="hint">Nenhum evento com esses filtros.</p>
              <button type="button" className="ghost" onClick={clearFilters}>
                Limpar filtros
              </button>
            </>
          ) : (
            <p className="hint">
              Nenhum evento ainda. A auditoria começa a partir de
              agora: convites, modelos, planilhas e exclusões vão
              aparecer aqui. O que aconteceu antes não é inventado.
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="hint" role="status">
            {total} evento(s){filtersActive ? " com esses filtros" : ""}
          </p>
          {groups.map((group) => (
            <div key={group.dayKey} className="audit-day">
              <h3 className="audit-day-title">{group.label}</h3>
              <ul className="audit-list">
                {group.events.map((event) => (
                  <li key={event.id} className="audit-item">
                    <span className="audit-avatar" aria-hidden="true">
                      {auditInitial(event)}
                    </span>
                    <div className="audit-body">
                      <p className="audit-summary">{auditSummary(event)}</p>
                      <p className="hint">
                        {event.actorEmail ? `${event.actorEmail} · ` : ""}
                        {fmtTime(event.createdAt)}
                        {detailLine(event) ? ` · ${detailLine(event)}` : ""}
                      </p>
                    </div>
                    {event.severity !== "normal" && (
                      <span className={`audit-badge audit-badge-${event.severity}`}>
                        {AUDIT_SEVERITY_LABELS[event.severity]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {hasMore && (
            <button type="button" className="ghost audit-more"
              disabled={loadingMore}
              onClick={() => {
                setLoadingMore(true);
                void fetchPage(events.length);
              }}>
              {loadingMore ? "Carregando…" : "Carregar mais"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
