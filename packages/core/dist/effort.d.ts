export type EffortLevel = 1 | 2 | 3 | 4 | 5;
export declare const EFFORT_LABELS: Record<EffortLevel, string>;
/** Valor válido de esforço/avaliação: inteiro de 1 a 5, ou null. */
export declare function validScaleValue(value: unknown): EffortLevel | null;
/**
 * O modal de esforço abre quando o exercício (ou o conjunto
 * bi/tri-set inteiro) conclui: todos os itens do conjunto encerrados
 * (feito ou pulado), pelo menos um feito, e a conclusão veio desta
 * gravação (um dos itens gravados agora está feito, ou o último que
 * faltava foi pulado com o resto já feito). Salvar em andamento,
 * pular exercício sozinho e conjunto ainda aberto não abrem.
 */
export declare function shouldPromptEffort(input: {
    /** Estado de cada item do conjunto depois da gravação. */
    groupStatuses: ("done" | "skipped" | "in_progress" | null)[];
    /** Estado dos itens gravados nesta ação. */
    savedStatuses: ("done" | "skipped" | "in_progress")[];
}): boolean;
/**
 * Chave que amarra o esforço do conjunto: mesmo dia + mesma chave
 * de grupo da prescrição. Exercício sozinho e extra não têm chave
 * (null) e contam por si. Estatística futura deduplica por esta
 * chave para o bi/tri-set contar uma vez só, mesmo com o esforço
 * gravado em cada registro do conjunto.
 */
export declare function effortGroupKey(executionDayId: string, groupKey: string | null): string | null;
export interface EffortRecordLike {
    id: string;
    effort: number | null;
    effortGroupKey: string | null;
}
/**
 * Esforços que contam para estatística: um por conjunto (a chave
 * deduplica), um por exercício sozinho, sem esforço fora. Quando os
 * registros do conjunto divergem (dado antigo/editado), vale o
 * primeiro com esforço.
 */
export declare function countedEfforts(records: EffortRecordLike[]): EffortLevel[];
/**
 * Média de avaliações do treino (semana/planilha/período): só dias
 * avaliados entram; sem nenhum, null (a tela não mostra média).
 * Uma casa decimal, como os outros números do histórico.
 */
export declare function averageRating(ratings: (number | null | undefined)[]): number | null;
/**
 * Dia encerrado é somente leitura (30/12/2026): concluído, pulado
 * ou incompleto não aceita exercício extra, comentário, aeróbico
 * nem apagar registro. Qualquer mudança exige Reabrir dia primeiro.
 */
export declare function dayIsReadOnly(status: string): boolean;
