// Esforço percebido (30/12/2026, mock aprovado) e avaliação do
// treino do dia: regras puras da conclusão do exercício e do dia.
// Escala de 1 a 5 nos dois, com sentidos diferentes: esforço é do
// exercício (ou do conjunto bi/tri-set, um só) e não é obrigatório;
// avaliação é do dia, em estrelas, e concluir o dia exige avaliar.

export type EffortLevel = 1 | 2 | 3 | 4 | 5;

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  1: "Tranquilo",
  2: "Leve",
  3: "Moderado",
  4: "Puxado",
  5: "Morte",
};

/** Valor válido de esforço/avaliação: inteiro de 1 a 5, ou null. */
export function validScaleValue(value: unknown): EffortLevel | null {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5
    ? value
    : null;
}

/**
 * O modal de esforço abre quando o exercício (ou o conjunto
 * bi/tri-set inteiro) conclui: todos os itens do conjunto encerrados
 * (feito ou pulado), pelo menos um feito, e a conclusão veio desta
 * gravação (um dos itens gravados agora está feito, ou o último que
 * faltava foi pulado com o resto já feito). Salvar em andamento,
 * pular exercício sozinho e conjunto ainda aberto não abrem.
 */
export function shouldPromptEffort(input: {
  /** Estado de cada item do conjunto depois da gravação. */
  groupStatuses: ("done" | "skipped" | "in_progress" | null)[];
  /** Estado dos itens gravados nesta ação. */
  savedStatuses: ("done" | "skipped" | "in_progress")[];
}): boolean {
  if (input.groupStatuses.length === 0) return false;
  if (!input.groupStatuses.every((s) => s === "done" || s === "skipped")) {
    return false;
  }
  if (!input.groupStatuses.some((s) => s === "done")) return false;
  return input.savedStatuses.length > 0;
}

/**
 * Chave que amarra o esforço do conjunto: mesmo dia + mesma chave
 * de grupo da prescrição. Exercício sozinho e extra não têm chave
 * (null) e contam por si. Estatística futura deduplica por esta
 * chave para o bi/tri-set contar uma vez só, mesmo com o esforço
 * gravado em cada registro do conjunto.
 */
export function effortGroupKey(
  executionDayId: string,
  groupKey: string | null,
): string | null {
  return groupKey ? `${executionDayId}:${groupKey}` : null;
}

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
export function countedEfforts(records: EffortRecordLike[]): EffortLevel[] {
  const seenGroups = new Set<string>();
  const counted: EffortLevel[] = [];
  for (const record of records) {
    const effort = validScaleValue(record.effort);
    if (effort === null) continue;
    if (record.effortGroupKey) {
      if (seenGroups.has(record.effortGroupKey)) continue;
      seenGroups.add(record.effortGroupKey);
    }
    counted.push(effort);
  }
  return counted;
}

/**
 * Média de avaliações do treino (semana/planilha/período): só dias
 * avaliados entram; sem nenhum, null (a tela não mostra média).
 * Uma casa decimal, como os outros números do histórico.
 */
export function averageRating(
  ratings: (number | null | undefined)[],
): number | null {
  const valid = ratings
    .map(validScaleValue)
    .filter((r): r is EffortLevel => r !== null);
  if (valid.length === 0) return null;
  const mean = valid.reduce((acc, r) => acc + r, 0) / valid.length;
  return Math.round(mean * 10) / 10;
}

/**
 * Dia encerrado é somente leitura (30/12/2026): concluído, pulado
 * ou incompleto não aceita exercício extra, comentário, aeróbico
 * nem apagar registro. Qualquer mudança exige Reabrir dia primeiro.
 */
export function dayIsReadOnly(status: string): boolean {
  return status !== "pending";
}
