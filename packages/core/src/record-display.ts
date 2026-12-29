// Tela de exercício clean: o que aparece no registro é configurado na
// montagem, em dois níveis decididos por Jonatas em 27/12/2026:
// - por planilha: vídeo do exercício, vídeo da técnica, descrição da
//   técnica, comentário, carga máxima, sugestão da última vez, descanso
//   sugerido, copiar série anterior, série extra e adicionar exercício
//   extra ao fim do dia (29/12/2026, nasce ligado);
// - por exercício: editar técnicas feitas, adicionar queda, outro
//   lado e aquecimento. As quedas prescritas na técnica sempre
//   aparecem no registro; o interruptor controla só o botão de
//   adicionar nova queda (separação pedida em 27/12/2026).
// No treino aparece só o configurado, sem botão para revelar o resto;
// para mudar, edita-se a planilha. "Adicionar série" saiu: fica só a
// série extra.

import { techniqueRecordFields, type PrescribedTechnique } from "./plans.js";

export type PlanRecordField =
  | "extraSet" | "copyPrevious" | "lastSuggestion" | "comment"
  | "exerciseVideo" | "techniqueInfo" | "techniqueVideo"
  | "personalRecord" | "restHint" | "extraExercise";

export type ExerciseRecordField =
  | "drops" | "otherSide" | "warmup" | "editTechniques";

export type RecordField = PlanRecordField | ExerciseRecordField;

export type RecordDisplayConfig = Record<RecordField, boolean>;

/**
 * Configuração salva: só os desvios do padrão. `addSet` é legado da
 * configuração anterior (só por exercício): continua sendo lido para
 * não perder o que já foi salvo — vira série extra — mas não é mais
 * gravado nem aparece na tela.
 */
export type RecordDisplayOverrides = Partial<RecordDisplayConfig> & {
  addSet?: boolean;
};

export const RECORD_FIELD_LABELS: Record<RecordField, string> = {
  drops: "Adicionar queda no treino",
  otherSide: "Outro lado",
  extraSet: "Série extra",
  warmup: "Aquecimento",
  copyPrevious: "Copiar série anterior",
  lastSuggestion: "Sugestão da última vez",
  editTechniques: "Editar técnicas feitas",
  comment: "Comentário",
  exerciseVideo: "Vídeo do exercício",
  techniqueInfo: "Descrição da técnica",
  techniqueVideo: "Vídeo da técnica",
  personalRecord: "Carga máxima de referência",
  restHint: "Descanso entre séries",
  extraExercise: "Adicionar exercício ao dia",
};

export const PLAN_RECORD_FIELDS: PlanRecordField[] = [
  "exerciseVideo", "techniqueVideo", "techniqueInfo", "comment",
  "personalRecord", "lastSuggestion", "restHint", "copyPrevious",
  "extraSet", "extraExercise",
];

export const EXERCISE_RECORD_FIELDS: ExerciseRecordField[] = [
  "editTechniques", "drops", "otherSide", "warmup",
];

export const RECORD_FIELDS: RecordField[] = [
  ...PLAN_RECORD_FIELDS, ...EXERCISE_RECORD_FIELDS,
];

const normalize = (value: string): string =>
  value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Padrão derivado da técnica prescrita (e do nome do exercício):
 * - as quedas prescritas na técnica (quantidade, pausa e escopo)
 *   sempre aparecem no registro, porque foram configuradas na
 *   planilha; o botão de adicionar nova queda nasce desligado — só
 *   aparece se for ligado no exercício;
 * - qualquer técnica prescrita mostra o aviso ⚠️ com a descrição dela
 *   recolhida, para executar certo sem poluir a tela;
 * - "Aquecer Antes" libera o aquecimento;
 * - exercício unilateral/alternado libera o outro lado, e técnica
 *   No-Stop também (alterna os lados sem parar), mesmo combinada;
 * - vídeo do exercício e da técnica nascem ligados (29/12/2026): o
 *   botão Vídeo aparece também dentro da folha de registro, não só
 *   no card da lista; quem não quiser desliga na planilha e o
 *   desligamento explícito é respeitado;
 * - todo o resto nasce desligado: tela clean, só registrar, tempo e
 *   próximo. Comentário, sugestão, máxima, editar técnicas e
 *   botões extras só aparecem se forem ligados na planilha.
 */
export function defaultRecordDisplay(
  techniques: PrescribedTechnique[],
  exerciseName = "",
): RecordDisplayConfig {
  const name = normalize(exerciseName);
  return {
    drops: false,
    otherSide: /unilateral|alternad|um lado|uma perna|um braco/.test(name) ||
      techniqueRecordFields(techniques).otherSide,
    extraSet: false,
    warmup: techniques.some((t) => normalize(t.name).includes("aquec")),
    copyPrevious: false,
    lastSuggestion: false,
    editTechniques: false,
    comment: false,
    exerciseVideo: true,
    techniqueInfo: techniques.length > 0,
    techniqueVideo: true,
    personalRecord: false,
    restHint: false,
    extraExercise: true,
  };
}

/** Padrão dos campos de planilha, sem depender de um exercício. */
export function defaultPlanRecordDisplay(): Record<PlanRecordField, boolean> {
  return {
    extraSet: false,
    copyPrevious: false,
    lastSuggestion: false,
    comment: false,
    exerciseVideo: true,
    techniqueInfo: true,
    techniqueVideo: true,
    personalRecord: false,
    restHint: false,
    extraExercise: true,
  };
}

const applyFields = <F extends RecordField>(
  config: RecordDisplayConfig,
  fields: F[],
  overrides: RecordDisplayOverrides | null | undefined,
) => {
  if (!overrides) return;
  for (const field of fields) {
    if (typeof overrides[field] === "boolean") config[field] = overrides[field];
  }
};

/**
 * Configuração efetiva do registro: padrão derivado da técnica, com os
 * desvios da planilha nos campos de planilha e os do exercício nos
 * campos de exercício.
 *
 * Migração sem perda da configuração anterior (só por exercício): campo
 * de planilha salvo no item continua valendo enquanto a planilha não
 * configurar aquele campo; configuração explícita da planilha vence.
 * O legado `addSet` ligado vira série extra, salvo se a planilha
 * configurar a série extra explicitamente.
 */
export function resolveRecordDisplay(
  techniques: PrescribedTechnique[],
  planOverrides: RecordDisplayOverrides | null | undefined,
  itemOverrides: RecordDisplayOverrides | null | undefined,
  exerciseName = "",
): RecordDisplayConfig {
  const config = defaultRecordDisplay(techniques, exerciseName);
  // Legado por exercício nos campos que viraram de planilha.
  applyFields(config, PLAN_RECORD_FIELDS, itemOverrides);
  if (itemOverrides?.addSet === true) config.extraSet = true;
  // Nível certo de cada campo vence o legado.
  applyFields(config, PLAN_RECORD_FIELDS, planOverrides);
  applyFields(config, EXERCISE_RECORD_FIELDS, itemOverrides);
  return config;
}

/**
 * O que salvar na planilha: só os campos de planilha que diferem do
 * padrão. Assim, o que não foi mexido na mão segue o padrão.
 */
export function planRecordDisplayOverrides(
  config: Record<PlanRecordField, boolean>,
): RecordDisplayOverrides {
  const base = defaultPlanRecordDisplay();
  const overrides: RecordDisplayOverrides = {};
  for (const field of PLAN_RECORD_FIELDS) {
    if (config[field] !== base[field]) overrides[field] = config[field];
  }
  return overrides;
}

/**
 * O que salvar no exercício: só os campos de exercício que diferem do
 * padrão derivado da técnica. Trocar a técnica depois atualiza o padrão
 * do que não foi mexido na mão.
 */
export function exerciseRecordDisplayOverrides(
  config: RecordDisplayConfig,
  techniques: PrescribedTechnique[],
  exerciseName = "",
): RecordDisplayOverrides {
  const base = defaultRecordDisplay(techniques, exerciseName);
  const overrides: RecordDisplayOverrides = {};
  for (const field of EXERCISE_RECORD_FIELDS) {
    if (config[field] !== base[field]) overrides[field] = config[field];
  }
  return overrides;
}
