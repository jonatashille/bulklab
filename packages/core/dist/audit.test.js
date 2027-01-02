import { describe, expect, it } from "vitest";
import { AUDIT_ACTION_META, AUDIT_FEATURE_FILTERS, AUDIT_FEATURE_LABELS, AUDIT_SEVERITY_FILTERS, AUDIT_SEVERITY_LABELS, DATE_PRESET_OPTIONS, addDaysIso, auditActionMeta, auditActorLabel, auditDayKey, auditInitial, auditSummary, canViewAudit, filterAuditEvents, groupAuditEventsByDay, isIsoDateInRange, localTodayIso, resolveDateRange, } from "./audit.js";
function event(partial = {}) {
    const action = partial.action ?? "plan_created";
    const meta = AUDIT_ACTION_META[action]
        ?? { feature: "planilhas", severity: "normal" };
    return {
        id: "evt-1",
        actorId: "user-1",
        actorEmail: "jonatas@example.com",
        actorName: "Jonatas Hille",
        action,
        feature: meta.feature,
        severity: meta.severity,
        itemType: "plan",
        itemId: "plan-1",
        itemName: "Protocol Black",
        details: {},
        // Meio-dia UTC: o dia local é o mesmo em qualquer fuso do Brasil/CI.
        createdAt: "2026-12-29T15:00:00.000Z",
        ...partial,
    };
}
describe("criticidade e funcionalidade por ação", () => {
    it("normal: clonar, execução, criar, publicar e editar modelo", () => {
        const normal = [
            "plan_cloned", "execution_started", "execution_paused",
            "execution_resumed", "plan_created", "model_created",
            "model_published", "model_edited", "extra_exercise_added",
            "notifications_enabled", "notifications_disabled",
        ];
        for (const action of normal) {
            expect(AUDIT_ACTION_META[action].severity).toBe("normal");
        }
        expect(AUDIT_ACTION_META.plan_cloned.feature).toBe("planilhas");
        expect(AUDIT_ACTION_META.model_created.feature).toBe("modelos");
        expect(AUDIT_ACTION_META.model_edited.feature).toBe("modelos");
        expect(AUDIT_ACTION_META.notifications_enabled.feature).toBe("acessos");
    });
    it("atenção: convidar, revogar, primeiro acesso e global", () => {
        const attention = [
            "invite_created", "invite_revoked", "first_access",
            "model_global_on", "model_global_off",
        ];
        for (const action of attention) {
            expect(AUDIT_ACTION_META[action].severity).toBe("atencao");
        }
        expect(AUDIT_ACTION_META.invite_created.feature).toBe("acessos");
        expect(AUDIT_ACTION_META.first_access.feature).toBe("acessos");
        expect(AUDIT_ACTION_META.model_global_on.feature).toBe("modelos");
    });
    it("crítico: excluir, apagar registro e reset de máxima", () => {
        const critical = [
            "plan_deleted", "model_deleted", "record_deleted", "maximum_reset",
            "extra_exercise_deleted",
        ];
        for (const action of critical) {
            expect(AUDIT_ACTION_META[action]).toEqual({
                feature: "exclusoes", severity: "critico",
            });
        }
    });
    it("catálogo: criar/editar normal, global atenção, excluir crítico", () => {
        for (const action of [
            "catalog_exercise_created", "catalog_exercise_edited",
            "catalog_technique_created", "catalog_technique_edited",
        ]) {
            expect(AUDIT_ACTION_META[action])
                .toEqual({ feature: "catalogo", severity: "normal" });
        }
        for (const action of [
            "catalog_exercise_global_on", "catalog_exercise_global_off",
            "catalog_technique_global_on", "catalog_technique_global_off",
        ]) {
            expect(AUDIT_ACTION_META[action])
                .toEqual({ feature: "catalogo", severity: "atencao" });
        }
        for (const action of [
            "catalog_exercise_deleted", "catalog_technique_deleted",
        ]) {
            expect(AUDIT_ACTION_META[action])
                .toEqual({ feature: "exclusoes", severity: "critico" });
        }
    });
    it("ação desconhecida cai em planilhas/normal sem quebrar", () => {
        expect(auditActionMeta("plan_created"))
            .toEqual({ feature: "planilhas", severity: "normal" });
        expect(auditActionMeta("acao_do_futuro"))
            .toEqual({ feature: "planilhas", severity: "normal" });
    });
    it("só o dono vê a auditoria", () => {
        expect(canViewAudit(true)).toBe(true);
        expect(canViewAudit(false)).toBe(false);
    });
    it("rótulos e chips na ordem combinada", () => {
        expect(AUDIT_FEATURE_FILTERS.map((f) => f.label)).toEqual([
            "Tudo", "Acessos", "Modelos", "Planilhas", "Catálogo", "Exclusões",
        ]);
        expect(AUDIT_FEATURE_LABELS.catalogo).toBe("Catálogo");
        expect(AUDIT_SEVERITY_FILTERS.map((f) => f.label)).toEqual([
            "Todas", "Atenção e crítico", "Só crítico",
        ]);
        expect(AUDIT_FEATURE_LABELS.exclusoes).toBe("Exclusões");
        expect(AUDIT_SEVERITY_LABELS.atencao).toBe("Atenção");
        expect(AUDIT_SEVERITY_LABELS.critico).toBe("Crítico");
        expect(AUDIT_SEVERITY_LABELS.normal).toBe("Normal");
        expect(DATE_PRESET_OPTIONS.map((o) => o.label)).toEqual([
            "Tudo", "Hoje", "7 dias", "30 dias", "Personalizado",
        ]);
    });
});
describe("frase legível do evento", () => {
    it("acessos: convidar, reconvidar, revogar e primeiro acesso", () => {
        expect(auditSummary(event({
            action: "invite_created", itemName: "amigo@example.com",
        }))).toBe("Jonatas Hille convidou amigo@example.com");
        expect(auditSummary(event({
            action: "invite_created", itemName: "amigo@example.com",
            details: { reactivated: true },
        }))).toBe("Jonatas Hille reconvidou amigo@example.com");
        expect(auditSummary(event({
            action: "invite_revoked", itemName: "amigo@example.com",
        }))).toBe("Jonatas Hille revogou o acesso de amigo@example.com");
        expect(auditSummary(event({
            action: "first_access", actorName: "Amigo Teste",
            itemName: "amigo@example.com",
        }))).toBe("Amigo Teste entrou pela primeira vez");
    });
    it("global ligado e desligado", () => {
        expect(auditSummary(event({ action: "model_global_on" })))
            .toBe("Jonatas Hille ligou o global do modelo Protocol Black");
        expect(auditSummary(event({ action: "model_global_off" })))
            .toBe("Jonatas Hille desligou o global do modelo Protocol Black");
    });
    it("clone de modelo, de planilha e sem origem gravada", () => {
        expect(auditSummary(event({
            action: "plan_cloned", itemName: "Protocol Black (minha)",
            details: { source_name: "Protocol Black", source_kind: "model" },
        }))).toBe("Jonatas Hille clonou o modelo Protocol Black "
            + "como Protocol Black (minha)");
        expect(auditSummary(event({
            action: "plan_cloned", itemName: "Base (cópia)",
            details: { source_name: "Base", source_kind: "own" },
        }))).toBe("Jonatas Hille clonou a planilha Base como Base (cópia)");
        expect(auditSummary(event({
            action: "plan_cloned", itemName: "Cópia",
        }))).toBe("Jonatas Hille clonou uma planilha como Cópia");
    });
    it("execução: iniciar, pausar e retomar", () => {
        expect(auditSummary(event({ action: "execution_started" })))
            .toBe("Jonatas Hille iniciou a execução da planilha Protocol Black");
        expect(auditSummary(event({ action: "execution_paused" })))
            .toBe("Jonatas Hille pausou a execução da planilha Protocol Black");
        expect(auditSummary(event({ action: "execution_resumed" })))
            .toBe("Jonatas Hille retomou a execução da planilha Protocol Black");
    });
    it("criar planilha e modelo pessoal/global", () => {
        expect(auditSummary(event({ action: "plan_created" })))
            .toBe("Jonatas Hille criou a planilha Protocol Black");
        expect(auditSummary(event({ action: "model_created" })))
            .toBe("Jonatas Hille criou o modelo Protocol Black");
        expect(auditSummary(event({
            action: "model_created", details: { visibility: "global" },
        }))).toBe("Jonatas Hille criou o modelo Protocol Black (global)");
    });
    it("publicar como modelo com e sem origem/global", () => {
        expect(auditSummary(event({
            action: "model_published", itemName: "Base Modelo",
            details: { source_name: "Base", visibility: "global" },
        }))).toBe("Jonatas Hille publicou a planilha Base como modelo global Base Modelo");
        expect(auditSummary(event({
            action: "model_published", itemName: "Base Modelo",
            details: { source_name: "Base", visibility: "personal" },
        }))).toBe("Jonatas Hille publicou a planilha Base como modelo Base Modelo");
        expect(auditSummary(event({
            action: "model_published", itemName: "Base Modelo",
            details: { visibility: "global" },
        }))).toBe("Jonatas Hille publicou o modelo global Base Modelo");
        expect(auditSummary(event({
            action: "model_published", itemName: "Base Modelo",
        }))).toBe("Jonatas Hille publicou o modelo Base Modelo");
    });
    it("editar modelo, com nome antigo quando renomeou", () => {
        expect(auditSummary(event({ action: "model_edited" })))
            .toBe("Jonatas Hille editou o modelo Protocol Black");
        expect(auditSummary(event({
            action: "model_edited", itemName: "Protocol Novo",
            details: { name_before: "Protocol Black" },
        }))).toBe("Jonatas Hille editou o modelo Protocol Black (agora Protocol Novo)");
        expect(auditSummary(event({
            action: "model_edited",
            details: { name_before: "Protocol Black" },
        }))).toBe("Jonatas Hille editou o modelo Protocol Black");
    });
    it("críticos: excluir, apagar registro e resetar máxima", () => {
        expect(auditSummary(event({ action: "plan_deleted" })))
            .toBe("Jonatas Hille excluiu a planilha Protocol Black");
        expect(auditSummary(event({ action: "model_deleted" })))
            .toBe("Jonatas Hille excluiu o modelo Protocol Black");
        expect(auditSummary(event({
            action: "record_deleted", itemName: "Supino Reto",
            details: { recorded_on: "2026-12-22", plan_name: "Protocol Black" },
        }))).toBe("Jonatas Hille apagou o registro de Supino Reto "
            + "de 22/12/2026 (Protocol Black)");
        expect(auditSummary(event({
            action: "record_deleted", itemName: "Supino Reto",
        }))).toBe("Jonatas Hille apagou o registro de Supino Reto");
        expect(auditSummary(event({
            action: "maximum_reset", itemName: "Supino Reto",
            details: { combo_label: "Contração de Pico" },
        }))).toBe("Jonatas Hille resetou a máxima de Supino Reto (Contração de Pico)");
        expect(auditSummary(event({
            action: "maximum_reset", itemName: "Supino Reto",
        }))).toBe("Jonatas Hille resetou a máxima de Supino Reto");
        expect(auditSummary(event({
            action: "extra_exercise_added", itemName: "Rosca Direta",
            details: { plan_name: "Protocol Black - Jonatas" },
        }))).toBe("Jonatas Hille adicionou o exercício extra Rosca Direta "
            + "ao dia (Protocol Black - Jonatas)");
        expect(auditSummary(event({
            action: "extra_exercise_added", itemName: "Rosca Direta",
        }))).toBe("Jonatas Hille adicionou o exercício extra Rosca Direta ao dia");
        expect(auditSummary(event({
            action: "extra_exercise_deleted", itemName: "Rosca Direta",
            details: { plan_name: "Protocol Black - Jonatas" },
        }))).toBe("Jonatas Hille removeu o exercício extra Rosca Direta "
            + "do dia (Protocol Black - Jonatas)");
        expect(auditSummary(event({
            action: "extra_exercise_deleted", itemName: "Rosca Direta",
        }))).toBe("Jonatas Hille removeu o exercício extra Rosca Direta do dia");
        expect(auditSummary(event({ action: "notifications_enabled" })))
            .toBe("Jonatas Hille ativou as notificações do treino do dia");
        expect(auditSummary(event({ action: "notifications_disabled" })))
            .toBe("Jonatas Hille desativou as notificações do treino do dia");
    });
    it("catálogo: criar pessoal/global, editar e renomear", () => {
        expect(auditSummary(event({
            action: "catalog_exercise_created", itemName: "Supino Inclinado",
        }))).toBe("Jonatas Hille criou o exercício Supino Inclinado");
        expect(auditSummary(event({
            action: "catalog_exercise_created", itemName: "Supino Inclinado",
            details: { visibility: "global" },
        }))).toBe("Jonatas Hille criou o exercício Supino Inclinado (global)");
        expect(auditSummary(event({
            action: "catalog_technique_created", itemName: "Cluster",
            details: { visibility: "personal" },
        }))).toBe("Jonatas Hille criou a técnica Cluster");
        expect(auditSummary(event({
            action: "catalog_technique_created", itemName: "Cluster",
            details: { visibility: "global" },
        }))).toBe("Jonatas Hille criou a técnica Cluster (global)");
        expect(auditSummary(event({
            action: "catalog_exercise_edited", itemName: "Supino Inclinado",
        }))).toBe("Jonatas Hille editou o exercício Supino Inclinado");
        expect(auditSummary(event({
            action: "catalog_exercise_edited", itemName: "Supino Novo",
            details: { name_before: "Supino Inclinado" },
        }))).toBe("Jonatas Hille editou o exercício Supino Inclinado "
            + "(agora Supino Novo)");
        expect(auditSummary(event({
            action: "catalog_technique_edited", itemName: "Cluster",
            details: { name_before: "Cluster" },
        }))).toBe("Jonatas Hille editou a técnica Cluster");
        expect(auditSummary(event({
            action: "catalog_technique_edited", itemName: "Cluster Novo",
            details: { name_before: "Cluster" },
        }))).toBe("Jonatas Hille editou a técnica Cluster (agora Cluster Novo)");
    });
    it("catálogo: excluir, arquivar em uso e interruptor global", () => {
        expect(auditSummary(event({
            action: "catalog_exercise_deleted", itemName: "Supino Inclinado",
        }))).toBe("Jonatas Hille excluiu o exercício Supino Inclinado");
        expect(auditSummary(event({
            action: "catalog_exercise_deleted", itemName: "Supino Inclinado",
            details: { archived: true },
        }))).toBe("Jonatas Hille arquivou o exercício Supino Inclinado "
            + "(estava em uso)");
        expect(auditSummary(event({
            action: "catalog_technique_deleted", itemName: "Cluster",
            details: { archived: false },
        }))).toBe("Jonatas Hille excluiu a técnica Cluster");
        expect(auditSummary(event({
            action: "catalog_technique_deleted", itemName: "Cluster",
            details: { archived: true },
        }))).toBe("Jonatas Hille arquivou a técnica Cluster (estava em uso)");
        expect(auditSummary(event({
            action: "catalog_exercise_global_on", itemName: "Supino Inclinado",
        }))).toBe("Jonatas Hille ligou o global do exercício Supino Inclinado");
        expect(auditSummary(event({
            action: "catalog_exercise_global_off", itemName: "Supino Inclinado",
        }))).toBe("Jonatas Hille desligou o global do exercício Supino Inclinado");
        expect(auditSummary(event({
            action: "catalog_technique_global_on", itemName: "Cluster",
        }))).toBe("Jonatas Hille ligou o global da técnica Cluster");
        expect(auditSummary(event({
            action: "catalog_technique_global_off", itemName: "Cluster",
        }))).toBe("Jonatas Hille desligou o global da técnica Cluster");
    });
    it("quem fez sem nome cai no e-mail; sem conta, Alguém", () => {
        expect(auditActorLabel(event({ actorName: "  " })))
            .toBe("jonatas@example.com");
        expect(auditActorLabel(event({ actorName: null, actorEmail: " " })))
            .toBe("Alguém");
        expect(auditInitial(event())).toBe("J");
        expect(auditInitial(event({
            actorName: null, actorEmail: "amigo@example.com",
        }))).toBe("A");
        expect(auditSummary(event({
            actorName: null, actorEmail: null, itemName: null,
        }))).toBe("Alguém criou a planilha sem nome");
        expect(auditSummary(event({
            action: "acao_do_futuro",
        }))).toBe("Jonatas Hille fez uma ação em Protocol Black");
    });
});
describe("período", () => {
    const today = "2026-12-29";
    it("hoje local e soma de dias sem fuso", () => {
        expect(localTodayIso(new Date(2026, 11, 29, 23, 59)))
            .toBe("2026-12-29");
        expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDaysIso("2026-03-01", -1)).toBe("2026-02-28");
    });
    it("Tudo não corta; Hoje é só hoje", () => {
        expect(resolveDateRange("all", today))
            .toEqual({ from: null, toExclusive: null });
        expect(resolveDateRange("today", today))
            .toEqual({ from: "2026-12-29", toExclusive: "2026-12-30" });
    });
    it("7 e 30 dias incluem hoje", () => {
        expect(resolveDateRange("last7", today))
            .toEqual({ from: "2026-12-23", toExclusive: "2026-12-30" });
        expect(resolveDateRange("last30", today))
            .toEqual({ from: "2026-11-30", toExclusive: "2026-12-30" });
    });
    it("personalizado inclui as pontas e endireita troca", () => {
        expect(resolveDateRange("custom", today, "2026-12-20", "2026-12-22"))
            .toEqual({ from: "2026-12-20", toExclusive: "2026-12-23" });
        expect(resolveDateRange("custom", today, "2026-12-22", "2026-12-20"))
            .toEqual({ from: "2026-12-20", toExclusive: "2026-12-23" });
        expect(resolveDateRange("custom", today, "2026-12-20", null))
            .toEqual({ from: "2026-12-20", toExclusive: null });
        expect(resolveDateRange("custom", today, "", "2026-12-20"))
            .toEqual({ from: null, toExclusive: "2026-12-21" });
        expect(resolveDateRange("custom", today, "lixo", "2026-02-30"))
            .toEqual({ from: null, toExclusive: null });
        expect(resolveDateRange("custom", today))
            .toEqual({ from: null, toExclusive: null });
    });
    it("data dentro/fora do período, pontas abertas", () => {
        const range = { from: "2026-12-20", toExclusive: "2026-12-23" };
        expect(isIsoDateInRange("2026-12-19", range)).toBe(false);
        expect(isIsoDateInRange("2026-12-20", range)).toBe(true);
        expect(isIsoDateInRange("2026-12-22T23:00:00Z", range)).toBe(true);
        expect(isIsoDateInRange("2026-12-23", range)).toBe(false);
        expect(isIsoDateInRange("2020-01-01", { from: null, toExclusive: null })).toBe(true);
        expect(isIsoDateInRange("2030-01-01", { from: "2026-12-20", toExclusive: null })).toBe(true);
    });
});
describe("filtros combinados", () => {
    const events = [
        event({ id: "1", action: "model_global_on" }),
        event({
            id: "2", action: "plan_deleted", itemName: "Planilha Velha",
            actorName: "Amigo Teste", actorEmail: "amigo@example.com",
            createdAt: "2026-12-28T15:00:00.000Z",
        }),
        event({
            id: "3", action: "invite_created", itemName: "novo@example.com",
            createdAt: "2026-12-20T15:00:00.000Z",
        }),
        event({
            id: "4", action: "plan_created", itemName: "Minha Base",
            actorName: "Amigo Teste", actorEmail: "amigo@example.com",
            createdAt: "2026-11-01T15:00:00.000Z",
        }),
    ];
    const base = {
        feature: "all", severity: "all",
        range: { from: null, toExclusive: null },
        actorEmail: null, query: "",
    };
    const ids = (list) => list.map((e) => e.id);
    it("sem filtro passa tudo; funcionalidade corta", () => {
        expect(ids(filterAuditEvents(events, base)))
            .toEqual(["1", "2", "3", "4"]);
        expect(ids(filterAuditEvents(events, { ...base, feature: "modelos" }))).toEqual(["1"]);
        expect(ids(filterAuditEvents(events, { ...base, feature: "exclusoes" }))).toEqual(["2"]);
        expect(ids(filterAuditEvents(events, { ...base, feature: "acessos" }))).toEqual(["3"]);
        const catalog = [
            event({ id: "5", action: "catalog_exercise_created" }),
            event({ id: "6", action: "catalog_exercise_deleted" }),
        ];
        // Criar cai em Catálogo; excluir cai em Exclusões, como o resto.
        expect(ids(filterAuditEvents(catalog, { ...base, feature: "catalogo" }))).toEqual(["5"]);
        expect(ids(filterAuditEvents(catalog, { ...base, feature: "exclusoes" }))).toEqual(["6"]);
        expect(ids(filterAuditEvents(catalog, { ...base, query: "catalogo" }))).toEqual(["5"]);
    });
    it("criticidade: atenção+e crítico e só crítico", () => {
        expect(ids(filterAuditEvents(events, { ...base, severity: "attention_critical" })))
            .toEqual(["1", "2", "3"]);
        expect(ids(filterAuditEvents(events, { ...base, severity: "critical" }))).toEqual(["2"]);
    });
    it("período, pessoa e busca combinam com E lógico", () => {
        expect(ids(filterAuditEvents(events, {
            ...base, range: resolveDateRange("last7", "2026-12-29"),
        }))).toEqual(["1", "2"]);
        expect(ids(filterAuditEvents(events, {
            ...base, actorEmail: "AMIGO@example.com",
        }))).toEqual(["2", "4"]);
        expect(ids(filterAuditEvents(events, {
            ...base, actorEmail: "  ",
        }))).toEqual(["1", "2", "3", "4"]);
        // Busca sem acento/caixa: item, e-mail e frase.
        expect(ids(filterAuditEvents(events, { ...base, query: "protocol" }))).toEqual(["1"]);
        expect(ids(filterAuditEvents(events, { ...base, query: "AMIGO@" }))).toEqual(["2", "4"]);
        expect(ids(filterAuditEvents(events, { ...base, query: "excluiu" }))).toEqual(["2"]);
        expect(ids(filterAuditEvents(events, { ...base, query: "critico" }))).toEqual(["2"]);
        expect(ids(filterAuditEvents(events, {
            ...base, feature: "planilhas", query: "base",
            actorEmail: "amigo@example.com",
            range: resolveDateRange("last30", "2026-12-29"),
        }))).toEqual([]);
        expect(ids(filterAuditEvents(events, {
            ...base, feature: "planilhas", query: "base",
            actorEmail: "amigo@example.com",
        }))).toEqual(["4"]);
    });
    it("evento sem e-mail não passa no filtro de pessoa", () => {
        const anonymous = event({ id: "9", actorEmail: null, actorName: null });
        expect(filterAuditEvents([anonymous], { ...base, actorEmail: "amigo@example.com" })).toEqual([]);
        expect(ids(filterAuditEvents([anonymous], { ...base, query: "alguem" }))).toEqual(["9"]);
        const nameless = event({
            id: "10", actorName: null, actorEmail: null, itemName: null,
        });
        expect(ids(filterAuditEvents([nameless], { ...base, query: "sem nome" }))).toEqual(["10"]);
    });
});
describe("agrupamento por dia", () => {
    it("Hoje, Ontem e data com dia da semana, ordem preservada", () => {
        const events = [
            event({ id: "1", createdAt: "2026-12-29T15:00:00.000Z" }),
            event({ id: "2", createdAt: "2026-12-29T14:00:00.000Z" }),
            event({ id: "3", createdAt: "2026-12-28T15:00:00.000Z" }),
            event({ id: "4", createdAt: "2026-12-22T15:00:00.000Z" }),
        ];
        const groups = groupAuditEventsByDay(events, "2026-12-29");
        expect(groups.map((g) => [g.dayKey, g.label,
            g.events.map((e) => e.id)])).toEqual([
            ["2026-12-29", "Hoje", ["1", "2"]],
            ["2026-12-28", "Ontem", ["3"]],
            ["2026-12-22", "Terça-feira · 22/12/2026", ["4"]],
        ]);
        expect(groupAuditEventsByDay([], "2026-12-29")).toEqual([]);
        expect(auditDayKey("2026-12-29T15:00:00.000Z")).toBe("2026-12-29");
    });
});
