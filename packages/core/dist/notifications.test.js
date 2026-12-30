import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_TIME, NOTIFICATION_WINDOW_MINUTES, REST_PHRASES, TRAINING_PHRASES, dailyNotificationContent, formatPhrase, isValidNotificationTime, nextPhrase, notificationDue, notificationOpenUrl, parseNotificationBanner, phrasesForKind, pushFailureMessage, pushSubscriptionNeedsRenewal, resolveApiUrl, } from "./notifications.js";
describe("banco de frases", () => {
    it("tem cerca de 150 frases de treino e conjunto próprio de descanso", () => {
        expect(TRAINING_PHRASES.length).toBeGreaterThanOrEqual(150);
        expect(REST_PHRASES.length).toBeGreaterThanOrEqual(20);
        const ids = [...TRAINING_PHRASES, ...REST_PHRASES].map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const phrase of [...TRAINING_PHRASES, ...REST_PHRASES]) {
            expect(phrase.text.trim()).not.toBe("");
            expect(phrase.author.trim()).not.toBe("");
        }
    });
    it("phrasesForKind separa treino e descanso", () => {
        expect(phrasesForKind("training")).toBe(TRAINING_PHRASES);
        expect(phrasesForKind("rest")).toBe(REST_PHRASES);
    });
    it("formatPhrase monta frase com autor", () => {
        expect(formatPhrase({ id: "x", text: "Vai.", author: "Alguém" }))
            .toBe("“Vai.” — Alguém");
    });
});
describe("fila de frases sem repetir", () => {
    it("consome a fila na ordem e devolve o restante", () => {
        const first = TRAINING_PHRASES[0];
        const second = TRAINING_PHRASES[1];
        const next = nextPhrase("training", [first.id, second.id]);
        expect(next.phrase).toEqual(first);
        expect(next.remainingIds).toEqual([second.id]);
        expect(next.reshuffled).toBe(false);
    });
    it("descarta id desconhecido e repetido da fila guardada", () => {
        const only = REST_PHRASES[0];
        const next = nextPhrase("rest", ["sumiu", only.id, only.id]);
        expect(next.phrase).toEqual(only);
        expect(next.remainingIds).toEqual([]);
    });
    it("fila vazia embaralha um ciclo novo com todas as frases", () => {
        const next = nextPhrase("rest", [], () => 0);
        expect(next.reshuffled).toBe(true);
        const all = [next.phrase.id, ...next.remainingIds];
        expect(new Set(all).size).toBe(REST_PHRASES.length);
        expect(all.sort()).toEqual(REST_PHRASES.map((p) => p.id).sort());
    });
    it("um ciclo inteiro não repete frase", () => {
        let remaining = [];
        const used = [];
        for (let i = 0; i < REST_PHRASES.length; i += 1) {
            const next = nextPhrase("rest", remaining, () => 0.42);
            used.push(next.phrase.id);
            remaining = next.remainingIds;
        }
        expect(new Set(used).size).toBe(REST_PHRASES.length);
        expect(remaining).toEqual([]);
        // Acabou: o próximo pedido começa ciclo novo embaralhado.
        expect(nextPhrase("rest", remaining, () => 0.42).reshuffled).toBe(true);
    });
});
describe("horário e janela de envio", () => {
    it("padrão é 6h e a janela é de 30 minutos", () => {
        expect(DEFAULT_NOTIFICATION_TIME).toBe("06:00");
        expect(NOTIFICATION_WINDOW_MINUTES).toBe(30);
    });
    it("valida HH:MM", () => {
        expect(isValidNotificationTime("06:00")).toBe(true);
        expect(isValidNotificationTime("23:59")).toBe(true);
        expect(isValidNotificationTime("24:00")).toBe(false);
        expect(isValidNotificationTime("06:60")).toBe(false);
        expect(isValidNotificationTime("6:00")).toBe(false);
        expect(isValidNotificationTime("")).toBe(false);
    });
    it("no horário e dentro da janela está devido", () => {
        expect(notificationDue("2026-12-30", "06:00", "06:00"))
            .toEqual({ due: true, occurrenceDate: "2026-12-30" });
        expect(notificationDue("2026-12-30", "06:29", "06:00").due).toBe(true);
        expect(notificationDue("2026-12-30", "06:30", "06:00").due).toBe(false);
        expect(notificationDue("2026-12-30", "05:59", "06:00").due).toBe(false);
        expect(notificationDue("2026-12-30", "18:00", "06:00").due).toBe(false);
    });
    it("horário perto da meia-noite cai na ocorrência de ontem", () => {
        expect(notificationDue("2026-12-31", "00:10", "23:50"))
            .toEqual({ due: true, occurrenceDate: "2026-12-30" });
        expect(notificationDue("2026-12-31", "00:25", "23:50").due).toBe(false);
        expect(notificationDue("2026-12-30", "23:55", "23:50"))
            .toEqual({ due: true, occurrenceDate: "2026-12-30" });
    });
});
describe("conteúdo por estado do dia", () => {
    const phrase = TRAINING_PHRASES[0];
    it("sem planilha em uso não manda nada", () => {
        expect(dailyNotificationContent({
            hasActivePlan: false, dayStatus: "pending", focus: "Pernas", phrase,
        })).toBeNull();
        expect(dailyNotificationContent({
            hasActivePlan: false, dayStatus: "rest", focus: null, phrase,
        })).toBeNull();
    });
    it("dia concluído, pulado ou sem dia fica em silêncio", () => {
        for (const dayStatus of ["completed", "skipped", null]) {
            expect(dailyNotificationContent({
                hasActivePlan: true, dayStatus, focus: "Pernas", phrase,
            })).toBeNull();
        }
    });
    it("descanso tem frase pessoal e sem foco", () => {
        const rest = REST_PHRASES[0];
        expect(dailyNotificationContent({
            hasActivePlan: true, dayStatus: "rest", focus: "Pernas", phrase: rest,
        })).toEqual({
            kind: "rest", title: "Hoje é descanso", body: formatPhrase(rest),
        });
    });
    it("treino pendente ou incompleto mostra o foco", () => {
        for (const dayStatus of ["pending", "incomplete"]) {
            expect(dailyNotificationContent({
                hasActivePlan: true, dayStatus, focus: "Pernas", phrase,
            })).toEqual({
                kind: "training",
                title: "Hoje é dia de Pernas",
                body: formatPhrase(phrase),
            });
        }
    });
    it("sem foco usa título genérico", () => {
        for (const focus of [null, "  "]) {
            expect(dailyNotificationContent({
                hasActivePlan: true, dayStatus: "pending", focus, phrase,
            })?.title).toBe("Treino de hoje");
        }
    });
});
describe("faixa ao abrir pela notificação", () => {
    it("URL leva resumo e frase e a leitura devolve os dois", () => {
        const url = notificationOpenUrl("Hoje é dia de Pernas", "“Constância vence intensidade.” — BulkLab");
        expect(url.startsWith("/?treino=1&notificacao=1&")).toBe(true);
        expect(parseNotificationBanner(new URL(url, "https://example.com").search))
            .toEqual({
            title: "Hoje é dia de Pernas",
            body: "“Constância vence intensidade.” — BulkLab",
        });
    });
    it("abertura normal ou sem texto não mostra faixa", () => {
        expect(parseNotificationBanner("")).toBeNull();
        expect(parseNotificationBanner("?treino=1")).toBeNull();
        expect(parseNotificationBanner("?notificacao=0&titulo=Oi")).toBeNull();
        expect(parseNotificationBanner("?notificacao=1&titulo=%20&frase="))
            .toBeNull();
    });
    it("título ou frase sozinhos bastam, com espaços limpos", () => {
        expect(parseNotificationBanner("?notificacao=1&frase=%20Vai%20%20hoje%20"))
            .toEqual({ title: "Treino de hoje", body: "Vai hoje" });
        expect(parseNotificationBanner("?notificacao=1&titulo=Descanso"))
            .toEqual({ title: "Descanso", body: "" });
    });
    it("texto longo é cortado para a faixa não virar página", () => {
        const banner = parseNotificationBanner(notificationOpenUrl("t".repeat(200), "f".repeat(600)).slice(1));
        expect(banner?.title).toHaveLength(160);
        expect(banner?.body).toHaveLength(500);
    });
});
describe("endereço da API", () => {
    it("variável de build manda, sem barra no fim", () => {
        expect(resolveApiUrl("https://api.example.com/", "bulklab.pages.dev"))
            .toBe("https://api.example.com");
    });
    it("sem variável, segue o ambiente pelo site", () => {
        expect(resolveApiUrl(undefined, "bulklab-homolog.pages.dev"))
            .toBe("https://bulklab-api-homolog.bulklab.workers.dev");
        expect(resolveApiUrl(null, "localhost")).toBe("http://localhost:8787");
        expect(resolveApiUrl("  ", "127.0.0.1")).toBe("http://localhost:8787");
        expect(resolveApiUrl(undefined, "bulklab.pages.dev"))
            .toBe("https://bulklab-api.bulklab.workers.dev");
    });
});
describe("motivo da falha de envio", () => {
    it("sem aparelho assinado orienta assinar de novo", () => {
        expect(pushFailureMessage([])).toContain("Nenhum aparelho assinado");
    });
    it("assinatura expirada em todos os aparelhos", () => {
        expect(pushFailureMessage([410])).toContain("expirou");
        expect(pushFailureMessage([404, 410])).toContain("expirou");
    });
    it("chave do servidor recusada", () => {
        expect(pushFailureMessage([401])).toContain("código 401");
        expect(pushFailureMessage([0, 403])).toContain("chave do servidor");
    });
    it("mensagem recusada", () => {
        expect(pushFailureMessage([400])).toContain("recusou a mensagem");
        expect(pushFailureMessage([413])).toContain("código 413");
    });
    it("serviço indisponível", () => {
        expect(pushFailureMessage([429])).toContain("indisponível");
        expect(pushFailureMessage([503])).toContain("código 503");
    });
    it("sem resposta do serviço", () => {
        expect(pushFailureMessage([0, 0])).toContain("não conseguiu falar");
    });
    it("expirada ou chave divergente pede assinar de novo", () => {
        expect(pushSubscriptionNeedsRenewal([410])).toBe(true);
        expect(pushSubscriptionNeedsRenewal([403])).toBe(true);
        expect(pushSubscriptionNeedsRenewal([401, 404])).toBe(true);
        expect(pushSubscriptionNeedsRenewal([])).toBe(false);
        expect(pushSubscriptionNeedsRenewal([201])).toBe(false);
        expect(pushSubscriptionNeedsRenewal([403, 500])).toBe(false);
        expect(pushSubscriptionNeedsRenewal([0])).toBe(false);
    });
    it("outro código cai no motivo genérico com o código", () => {
        expect(pushFailureMessage([418])).toContain("código 418");
    });
});
