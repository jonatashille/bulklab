export type VideoStatus = "ok" | "review" | "missing";
export interface CatalogExercise {
    id: number;
    name: string;
    muscleGroup: string;
    subgroup: string | null;
    modality: string | null;
    aliases: string[];
    videoUrl: string | null;
    videoStatus: VideoStatus;
    videoNote: string | null;
    archived: boolean;
}
export interface CatalogTechnique {
    id: number;
    name: string;
    kind: string;
    description: string | null;
    params: Record<string, unknown>;
    aliases: string[];
    videoUrl: string | null;
    videoStatus: VideoStatus;
    videoNote: string | null;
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
export declare const VIDEO_BADGES: Record<VideoStatus, string | null>;
