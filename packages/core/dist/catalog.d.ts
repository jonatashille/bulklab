export type VideoStatus = "ok" | "review" | "missing";
export type VideoSource = "youtube" | "tiktok" | "instagram";
export type VideoOrientation = "horizontal" | "vertical";
export interface VideoLink {
    url: string | null;
    status: VideoStatus;
    note: string | null;
}
export type VideoLinks = Record<VideoSource, VideoLink>;
export declare const VIDEO_SOURCES: VideoSource[];
export declare const VIDEO_SOURCE_LABELS: Record<VideoSource, string>;
export declare function emptyVideoLinks(): VideoLinks;
/** Vídeo antigo (coluna única) entra como fonte YouTube, com a tag. */
export declare function videoLinksFromLegacy(url: string | null, status: VideoStatus, note: string | null): VideoLinks;
/**
 * Visibilidade de item do catálogo criado por usuário (CRUD do
 * Catálogo): pessoal só o dono vê; global todo aprovado vê. O seed
 * atual é global sem dono (ownerId null). Item criado pelo admin
 * pode virar global pelo interruptor; outro usuário cria só pessoal.
 */
export type CatalogVisibility = "personal" | "global";
export interface CatalogExercise {
    id: number;
    name: string;
    muscleGroup: string;
    subgroup: string | null;
    modality: string | null;
    description?: string | null;
    aliases: string[];
    videos: VideoLinks;
    archived: boolean;
    /** Dono do item; null/ausente é seed (sem dono). */
    ownerId?: string | null;
    /** Ausente: seed é global, item com dono é pessoal. */
    visibility?: CatalogVisibility;
}
export interface CatalogTechnique {
    id: number;
    name: string;
    kind: string;
    description: string | null;
    params: Record<string, unknown>;
    aliases: string[];
    videos: VideoLinks;
    archived: boolean;
    /** Dono do item; null/ausente é seed (sem dono). */
    ownerId?: string | null;
    /** Ausente: seed é global, item com dono é pessoal. */
    visibility?: CatalogVisibility;
}
/** Minúsculas sem acento, para busca tolerante ("triceps" acha "Tríceps"). */
export declare function normalizeText(text: string): string;
export declare function filterExercises(exercises: CatalogExercise[], query: string, muscleGroup: string | null): CatalogExercise[];
export declare function filterTechniques(techniques: CatalogTechnique[], query: string): CatalogTechnique[];
/** Grupos musculares presentes no catálogo ativo, em ordem alfabética. */
export declare function muscleGroups(exercises: CatalogExercise[]): string[];
/**
 * Extrai o id do vídeo de uma URL do YouTube (watch, shorts, youtu.be ou
 * embed). Retorna null para qualquer outra coisa.
 */
export declare function youtubeVideoId(url: string): string | null;
export declare function isValidYoutubeUrl(url: string): boolean;
/**
 * URL de embed do vídeo. Sempre www.youtube.com/embed: o domínio
 * youtube-nocookie não abre em alguns clientes.
 */
export declare function youtubeEmbedUrl(url: string | null): string | null;
/** Id numérico de um link completo do TikTok; link curto não traz o id. */
export declare function tiktokVideoId(url: string): string | null;
/** Código de um Reel/post do Instagram (/reel/, /reels/, /p/, /tv/). */
export declare function instagramVideoId(url: string): string | null;
export interface ParsedVideoUrl {
    source: VideoSource;
    /** Null só no link curto do TikTok, que não expõe o id. */
    id: string | null;
    orientation: VideoOrientation;
    /** Player oficial embutido; null quando só dá para abrir no app. */
    embedUrl: string | null;
    openUrl: string;
}
/**
 * Reconhece a fonte e a orientação pelo link: Shorts, TikTok e Reels
 * são verticais; vídeo normal do YouTube é horizontal.
 */
export declare function parseVideoUrl(url: string): ParsedVideoUrl | null;
export declare function detectVideoSource(url: string): VideoSource | null;
export declare function isValidVideoUrlForSource(source: VideoSource, url: string): boolean;
/** Fontes preenchidas, na ordem YouTube → TikTok → Instagram. */
export declare function availableVideoSources(videos: VideoLinks): VideoSource[];
/**
 * Status geral do item: faltando só com as três fontes vazias; uma
 * fonte conferida resolve mesmo com outra em revisão; só em revisão
 * quando toda fonte preenchida está marcada.
 */
export declare function overallVideoStatus(videos: VideoLinks): VideoStatus;
/** Uma fonte toca direto; duas ou mais pedem o modal de escolha. */
export declare function videoChoiceMode(videos: VideoLinks): "none" | "direct" | "choose";
/**
 * Aplica a edição de uma fonte. Link novo/trocado entra conferido e
 * limpa a tag "para revisar" daquela fonte; apagar tira a tag junto;
 * link igual preserva status e nota (a tag é da fonte, não do item, e
 * o usuário nunca a cria).
 */
export declare function applyVideoEdit(videos: VideoLinks, source: VideoSource, rawUrl: string | null): VideoLinks;
export declare const VIDEO_BADGES: Record<VideoStatus, string | null>;
/** Os 14 grupos musculares do catálogo, na ordem do formulário. */
export declare const MUSCLE_GROUPS: readonly ["Abdômen", "Aeróbio", "Antebraço", "Bíceps", "Costas", "Funcional", "Glúteos", "Manguito", "Ombro", "Panturrilha", "Peitoral", "Posterior", "Quadríceps", "Tríceps"];
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
/** Tipos de técnica com o rótulo que a tela já mostra (KIND_LABELS). */
export declare const TECHNIQUE_KINDS: readonly [{
    readonly key: "estrutura";
    readonly label: "estrutura da série";
}, {
    readonly key: "execucao";
    readonly label: "jeito de executar";
}, {
    readonly key: "intensidade";
    readonly label: "intensidade";
}, {
    readonly key: "prescricao";
    readonly label: "prescrição";
}, {
    readonly key: "agrupamento";
    readonly label: "agrupamento";
}, {
    readonly key: "item_proprio";
    readonly label: "item próprio do dia";
}, {
    readonly key: "validar";
    readonly label: "a validar";
}];
export type TechniqueKind = (typeof TECHNIQUE_KINDS)[number]["key"];
export declare const TECHNIQUE_KIND_LABELS: Record<TechniqueKind, string>;
/** Dono/visibilidade de um item, exercício ou técnica. */
export interface CatalogItemOwnership {
    ownerId?: string | null;
    visibility?: CatalogVisibility;
}
/** Quem está agindo: usuário logado e se é o admin (app_admins). */
export interface CatalogActor {
    userId: string | null;
    isAdmin: boolean;
}
/**
 * Visibilidade efetiva: a gravada, ou o padrão de quem não tem a
 * coluna preenchida — seed sem dono é global, item com dono é
 * pessoal.
 */
export declare function catalogItemVisibility(item: CatalogItemOwnership): CatalogVisibility;
/** O item é do usuário? Seed sem dono não é de ninguém. */
export declare function isCatalogItemMine(item: CatalogItemOwnership, userId: string | null | undefined): boolean;
/**
 * Edição completa do item: o dono edita o dele (pessoal ou global);
 * o admin edita item de seed (sem dono). Item de outro usuário
 * ninguém mais edita por completo, nem o admin.
 */
export declare function canEditCatalogItem(item: CatalogItemOwnership, actor: CatalogActor): boolean;
/**
 * Interruptor global: só o admin, e só em item dele ou de seed sem
 * dono. Usuário comum não tem a opção (cria só pessoal) e item de
 * outro usuário o admin não expõe nem esconde.
 */
export declare function canToggleCatalogGlobal(item: CatalogItemOwnership, actor: CatalogActor): boolean;
/**
 * Selo discreto de visibilidade no card. Decisão: o selo só aparece
 * onde ele informa algo — nos itens do próprio usuário (global ou
 * pessoal, para ele saber o que expôs) e, para o admin, também nos
 * itens de seed. Usuário comum não vê selo em item global (é o
 * catálogo de todo mundo, selo ali é ruído) nem o admin vê selo em
 * item de outro usuário.
 */
export declare function catalogVisibilityBadge(item: CatalogItemOwnership, actor: CatalogActor): "global" | "pessoal" | null;
export interface CatalogNameItem extends CatalogItemOwnership {
    id: number;
    name: string;
    archived: boolean;
}
/**
 * Nome duplicado no catálogo visível do usuário: nunca dois globais
 * iguais, nunca dois pessoais iguais do mesmo dono — e pessoal
 * também não repete nome de global nem do próprio catálogo visível,
 * para não duplicar na busca dele. Pessoal de outro usuário é
 * invisível e pode repetir. Arquivado não conta (nome liberado) e
 * o próprio item em edição sai pela excludeId. Comparação sem
 * acento nem caixa. Retorna a mensagem pronta ou null sem conflito
 * (nome vazio é com a validação do formulário, não conflito).
 * Conflito com global é relatado antes do pessoal.
 */
export declare function catalogNameConflict(items: CatalogNameItem[], name: string, opts: {
    userId: string | null;
    excludeId?: number;
    itemLabel?: string;
}): string | null;
/**
 * Apelidos digitados separados por vírgula: apara, descarta vazio e
 * duplicado sem acento nem caixa, mantendo a primeira grafia.
 */
export declare function parseAliases(text: string | null | undefined): string[];
export interface TechniqueParamsInput {
    drops?: string | number | null;
    pauseSec?: string | number | null;
    blockReps?: string | number | null;
    blockRestSec?: string | number | null;
    ladderStepSec?: string | number | null;
    holdSec?: string | number | null;
}
/**
 * Parâmetros da técnica a partir do formulário: campo vazio não
 * entra; preenchido precisa ser inteiro (quedas, reps por bloco e
 * degrau da escada de pelo menos 1; tempos podem ser 0, como a
 * pausa do drop-set). Com degrau de escada, o registro vira
 * recordType "ladder". Erro volta com params vazio: nada parcial
 * para salvar sem querer.
 */
export declare function buildTechniqueParams(input: TechniqueParamsInput): {
    params: Record<string, unknown>;
    error: string | null;
};
export interface CatalogExerciseInput {
    name?: string | null;
    muscleGroup?: string | null;
}
/** Validação básica do exercício: nome e grupo dos 14, obrigatórios. */
export declare function validateCatalogExerciseInput(input: CatalogExerciseInput): string | null;
export interface CatalogTechniqueInput {
    name?: string | null;
    kind?: string | null;
}
/** Validação básica da técnica: nome e tipo válido, obrigatórios. */
export declare function validateCatalogTechniqueInput(input: CatalogTechniqueInput): string | null;
