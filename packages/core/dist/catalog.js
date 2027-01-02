export const VIDEO_SOURCES = ["youtube", "tiktok", "instagram"];
export const VIDEO_SOURCE_LABELS = {
    youtube: "YouTube",
    tiktok: "TikTok",
    instagram: "Instagram",
};
export function emptyVideoLinks() {
    return {
        youtube: { url: null, status: "missing", note: null },
        tiktok: { url: null, status: "missing", note: null },
        instagram: { url: null, status: "missing", note: null },
    };
}
/** Vídeo antigo (coluna única) entra como fonte YouTube, com a tag. */
export function videoLinksFromLegacy(url, status, note) {
    const links = emptyVideoLinks();
    links.youtube = { url, status, note };
    return links;
}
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
const TIKTOK_ID = /^\d{5,30}$/;
const INSTAGRAM_ID = /^[A-Za-z0-9_-]{5,30}$/;
function parseUrl(url) {
    try {
        const parsed = new URL(url.trim());
        return parsed.protocol === "https:" || parsed.protocol === "http:"
            ? parsed
            : null;
    }
    catch {
        return null;
    }
}
function hostOf(parsed) {
    return parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
}
function pathParts(parsed) {
    return parsed.pathname.split("/").filter(Boolean);
}
/**
 * Extrai o id do vídeo de uma URL do YouTube (watch, shorts, youtu.be ou
 * embed). Retorna null para qualquer outra coisa.
 */
export function youtubeVideoId(url) {
    const parsed = parseUrl(url);
    if (!parsed)
        return null;
    const host = hostOf(parsed);
    let id = null;
    if (host === "youtu.be") {
        id = pathParts(parsed)[0] ?? null;
    }
    else if (host === "youtube.com" || host === "music.youtube.com") {
        if (parsed.pathname === "/watch") {
            id = parsed.searchParams.get("v");
        }
        else {
            const parts = pathParts(parsed);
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
/** Id numérico de um link completo do TikTok; link curto não traz o id. */
export function tiktokVideoId(url) {
    const parsed = parseUrl(url);
    if (!parsed || hostOf(parsed) !== "tiktok.com")
        return null;
    const parts = pathParts(parsed);
    let id = null;
    if (parts[0]?.startsWith("@") && parts[1] === "video")
        id = parts[2] ?? null;
    else if (parts[0] === "video")
        id = parts[1] ?? null;
    else if (parts[0] === "embed" && parts[1] === "v2")
        id = parts[2] ?? null;
    else if (parts[0] === "player" && parts[1] === "v1")
        id = parts[2] ?? null;
    return id !== null && TIKTOK_ID.test(id) ? id : null;
}
function isTiktokShortUrl(parsed) {
    const host = hostOf(parsed);
    const parts = pathParts(parsed);
    if ((host === "vm.tiktok.com" || host === "vt.tiktok.com") && parts.length >= 1) {
        return /^[A-Za-z0-9_-]+$/.test(parts[0]);
    }
    return host === "tiktok.com" && parts[0] === "t" && Boolean(parts[1]);
}
/** Código de um Reel/post do Instagram (/reel/, /reels/, /p/, /tv/). */
export function instagramVideoId(url) {
    const parsed = parseUrl(url);
    if (!parsed || hostOf(parsed) !== "instagram.com")
        return null;
    const parts = pathParts(parsed);
    if (!["reel", "reels", "p", "tv"].includes(parts[0] ?? ""))
        return null;
    const id = parts[1] ?? null;
    return id !== null && INSTAGRAM_ID.test(id) ? id : null;
}
/**
 * Reconhece a fonte e a orientação pelo link: Shorts, TikTok e Reels
 * são verticais; vídeo normal do YouTube é horizontal.
 */
export function parseVideoUrl(url) {
    const parsed = parseUrl(url);
    if (!parsed)
        return null;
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
            embedUrl: `https://www.tiktok.com/player/v1/${tiktokId}` +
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
export function detectVideoSource(url) {
    return parseVideoUrl(url)?.source ?? null;
}
export function isValidVideoUrlForSource(source, url) {
    return detectVideoSource(url) === source;
}
/** Fontes preenchidas, na ordem YouTube → TikTok → Instagram. */
export function availableVideoSources(videos) {
    return VIDEO_SOURCES.filter((source) => Boolean(videos[source].url?.trim()));
}
/**
 * Status geral do item: faltando só com as três fontes vazias; uma
 * fonte conferida resolve mesmo com outra em revisão; só em revisão
 * quando toda fonte preenchida está marcada.
 */
export function overallVideoStatus(videos) {
    const filled = availableVideoSources(videos);
    if (filled.length === 0)
        return "missing";
    return filled.some((source) => videos[source].status !== "review")
        ? "ok"
        : "review";
}
/** Uma fonte toca direto; duas ou mais pedem o modal de escolha. */
export function videoChoiceMode(videos) {
    const count = availableVideoSources(videos).length;
    return count === 0 ? "none" : count === 1 ? "direct" : "choose";
}
/**
 * Aplica a edição de uma fonte. Link novo/trocado entra conferido e
 * limpa a tag "para revisar" daquela fonte; apagar tira a tag junto;
 * link igual preserva status e nota (a tag é da fonte, não do item, e
 * o usuário nunca a cria).
 */
export function applyVideoEdit(videos, source, rawUrl) {
    const url = rawUrl?.trim() ? rawUrl.trim() : null;
    const current = videos[source];
    if (url === current.url)
        return videos;
    return {
        ...videos,
        [source]: url
            ? { url, status: "ok", note: null }
            : { url: null, status: "missing", note: null },
    };
}
export const VIDEO_BADGES = {
    ok: null,
    review: "revisar vídeo",
    missing: "sem vídeo",
};
// ------------------------------------------------------------------
// CRUD do Catálogo: dono, visibilidade, nome duplicado e validação.
// Regras puras; quem grava e quem barra de verdade é o banco (RLS).
// Vídeo/descrição de item global continuam editáveis por aprovado
// (regra atual da tela/banco) e ficam fora daqui: canEditCatalogItem
// é a edição completa do item.
// ------------------------------------------------------------------
/** Os 14 grupos musculares do catálogo, na ordem do formulário. */
export const MUSCLE_GROUPS = [
    "Abdômen", "Aeróbio", "Antebraço", "Bíceps", "Costas", "Funcional",
    "Glúteos", "Manguito", "Ombro", "Panturrilha", "Peitoral",
    "Posterior", "Quadríceps", "Tríceps",
];
/** Tipos de técnica com o rótulo que a tela já mostra (KIND_LABELS). */
export const TECHNIQUE_KINDS = [
    { key: "estrutura", label: "estrutura da série" },
    { key: "execucao", label: "jeito de executar" },
    { key: "intensidade", label: "intensidade" },
    { key: "prescricao", label: "prescrição" },
    { key: "agrupamento", label: "agrupamento" },
    { key: "item_proprio", label: "item próprio do dia" },
    { key: "validar", label: "a validar" },
];
export const TECHNIQUE_KIND_LABELS = Object.fromEntries(TECHNIQUE_KINDS.map((kind) => [kind.key, kind.label]));
/**
 * Visibilidade efetiva: a gravada, ou o padrão de quem não tem a
 * coluna preenchida — seed sem dono é global, item com dono é
 * pessoal.
 */
export function catalogItemVisibility(item) {
    return item.visibility ?? (item.ownerId ? "personal" : "global");
}
/** O item é do usuário? Seed sem dono não é de ninguém. */
export function isCatalogItemMine(item, userId) {
    return Boolean(userId) && item.ownerId === userId;
}
/**
 * Edição completa do item: o dono edita o dele (pessoal ou global);
 * o admin edita item de seed (sem dono). Item de outro usuário
 * ninguém mais edita por completo, nem o admin.
 */
export function canEditCatalogItem(item, actor) {
    if (isCatalogItemMine(item, actor.userId))
        return true;
    return actor.isAdmin && !item.ownerId;
}
/**
 * Interruptor global: só o admin, e só em item dele ou de seed sem
 * dono. Usuário comum não tem a opção (cria só pessoal) e item de
 * outro usuário o admin não expõe nem esconde.
 */
export function canToggleCatalogGlobal(item, actor) {
    return actor.isAdmin
        && (isCatalogItemMine(item, actor.userId) || !item.ownerId);
}
/**
 * Selo discreto de visibilidade no card. Decisão: o selo só aparece
 * onde ele informa algo — nos itens do próprio usuário (global ou
 * pessoal, para ele saber o que expôs) e, para o admin, também nos
 * itens de seed. Usuário comum não vê selo em item global (é o
 * catálogo de todo mundo, selo ali é ruído) nem o admin vê selo em
 * item de outro usuário.
 */
export function catalogVisibilityBadge(item, actor) {
    const showsBadge = isCatalogItemMine(item, actor.userId)
        || (actor.isAdmin && !item.ownerId);
    if (!showsBadge)
        return null;
    return catalogItemVisibility(item) === "global" ? "global" : "pessoal";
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
export function catalogNameConflict(items, name, opts) {
    const wanted = normalizeText(name);
    if (wanted === "")
        return null;
    const label = opts.itemLabel ?? "item";
    const visible = items.filter((item) => !item.archived
        && item.id !== opts.excludeId
        && normalizeText(item.name) === wanted
        && (catalogItemVisibility(item) === "global"
            || isCatalogItemMine(item, opts.userId)));
    const global = visible.find((item) => catalogItemVisibility(item) === "global");
    if (global) {
        return `Já existe "${global.name.trim()}" como ${label} global. `
            + "Escolha outro nome.";
    }
    const personal = visible[0];
    if (personal) {
        return `Você já tem "${personal.name.trim()}" como ${label} pessoal. `
            + "Escolha outro nome.";
    }
    return null;
}
/**
 * Apelidos digitados separados por vírgula: apara, descarta vazio e
 * duplicado sem acento nem caixa, mantendo a primeira grafia.
 */
export function parseAliases(text) {
    const aliases = [];
    const seen = new Set();
    for (const part of (text ?? "").split(",")) {
        const alias = part.trim();
        const key = normalizeText(alias);
        if (key === "" || seen.has(key))
            continue;
        seen.add(key);
        aliases.push(alias);
    }
    return aliases;
}
const TECHNIQUE_PARAM_FIELDS = [
    { key: "drops", label: "Quedas", min: 1 },
    { key: "pauseSec", label: "Pausa entre quedas (s)", min: 0 },
    { key: "blockReps", label: "Reps por bloco", min: 1 },
    { key: "blockRestSec", label: "Descanso entre blocos (s)", min: 0 },
    { key: "ladderStepSec", label: "Segundos por degrau da escada", min: 1 },
    { key: "holdSec", label: "Segurar no pico (s)", min: 0 },
];
/**
 * Parâmetros da técnica a partir do formulário: campo vazio não
 * entra; preenchido precisa ser inteiro (quedas, reps por bloco e
 * degrau da escada de pelo menos 1; tempos podem ser 0, como a
 * pausa do drop-set). Com degrau de escada, o registro vira
 * recordType "ladder". Erro volta com params vazio: nada parcial
 * para salvar sem querer.
 */
export function buildTechniqueParams(input) {
    const params = {};
    for (const field of TECHNIQUE_PARAM_FIELDS) {
        const raw = input[field.key];
        if (raw === null || raw === undefined)
            continue;
        if (typeof raw === "string" && raw.trim() === "")
            continue;
        const value = typeof raw === "string" && /^\d+$/.test(raw.trim())
            ? Number(raw.trim())
            : typeof raw === "number" ? raw : Number.NaN;
        if (!Number.isInteger(value) || value < field.min) {
            return {
                params: {},
                error: `${field.label} precisa ser um número inteiro `
                    + `de pelo menos ${field.min}.`,
            };
        }
        params[field.key] = value;
    }
    if (params.ladderStepSec !== undefined)
        params.recordType = "ladder";
    return { params, error: null };
}
/** Validação básica do exercício: nome e grupo dos 14, obrigatórios. */
export function validateCatalogExerciseInput(input) {
    if (!input.name?.trim())
        return "Dê um nome ao exercício.";
    if (!input.muscleGroup?.trim()) {
        return "Escolha o grupo muscular do exercício.";
    }
    if (!MUSCLE_GROUPS.includes(input.muscleGroup)) {
        return "Escolha um grupo muscular válido.";
    }
    return null;
}
/** Validação básica da técnica: nome e tipo válido, obrigatórios. */
export function validateCatalogTechniqueInput(input) {
    if (!input.name?.trim())
        return "Dê um nome à técnica.";
    if (!input.kind?.trim())
        return "Escolha o tipo da técnica.";
    if (!TECHNIQUE_KINDS.some((kind) => kind.key === input.kind)) {
        return "Escolha um tipo de técnica válido.";
    }
    return null;
}
