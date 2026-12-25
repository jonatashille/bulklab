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

/**
 * Extrai o id do vídeo de uma URL do YouTube (watch, shorts, youtu.be ou
 * embed). Retorna null para qualquer outra coisa.
 */
export function youtubeVideoId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^(www\.|m\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (host === "youtube.com") {
    if (parsed.pathname === "/watch") {
      id = parsed.searchParams.get("v");
    } else {
      const parts = parsed.pathname.split("/").filter(Boolean);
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

export const VIDEO_BADGES: Record<VideoStatus, string | null> = {
  ok: null,
  review: "revisar vídeo",
  missing: "sem vídeo",
};
