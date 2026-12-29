import { type PrescribedTechnique } from "./plans.js";
export type PlanRecordField = "extraSet" | "copyPrevious" | "lastSuggestion" | "comment" | "exerciseVideo" | "techniqueInfo" | "techniqueVideo" | "personalRecord" | "restHint" | "extraExercise";
export type ExerciseRecordField = "drops" | "otherSide" | "warmup" | "editTechniques";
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
export declare const RECORD_FIELD_LABELS: Record<RecordField, string>;
export declare const PLAN_RECORD_FIELDS: PlanRecordField[];
export declare const EXERCISE_RECORD_FIELDS: ExerciseRecordField[];
export declare const RECORD_FIELDS: RecordField[];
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
export declare function defaultRecordDisplay(techniques: PrescribedTechnique[], exerciseName?: string): RecordDisplayConfig;
/** Padrão dos campos de planilha, sem depender de um exercício. */
export declare function defaultPlanRecordDisplay(): Record<PlanRecordField, boolean>;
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
export declare function resolveRecordDisplay(techniques: PrescribedTechnique[], planOverrides: RecordDisplayOverrides | null | undefined, itemOverrides: RecordDisplayOverrides | null | undefined, exerciseName?: string): RecordDisplayConfig;
/**
 * O que salvar na planilha: só os campos de planilha que diferem do
 * padrão. Assim, o que não foi mexido na mão segue o padrão.
 */
export declare function planRecordDisplayOverrides(config: Record<PlanRecordField, boolean>): RecordDisplayOverrides;
/**
 * O que salvar no exercício: só os campos de exercício que diferem do
 * padrão derivado da técnica. Trocar a técnica depois atualiza o padrão
 * do que não foi mexido na mão.
 */
export declare function exerciseRecordDisplayOverrides(config: RecordDisplayConfig, techniques: PrescribedTechnique[], exerciseName?: string): RecordDisplayOverrides;
