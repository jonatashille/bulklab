// Envio das notificações do treino do dia: o cron do Worker chama
// runDailyNotifications a cada minuto; o banco decide quem está na
// janela do horário dele (push_due_notifications) e reivindica a
// entrega do dia para não duplicar. O botão de teste da tela usa
// sendTest, que não consome a entrega do dia.
import {
  dailyNotificationContent, dayFocusLabel, formatPhrase, nextPhrase,
  notificationOpenUrl,
  type NotificationKind,
} from "@bulklab/core";
import {
  isGoneSubscription, sendPushNotification, vapidPairMatches,
  type PushPayload, type PushSendResult, type PushSubscriptionKeys,
  type VapidKeys,
} from "./push.js";

export interface DueNotificationRow {
  user_id: string;
  occurrence_date: string;
  kind: NotificationKind;
  focus: string | null;
  muscle_groups: string[] | null;
  plan_name: string | null;
  remaining_ids: string[] | null;
  subscriptions: PushSubscriptionKeys[] | null;
}

export interface TestTargetRow {
  kind: NotificationKind | "test";
  day_status: string | null;
  focus: string | null;
  muscle_groups: string[] | null;
  plan_name: string | null;
  remaining_ids: string[] | null;
  subscriptions: PushSubscriptionKeys[] | null;
}

/** Acesso ao banco pelas RPCs push_* (segredo do servidor dentro). */
export interface PushDatabase {
  dueNotifications(nowIso: string): Promise<DueNotificationRow[]>;
  claimDelivery(input: {
    userId: string;
    occurrenceDate: string;
    kind: NotificationKind;
    phraseId: string;
    remainingIds: string[];
  }): Promise<string | null>;
  finishDelivery(
    deliveryId: string, results: PushSendResult[],
  ): Promise<void>;
  testTarget(userId: string): Promise<TestTargetRow | null>;
  advancePhrase(
    userId: string, kind: NotificationKind, remainingIds: string[],
  ): Promise<void>;
  pruneSubscriptions(endpoints: string[]): Promise<void>;
  secretOk(): Promise<boolean>;
}

export type PushSender = (
  subscription: PushSubscriptionKeys,
  payload: PushPayload,
  keys: VapidKeys,
) => Promise<PushSendResult>;

export interface PushService {
  publicKey: string;
  runDailyNotifications(now?: Date): Promise<{ sent: number; skipped: number }>;
  sendTest(userId: string): Promise<{
    sent: number; total: number; statuses: number[];
    details: string[];
  }>;
  selfCheck(): Promise<{ secretOk: boolean; vapidPairOk: boolean }>;
}

export function createPushService(
  database: PushDatabase,
  keys: VapidKeys,
  sender: PushSender = sendPushNotification,
): PushService {
  return {
    publicKey: keys.publicKey,

    async selfCheck() {
      const [secretOk, vapidPairOk] = await Promise.all([
        database.secretOk().catch(() => false),
        vapidPairMatches(keys),
      ]);
      return { secretOk, vapidPairOk };
    },

    async runDailyNotifications(now = new Date()) {
      const rows = await database.dueNotifications(now.toISOString());
      let sent = 0;
      let skipped = 0;
      for (const row of rows) {
        const subscriptions = row.subscriptions ?? [];
        const focus = dayFocusLabel(row.focus, row.muscle_groups ?? []);
        const { phrase, remainingIds } = nextPhrase(
          row.kind, row.remaining_ids ?? []);
        const content = dailyNotificationContent({
          hasActivePlan: true,
          dayStatus: row.kind === "rest" ? "rest" : "pending",
          focus,
          phrase,
        });
        if (!content || subscriptions.length === 0) {
          skipped += 1;
          continue;
        }
        const deliveryId = await database.claimDelivery({
          userId: row.user_id,
          occurrenceDate: row.occurrence_date,
          kind: row.kind,
          phraseId: phrase.id,
          remainingIds,
        });
        if (!deliveryId) {
          // Outro envio reivindicou o dia: não duplica.
          skipped += 1;
          continue;
        }
        const payload: PushPayload = {
          title: content.title,
          body: content.body,
          url: notificationOpenUrl(content.title, content.body),
          tag: `bulklab-treino-${row.occurrence_date}`,
        };
        const results = await Promise.all(
          subscriptions.map((subscription) =>
            sender(subscription, payload, keys)));
        await database.finishDelivery(deliveryId, results);
        if (results.some((result) =>
          result.status >= 200 && result.status < 300)) {
          sent += 1;
        } else {
          skipped += 1;
        }
      }
      return { sent, skipped };
    },

    async sendTest(userId) {
      const target = await database.testTarget(userId);
      const subscriptions = target?.subscriptions ?? [];
      if (!target || subscriptions.length === 0) {
        return { sent: 0, total: 0, statuses: [], details: [] };
      }
      const kind: NotificationKind =
        target.kind === "rest" ? "rest" : "training";
      const { phrase, remainingIds } = nextPhrase(
        kind, target.remaining_ids ?? []);
      const focus = dayFocusLabel(target.focus, target.muscle_groups ?? []);
      const content = target.kind === "test"
        ? null
        : dailyNotificationContent({
          hasActivePlan: true,
          dayStatus: kind === "rest" ? "rest" : "pending",
          focus,
          phrase,
        });
      const testTitle = content
        ? `Teste · ${content.title}` : "Teste do BulkLab";
      const testBody = content
        ? content.body
        : `Notificação funcionando neste aparelho. ${formatPhrase(phrase)}`;
      const payload: PushPayload = {
        title: testTitle,
        body: testBody,
        url: notificationOpenUrl(testTitle, testBody),
        tag: "bulklab-teste",
      };
      await database.advancePhrase(userId, kind, remainingIds);
      const results = await Promise.all(
        subscriptions.map((subscription) =>
          sender(subscription, payload, keys)));
      const gone = results
        .filter((result) => isGoneSubscription(result.status))
        .map((result) => result.endpoint);
      if (gone.length > 0) await database.pruneSubscriptions(gone);
      for (const result of results) {
        if (result.status < 200 || result.status >= 300) {
          // Status + motivo do serviço no log do Worker, sem
          // endpoint (que é credencial do aparelho).
          console.error(
            `push de teste recusado: ${result.status} `
            + `${result.detail ?? ""}`.trim());
        }
      }
      return {
        sent: results.filter((result) =>
          result.status >= 200 && result.status < 300).length,
        total: subscriptions.length,
        // Códigos por aparelho para a tela explicar a falha e
        // recuperar assinatura expirada (404/410) ou de chave
        // divergente (401/403) assinando de novo.
        statuses: results.map((result) => result.status),
        details: results.map((result) => result.detail ?? ""),
      };
    },
  };
}
