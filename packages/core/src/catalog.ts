export type VideoStatus = "ok" | "review" | "missing";
export type VideoSource = "youtube" | "tiktok" | "instagram";
export type VideoOrientation = "horizontal" | "vertical";

export interface VideoLink {
  url: string | null;
  status: VideoStatus;
  note: string | null;
}

export type VideoLinks = Record<VideoSource, VideoLink>;

export const VIDEO_SOURCES: VideoSource[] = ["youtube", "tiktok", "instagram"];
export const VIDEO_SOURCE_LABELS: Record<VideoSource, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
};

export function emptyVideoLinks(): VideoLinks {
  return {
    youtube: { url: null, status: "missing", note: null },
    tiktok: { url: null, status: "missing", note: null },
    instagram: { url: null, status: "missing", note: null },
  };
}

/** Vídeo antigo (coluna única) entra como fonte YouTube, com a tag. */
export function videoLinksFromLegacy(
  url: string | null,
  status: VideoStatus,
  note: string | null,
): VideoLinks {
  const links = emptyVideoLinks();
  links.youtube = { url, status, note };
  return links;
}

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
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function matchesQuery(name: string, aliases: string[], query: string): boolean {
  const q = normalizeText(query);
  if (q === "") return true;
  if (normalizeText(name).includes(q)) return true;
  return aliases.some((alias) => normalizeText(alias).includes(q));
}

export function filterExercises(
  exercises: CatalogExercise[],
  query: string,
  muscleGroup: string | null,
): CatalogExercise[] {
  return exercises.filter(
    (exercise) =>
      !exercise.archived &&
      (muscleGroup === null || exercise.muscleGroup === muscleGroup) &&
      matchesQuery(exercise.name, exercise.aliases, query),
  );
}

export function filterTechniques(
  techniques: CatalogTechnique[],
  query: string,
): CatalogTechnique[] {
  return techniques.filter(
    (technique) =>
      !technique.archived && matchesQuery(technique.name, technique.aliases, query),
  );
}

/** Grupos musculares presentes no catálogo ativo, em ordem alfabética. */
export function muscleGroups(exercises: CatalogExercise[]): string[] {
  const groups = new Set<string>();
  for (const exercise of exercises) {
    if (!exercise.archived) groups.add(exercise.muscleGroup);
  }
  return [...groups].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
const TIKTOK_ID = /^\d{5,30}$/;
const INSTAGRAM_ID = /^[A-Za-z0-9_-]{5,30}$/;

function parseUrl(url: string): URL | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function hostOf(parsed: URL): string {
  return parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
}

function pathParts(parsed: URL): string[] {
  return parsed.pathname.split("/").filter(Boolean);
}

/**
 * Extrai o id do vídeo de uma URL do YouTube (watch, shorts, youtu.be ou
 * embed). Retorna null para qualquer outra coisa.
 */
export function youtubeVideoId(url: string): string | null {
  const parsed = parseUrl(url);
  if (!parsed) return null;
  const host = hostOf(parsed);
  let id: string | null = null;
  if (host === "youtu.be") {
    id = pathParts(parsed)[0] ?? null;
  } else if (host === "youtube.com" || host === "music.youtube.com") {
    if (parsed.pathname === "/watch") {
      id = parsed.searchParams.get("v");
    } else {
      const parts = pathParts(parsed);
      if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") {
        id = parts[1] ?? null;
      }
    }
  }
  return id !== null && YOUTUBE_ID.test(id) ? id : null;
}

export function isValidYoutubeUrl(url: string): boolean {
  return youtubeVideoId(url) !== null;
}

/**
 * URL de embed do vídeo. Sempre www.youtube.com/embed: o domínio
 * youtube-nocookie não abre em alguns clientes.
 */
export function youtubeEmbedUrl(url: string | null): string | null {
  if (!url) return null;
  const id = youtubeVideoId(url);
  return id === null ? null : `https://www.youtube.com/embed/${id}`;
}

/** Id numérico de um link completo do TikTok; link curto não traz o id. */
export function tiktokVideoId(url: string): string | null {
  const parsed = parseUrl(url);
  if (!parsed || hostOf(parsed) !== "tiktok.com") return null;
  const parts = pathParts(parsed);
  let id: string | null = null;
  if (parts[0]?.startsWith("@") && parts[1] === "video") id = parts[2] ?? null;
  else if (parts[0] === "video") id = parts[1] ?? null;
  else if (parts[0] === "embed" && parts[1] === "v2") id = parts[2] ?? null;
  else if (parts[0] === "player" && parts[1] === "v1") id = parts[2] ?? null;
  return id !== null && TIKTOK_ID.test(id) ? id : null;
}

function isTiktokShortUrl(parsed: URL): boolean {
  const host = hostOf(parsed);
  const parts = pathParts(parsed);
  if ((host === "vm.tiktok.com" || host === "vt.tiktok.com") && parts.length >= 1) {
    return /^[A-Za-z0-9_-]+$/.test(parts[0]);
  }
  return host === "tiktok.com" && parts[0] === "t" && Boolean(parts[1]);
}

/** Código de um Reel/post do Instagram (/reel/, /reels/, /p/, /tv/). */
export function instagramVideoId(url: string): string | null {
  const parsed = parseUrl(url);
  if (!parsed || hostOf(parsed) !== "instagram.com") return null;
  const parts = pathParts(parsed);
  if (!["reel", "reels", "p", "tv"].includes(parts[0] ?? "")) return null;
  const id = parts[1] ?? null;
  return id !== null && INSTAGRAM_ID.test(id) ? id : null;
}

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
export function parseVideoUrl(url: string): ParsedVideoUrl | null {
  const parsed = parseUrl(url);
  if (!parsed) return null;
  const parts = pathParts(parsed);

  const youtubeId = youtubeVideoId(url);
  if (youtubeId) {
    return {
      source: "youtube",
      id: youtubeId,
      orientation: parts[0] === "shorts" ? "vertical" : "horizontal",
      embedUrl: `https://www.youtube.com/embed/${youtubeId}`,
      openUrl: url.trim(),
    };
  }

  const tiktokId = tiktokVideoId(url);
  if (tiktokId) {
    return {
      source: "tiktok",
      id: tiktokId,
      orientation: "vertical",
      embedUrl:
        `https://www.tiktok.com/player/v1/${tiktokId}` +
        "?autoplay=0&description=1&music_info=1",
      openUrl: url.trim(),
    };
  }
  if (isTiktokShortUrl(parsed)) {
    return {
      source: "tiktok",
      id: null,
      orientation: "vertical",
      embedUrl: null,
      openUrl: url.trim(),
    };
  }

  const instagramId = instagramVideoId(url);
  if (instagramId) {
    const kind = parts[0] === "p" ? "p" : parts[0] === "tv" ? "tv" : "reel";
    return {
      source: "instagram",
      id: instagramId,
      orientation: "vertical",
      embedUrl: `https://www.instagram.com/${kind}/${instagramId}/embed/`,
      openUrl: url.trim(),
    };
  }

  return null;
}

export function detectVideoSource(url: string): VideoSource | null {
  return parseVideoUrl(url)?.source ?? null;
}

export function isValidVideoUrlForSource(source: VideoSource, url: string): boolean {
  return detectVideoSource(url) === source;
}

/** Fontes preenchidas, na ordem YouTube → TikTok → Instagram. */
export function availableVideoSources(videos: VideoLinks): VideoSource[] {
  return VIDEO_SOURCES.filter((source) => Boolean(videos[source].url?.trim()));
}

/**
 * Status geral do item: faltando só com as três fontes vazias; uma
 * fonte conferida resolve mesmo com outra em revisão; só em revisão
 * quando toda fonte preenchida está marcada.
 */
export function overallVideoStatus(videos: VideoLinks): VideoStatus {
  const filled = availableVideoSources(videos);
  if (filled.length === 0) return "missing";
  return filled.some((source) => videos[source].status !== "review")
    ? "ok"
    : "review";
}

/** Uma fonte toca direto; duas ou mais pedem o modal de escolha. */
export function videoChoiceMode(
  videos: VideoLinks,
): "none" | "direct" | "choose" {
  const count = availableVideoSources(videos).length;
  return count === 0 ? "none" : count === 1 ? "direct" : "choose";
}

/**
 * Aplica a edição de uma fonte. Link novo/trocado entra conferido e
 * limpa a tag "para revisar" daquela fonte; apagar tira a tag junto;
 * link igual preserva status e nota (a tag é da fonte, não do item, e
 * o usuário nunca a cria).
 */
export function applyVideoEdit(
  videos: VideoLinks,
  source: VideoSource,
  rawUrl: string | null,
): VideoLinks {
  const url = rawUrl?.trim() ? rawUrl.trim() : null;
  const current = videos[source];
  if (url === current.url) return videos;
  return {
    ...videos,
    [source]: url
      ? { url, status: "ok" as VideoStatus, note: null }
      : { url: null, status: "missing" as VideoStatus, note: null },
  };
}

export const VIDEO_BADGES: Record<VideoStatus, string | null> = {
  ok: null,
  review: "revisar vídeo",
  missing: "sem vídeo",
};
