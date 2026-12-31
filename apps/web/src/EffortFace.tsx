import { EFFORT_LABELS, validScaleValue, type EffortLevel } from "@bulklab/core";

// Rostos do esforço percebido (30/12/2026, mock v3 aprovado):
// traço monocromático no verde do app, um por nível — Tranquilo de
// óculos de sol, Leve sorrindo, Moderado neutro, Puxado com gota de
// suor, Morte de olhos em X. Mesmo desenho no modal (grande) e no
// card/histórico (tamanho do texto, no lugar do número).

export function EffortFace({ level, className }: {
  level: EffortLevel;
  className?: string;
}) {
  const mouth = {
    1: "M29 52 Q42 60 53 50",
    2: "M29 49 Q40 57 51 49",
    3: "M29 52 H51",
    4: "M29 57 Q40 49 51 57",
    5: "M29 59 Q40 51 51 59",
  }[level];
  return (
    <svg viewBox="0 0 80 80" fill="none" stroke="currentColor"
      strokeWidth="3.4" strokeLinecap="round" aria-hidden="true"
      className={className}>
      <circle cx="40" cy="40" r="31" />
      {level === 1 && (
        <>
          <path d="M14 31 h52" />
          <rect x="19" y="29" width="18" height="13" rx="5"
            fill="currentColor" stroke="none" />
          <rect x="43" y="29" width="18" height="13" rx="5"
            fill="currentColor" stroke="none" />
        </>
      )}
      {level === 5 && (
        <path d="M24 30 l10 10 M34 30 L24 40 M46 30 l10 10 M56 30 L46 40" />
      )}
      {level === 4 && <path d="M24 35 h10 M46 35 h10" />}
      {(level === 2 || level === 3) && (
        <>
          <circle cx="29" cy="34" r="2.6" fill="currentColor" stroke="none" />
          <circle cx="51" cy="34" r="2.6" fill="currentColor" stroke="none" />
        </>
      )}
      {level >= 4 && <path d="M23 25 l12 5 M57 25 L45 30" />}
      {level === 4 && <path d="M63 22 q5 7 0 11 q-5-4 0-11" />}
      <path d={mouth} />
    </svg>
  );
}

/**
 * "Esforço: [rosto] Puxado" no tamanho do texto (card e histórico).
 * No bi/tri-set o rótulo diz que é do conjunto. Sem esforço válido,
 * não mostra nada.
 */
export function EffortTag({ effort, group }: {
  effort: number | null | undefined;
  group?: boolean;
}) {
  const level = validScaleValue(effort);
  if (level === null) return null;
  return (
    <span className="effort-tag">
      {group ? "Esforço do conjunto: " : "Esforço: "}
      <EffortFace level={level} className="effort-face-inline" />
      {" "}<strong>{EFFORT_LABELS[level]}</strong>
    </span>
  );
}

/** Estrelas da avaliação do treino, no tamanho do texto. */
export function RatingStars({ rating }: { rating: number | null | undefined }) {
  const value = validScaleValue(rating);
  if (value === null) return null;
  return (
    <span className="rating-stars" role="img"
      aria-label={`Avaliação do treino: ${value} de 5 estrelas`}>
      {"★".repeat(value)}{"☆".repeat(5 - value)}
    </span>
  );
}
