import type { PrescribedTechnique } from "./plans.js";
export type RecordField = "drops" | "otherSide" | "extraSet" | "addSet" | "warmup" | "copyPrevious" | "lastSuggestion" | "editTechniques" | "comment" | "exerciseVideo" | "techniqueInfo" | "techniqueVideo" | "personalRecord" | "restHint";
export type RecordDisplayConfig = Record<RecordField, boolean>;
/** Configuração salva no item: só os desvios do padrão derivado. */
export type RecordDisplayOverrides = Partial<RecordDisplayConfig>;
export declare const RECORD_FIELD_LABELS: Record<RecordField, string>;
export declare const RECORD_FIELDS: RecordField[];
/**
 * Padrão derivado da técnica prescrita (e do nome do exercício):
 * - técnica estrutural com quedas (drop-set, rest-pause, 1 Rest, cluster,
 *   strip-set...) já mostra as quedas;
 * - qualquer técnica prescrita mostra o aviso ⚠️ com a descrição dela,
 *   para executar certo sem abrir nada;
 * - "Aquecer Antes" libera o aquecimento;
 * - exercício unilateral/alternado libera o outro lado;
 * - todo o resto nasce desligado: tela clean, só registrar, tempo e
 *   próximo. Vídeo, comentário, sugestão, máxima, editar técnicas e
 *   botões extras só aparecem se forem ligados na planilha.
 */
export declare function defaultRecordDisplay(techniques: PrescribedTechnique[], exerciseName?: string): RecordDisplayConfig;
/**
 * Configuração efetiva do registro: padrão derivado da técnica com os
 * desvios salvos no item por cima. Valor salvo inválido é ignorado.
 */
export declare function resolveRecordDisplay(techniques: PrescribedTechnique[], overrides: RecordDisplayOverrides | null | undefined, exerciseName?: string): RecordDisplayConfig;
/**
 * O que salvar no item: só os campos que diferem do padrão derivado.
 * Assim, trocar a técnica depois atualiza o padrão do que não foi
 * mexido na mão, e o que foi configurado continua valendo.
 */
export declare function recordDisplayOverrides(config: RecordDisplayConfig, techniques: PrescribedTechnique[], exerciseName?: string): RecordDisplayOverrides;
