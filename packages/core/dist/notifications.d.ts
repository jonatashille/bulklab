export type NotificationKind = "training" | "rest";
export interface MotivationalPhrase {
    id: string;
    text: string;
    author: string;
}
/** Horário padrão da notificação do treino do dia (decisão do dono). */
export declare const DEFAULT_NOTIFICATION_TIME = "06:00";
/** Janela após o horário escolhido em que o envio ainda vale. */
export declare const NOTIFICATION_WINDOW_MINUTES = 30;
export declare const TRAINING_PHRASES: MotivationalPhrase[];
export declare const REST_PHRASES: MotivationalPhrase[];
export declare function phrasesForKind(kind: NotificationKind): MotivationalPhrase[];
/** Frase formatada para o corpo da notificação. */
export declare function formatPhrase(phrase: MotivationalPhrase): string;
export interface NextPhrase {
    phrase: MotivationalPhrase;
    /** Fila restante depois desta frase (ids ainda não usados). */
    remainingIds: string[];
    /** True quando a fila acabou e um novo ciclo embaralhado começou. */
    reshuffled: boolean;
}
/**
 * Próxima frase da fila do usuário, sem repetir: a frase usada sai
 * da fila e só volta quando todas acabarem e um novo ciclo for
 * embaralhado. Ids desconhecidos ou repetidos na fila guardada são
 * descartados (banco de frases pode mudar entre deploys).
 */
export declare function nextPhrase(kind: NotificationKind, remainingIds: string[], random?: () => number): NextPhrase;
/** "HH:MM" válido (00:00–23:59)? */
export declare function isValidNotificationTime(value: string): boolean;
export interface NotificationDue {
    due: boolean;
    /** Data local da ocorrência (AAAA-MM-DD), mesmo virando a meia-noite. */
    occurrenceDate: string;
}
/**
 * A notificação das `scheduledTime` está na janela de envio agora?
 * Vale do horário escolhido até 30 minutos depois (cron atrasado ou
 * aparelho que ligou depois não perde o aviso, mas também não
 * recebe de madrugada um aviso das 6h). Horário perto da
 * meia-noite: a ocorrência é do dia em que o horário caiu.
 */
export declare function notificationDue(todayIso: string, nowTime: string, scheduledTime: string): NotificationDue;
export type NotificationDayStatus = "pending" | "incomplete" | "completed" | "skipped" | "rest" | null;
export interface DailyNotificationInput {
    /** Sem planilha em uso, não manda nada (decisão do dono). */
    hasActivePlan: boolean;
    dayStatus: NotificationDayStatus;
    /** Foco do dia já resolvido (ex.: "Pernas"), quando houver treino. */
    focus: string | null;
    phrase: MotivationalPhrase;
}
export interface DailyNotificationContent {
    kind: NotificationKind;
    title: string;
    body: string;
}
/**
 * Conteúdo da notificação do dia. Sem planilha em uso, dia já
 * concluído ou pulado: silêncio (não cobra quem já resolveu o dia).
 * Descanso: frase pessoal de descanso, sem foco. Treino pendente
 * ou incompleto: foco do dia + frase de motivação.
 */
export declare function dailyNotificationContent(input: DailyNotificationInput): DailyNotificationContent | null;
/**
 * Endereço da API do BulkLab para a tela de Notificações (chave
 * pública do push e botão de teste). Variável de build manda;
 * sem ela, o endereço segue o ambiente pelo nome do site.
 */
/**
 * Motivo legível da falha de envio, a partir dos códigos que o
 * serviço de push (FCM e afins) respondeu por aparelho. A tela
 * mostra isso em vez de um "não consegui" genérico: assinatura
 * expirada (404/410) a própria tela recupera assinando de novo;
 * chave recusada (401/403) é problema do servidor.
 */
/**
 * A assinatura precisa ser refeita neste aparelho? Expirada
 * (404/410) ou feita com chave VAPID antiga/divergente da que o
 * servidor assina hoje (401/403 do serviço de push): nos dois
 * casos a tela assina outra vez com a chave atual e repete o
 * envio sozinha, sem a pessoa desligar e ligar.
 */
export declare function pushSubscriptionNeedsRenewal(statuses: number[]): boolean;
export declare function pushFailureMessage(statuses: number[]): string;
export interface NotificationBanner {
    title: string;
    body: string;
}
/**
 * Endereço aberto ao tocar na notificação. Além de cair no Treino,
 * leva o resumo e a frase daquela notificação para a faixa no topo
 * do app. Abertura normal, sem esses parâmetros, não mostra faixa.
 */
export declare function notificationOpenUrl(title: string, body: string): string;
/**
 * Faixa da notificação a partir da URL de abertura. Só existe com
 * `notificacao=1` e algum texto; título ou frase sozinhos já bastam.
 */
export declare function parseNotificationBanner(search: string): NotificationBanner | null;
export declare function resolveApiUrl(envUrl: string | null | undefined, hostname: string): string;
