/** Minúsculas sem acento, para busca tolerante ("triceps" acha "Tríceps"). */
export function normalizeText(text) {
    return text
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .trim();
}
function matchesQuery(name, aliases, query) {
    const q = normalizeText(query);
    if (q === "")
        return true;
    if (normalizeText(name).includes(q))
        return true;
    return aliases.some((alias) => normalizeText(alias).includes(q));
}
export function filterExercises(exercises, query, muscleGroup) {
    return exercises.filter((exercise) => !exercise.archived &&
        (muscleGroup === null || exercise.muscleGroup === muscleGroup) &&
        matchesQuery(exercise.name, exercise.aliases, query));
}
export function filterTechniques(techniques, query) {
    return techniques.filter((technique) => !technique.archived && matchesQuery(technique.name, technique.aliases, query));
}
/** Grupos musculares presentes no catálogo ativo, em ordem alfabética. */
export function muscleGroups(exercises) {
    const groups = new Set();
    for (const exercise of exercises) {
        if (!exercise.archived)
            groups.add(exercise.muscleGroup);
    }
    return [...groups].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
/**
 * Extrai o id do vídeo de uma URL do YouTube (watch, shorts, youtu.be ou
 * embed). Retorna null para qualquer outra coisa.
 */
export function youtubeVideoId(url) {
    let parsed;
    try {
        parsed = new URL(url.trim());
    }
    catch {
        return null;
    }
    const host = parsed.hostname.replace(/^(www\.|m\.)/, "");
    let id = null;
    if (host === "youtu.be") {
        id = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    }
    else if (host === "youtube.com") {
        if (parsed.pathname === "/watch") {
            id = parsed.searchParams.get("v");
        }
        else {
            const parts = parsed.pathname.split("/").filter(Boolean);
            if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") {
                id = parts[1] ?? null;
            }
        }
    }
    return id !== null && YOUTUBE_ID.test(id) ? id : null;
}
export function isValidYoutubeUrl(url) {
    return youtubeVideoId(url) !== null;
}
/**
 * URL de embed do vídeo. Sempre www.youtube.com/embed: o domínio
 * youtube-nocookie não abre em alguns clientes.
 */
export function youtubeEmbedUrl(url) {
    if (!url)
        return null;
    const id = youtubeVideoId(url);
    return id === null ? null : `https://www.youtube.com/embed/${id}`;
}
export const VIDEO_BADGES = {
    ok: null,
    review: "revisar vídeo",
    missing: "sem vídeo",
};
