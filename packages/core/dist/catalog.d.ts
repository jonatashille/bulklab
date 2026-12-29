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
export interface CatalogExercise {
    id: number;
    name: string;
    muscleGroup: string;
    subgroup: string | null;
    modality: string | null;
    aliases: string[];
    videos: VideoLinks;
    archived: boolean;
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
