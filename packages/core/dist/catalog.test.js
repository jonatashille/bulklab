import { describe, expect, it } from "vitest";
import { MUSCLE_GROUPS, TECHNIQUE_KINDS, TECHNIQUE_KIND_LABELS, applyVideoEdit, availableVideoSources, buildTechniqueParams, canEditCatalogItem, canToggleCatalogGlobal, catalogItemVisibility, catalogNameConflict, catalogVisibilityBadge, detectVideoSource, emptyVideoLinks, filterExercises, filterTechniques, instagramVideoId, isCatalogItemMine, isValidVideoUrlForSource, isValidYoutubeUrl, muscleGroups, normalizeText, overallVideoStatus, parseAliases, parseVideoUrl, tiktokVideoId, validateCatalogExerciseInput, validateCatalogTechniqueInput, videoChoiceMode, videoLinksFromLegacy, youtubeEmbedUrl, youtubeVideoId, } from "./catalog.js";
const exercise = (partial) => ({
    id: 1,
    name: "Tríceps Testa",
    muscleGroup: "Tríceps",
    subgroup: null,
    modality: "musculação",
    aliases: [],
    videos: emptyVideoLinks(),
    archived: false,
    ...partial,
});
const technique = (partial) => ({
    id: 1,
    name: "Drop-Set",
    kind: "estrutura",
    description: null,
    params: {},
    aliases: [],
    videos: emptyVideoLinks(),
    archived: false,
    ...partial,
});
describe("normalizeText", () => {
    it("remove acento e caixa", () => {
        expect(normalizeText("  Tríceps ÁÉ ")).toBe("triceps ae");
    });
});
describe("filterExercises", () => {
    const list = [
        exercise({ id: 1, name: "Tríceps Testa", aliases: ["Testa com Barra W"] }),
        exercise({ id: 2, name: "Rosca Direta", muscleGroup: "Bíceps" }),
        exercise({ id: 3, name: "Tríceps Banco", archived: true }),
    ];
    it("busca sem acento pelo nome", () => {
        expect(filterExercises(list, "triceps testa", null).map((e) => e.id)).toEqual([1]);
    });
    it("busca pelo apelido", () => {
        expect(filterExercises(list, "barra w", null).map((e) => e.id)).toEqual([1]);
    });
    it("filtra por grupo muscular", () => {
        expect(filterExercises(list, "", "Bíceps").map((e) => e.id)).toEqual([2]);
    });
    it("combina busca e grupo, e esconde arquivado", () => {
        expect(filterExercises(list, "triceps", "Bíceps")).toEqual([]);
        expect(filterExercises(list, "triceps", null).map((e) => e.id)).toEqual([1]);
    });
});
describe("filterTechniques", () => {
    const list = [
        technique({ id: 1, name: "Aquecer Antes", aliases: ["Aquecimento"] }),
        technique({ id: 2, name: "Drop-Set", archived: true }),
    ];
    it("busca por nome e apelido, escondendo arquivada", () => {
        expect(filterTechniques(list, "aquecimento").map((t) => t.id)).toEqual([1]);
        expect(filterTechniques(list, "")).toHaveLength(1);
    });
});
describe("muscleGroups", () => {
    it("lista grupos ativos sem repetir, em ordem alfabética", () => {
        const list = [
            exercise({ muscleGroup: "Tríceps" }),
            exercise({ muscleGroup: "Bíceps" }),
            exercise({ muscleGroup: "Tríceps" }),
            exercise({ muscleGroup: "Ombro", archived: true }),
        ];
        expect(muscleGroups(list)).toEqual(["Bíceps", "Tríceps"]);
    });
});
describe("youtubeVideoId", () => {
    it("aceita watch, shorts, youtu.be, embed e live", () => {
        expect(youtubeVideoId("https://www.youtube.com/watch?v=apmprS8H1MY")).toBe("apmprS8H1MY");
        expect(youtubeVideoId("https://youtube.com/shorts/apmprS8H1MY?feature=share")).toBe("apmprS8H1MY");
        expect(youtubeVideoId("https://youtu.be/apmprS8H1MY?t=3")).toBe("apmprS8H1MY");
        expect(youtubeVideoId("https://www.youtube.com/embed/apmprS8H1MY")).toBe("apmprS8H1MY");
        expect(youtubeVideoId("https://m.youtube.com/live/apmprS8H1MY")).toBe("apmprS8H1MY");
    });
    it("recusa outro site, texto solto e id inválido", () => {
        expect(youtubeVideoId("https://vimeo.com/123456")).toBeNull();
        expect(youtubeVideoId("não é url")).toBeNull();
        expect(youtubeVideoId("https://www.youtube.com/watch")).toBeNull();
        expect(youtubeVideoId("https://www.youtube.com/feed/subscriptions")).toBeNull();
        expect(youtubeVideoId("https://youtu.be/")).toBeNull();
        expect(youtubeVideoId("https://www.youtube.com/shorts/")).toBeNull();
        expect(youtubeVideoId("https://www.youtube.com/watch?v=!!")).toBeNull();
    });
});
describe("isValidYoutubeUrl e youtubeEmbedUrl", () => {
    it("valida e monta embed em www.youtube.com", () => {
        expect(isValidYoutubeUrl("https://youtu.be/apmprS8H1MY")).toBe(true);
        expect(isValidYoutubeUrl("https://example.com/video")).toBe(false);
        expect(youtubeEmbedUrl("https://www.youtube.com/watch?v=apmprS8H1MY")).toBe("https://www.youtube.com/embed/apmprS8H1MY");
        expect(youtubeEmbedUrl(null)).toBeNull();
        expect(youtubeEmbedUrl("https://example.com/video")).toBeNull();
    });
});
describe("vídeos de três fontes", () => {
    const yt = "https://www.youtube.com/watch?v=apmprS8H1MY";
    const shorts = "https://www.youtube.com/shorts/apmprS8H1MY?feature=share";
    const tt = "https://www.tiktok.com/@treino/video/6718335390845095173";
    const ig = "https://www.instagram.com/reel/Cabc123_-XY/?igsh=abc";
    const links = (partial) => ({
        ...emptyVideoLinks(),
        ...partial,
    });
    it("detecta fonte, orientação e player oficial pelo link", () => {
        expect(parseVideoUrl(yt)).toMatchObject({
            source: "youtube", orientation: "horizontal",
            embedUrl: "https://www.youtube.com/embed/apmprS8H1MY",
        });
        expect(parseVideoUrl(shorts)).toMatchObject({
            source: "youtube", orientation: "vertical",
        });
        expect(parseVideoUrl("https://music.youtube.com/watch?v=apmprS8H1MY"))
            .toMatchObject({ source: "youtube", orientation: "horizontal" });
        expect(parseVideoUrl(tt)).toEqual({
            source: "tiktok", id: "6718335390845095173", orientation: "vertical",
            embedUrl: "https://www.tiktok.com/player/v1/6718335390845095173?autoplay=0&description=1&music_info=1",
            openUrl: tt,
        });
        expect(parseVideoUrl(ig)).toMatchObject({
            source: "instagram", id: "Cabc123_-XY", orientation: "vertical",
            embedUrl: "https://www.instagram.com/reel/Cabc123_-XY/embed/",
        });
        expect(parseVideoUrl("https://www.instagram.com/p/Cabc123_-XY/")?.embedUrl)
            .toBe("https://www.instagram.com/p/Cabc123_-XY/embed/");
        expect(parseVideoUrl("https://m.instagram.com/tv/Cabc123_-XY/")?.embedUrl)
            .toBe("https://www.instagram.com/tv/Cabc123_-XY/embed/");
        expect(parseVideoUrl("https://www.instagram.com/reels/Cabc123_-XY/")?.embedUrl)
            .toBe("https://www.instagram.com/reel/Cabc123_-XY/embed/");
    });
    it("aceita formatos comuns e link curto do TikTok sem id", () => {
        expect(tiktokVideoId("https://m.tiktok.com/video/6718335390845095173"))
            .toBe("6718335390845095173");
        expect(tiktokVideoId("https://www.tiktok.com/embed/v2/6718335390845095173"))
            .toBe("6718335390845095173");
        expect(tiktokVideoId("https://www.tiktok.com/player/v1/6718335390845095173"))
            .toBe("6718335390845095173");
        for (const short of [
            "https://vm.tiktok.com/ZMabc123/",
            "https://vt.tiktok.com/ZSabc123/",
            "https://www.tiktok.com/t/ZTabc123/",
        ]) {
            expect(parseVideoUrl(short)).toMatchObject({
                source: "tiktok", id: null, embedUrl: null, orientation: "vertical",
            });
        }
        expect(instagramVideoId(ig)).toBe("Cabc123_-XY");
    });
    it("recusa link de outra fonte, perfil e texto solto", () => {
        expect(detectVideoSource(yt)).toBe("youtube");
        expect(detectVideoSource(tt)).toBe("tiktok");
        expect(detectVideoSource(ig)).toBe("instagram");
        expect(isValidVideoUrlForSource("youtube", yt)).toBe(true);
        expect(isValidVideoUrlForSource("youtube", tt)).toBe(false);
        expect(isValidVideoUrlForSource("tiktok", ig)).toBe(false);
        expect(isValidVideoUrlForSource("instagram", "não é url")).toBe(false);
        expect(parseVideoUrl("ftp://www.youtube.com/watch?v=apmprS8H1MY")).toBeNull();
        expect(parseVideoUrl("https://www.tiktok.com/@treino")).toBeNull();
        expect(parseVideoUrl("https://vm.tiktok.com/")).toBeNull();
        expect(parseVideoUrl("https://www.tiktok.com/t/")).toBeNull();
        expect(parseVideoUrl("https://www.instagram.com/treino/")).toBeNull();
        expect(tiktokVideoId("https://example.com/@x/video/6718335390845095173")).toBeNull();
        expect(tiktokVideoId("não é url")).toBeNull();
        expect(instagramVideoId("https://example.com/reel/Cabc123_-XY/")).toBeNull();
        expect(instagramVideoId("não é url")).toBeNull();
        for (const incomplete of [
            "https://www.tiktok.com/@treino/video/",
            "https://www.tiktok.com/video",
            "https://www.tiktok.com/embed/v2/",
            "https://www.tiktok.com/player/v1/",
            "https://www.tiktok.com/@treino/photo/6718335390845095173",
            "https://www.tiktok.com/embed/v1/6718335390845095173",
            "https://www.tiktok.com/player/v2/6718335390845095173",
            "https://www.tiktok.com/@treino/video/abc",
        ])
            expect(tiktokVideoId(incomplete)).toBeNull();
        expect(instagramVideoId("https://www.instagram.com/")).toBeNull();
        expect(instagramVideoId("https://www.instagram.com/reel/")).toBeNull();
        expect(instagramVideoId("https://www.instagram.com/reel/!!/")).toBeNull();
    });
    it("status geral: faltando só com tudo vazio, conferida resolve", () => {
        expect(overallVideoStatus(emptyVideoLinks())).toBe("missing");
        expect(videoChoiceMode(emptyVideoLinks())).toBe("none");
        const reviewOnly = links({
            youtube: { url: yt, status: "review", note: "conferir" },
        });
        expect(overallVideoStatus(reviewOnly)).toBe("review");
        expect(videoChoiceMode(reviewOnly)).toBe("direct");
        const resolved = links({
            youtube: { url: yt, status: "review", note: "conferir" },
            tiktok: { url: tt, status: "ok", note: null },
        });
        expect(overallVideoStatus(resolved)).toBe("ok");
        expect(availableVideoSources(resolved)).toEqual(["youtube", "tiktok"]);
        expect(videoChoiceMode(resolved)).toBe("choose");
        const all = links({
            youtube: { url: yt, status: "review", note: null },
            tiktok: { url: tt, status: "review", note: null },
            instagram: { url: ig, status: "review", note: null },
        });
        expect(overallVideoStatus(all)).toBe("review");
        expect(availableVideoSources(all)).toEqual(["youtube", "tiktok", "instagram"]);
    });
    it("editar fonte limpa a tag dela; apagar tira junto; igual preserva", () => {
        const before = links({
            youtube: { url: yt, status: "review", note: "conferir" },
            tiktok: { url: tt, status: "review", note: "conferir também" },
        });
        expect(applyVideoEdit(before, "youtube", yt)).toBe(before);
        const added = applyVideoEdit(before, "instagram", ` ${ig} `);
        expect(added.instagram).toEqual({ url: ig, status: "ok", note: null });
        expect(added.youtube.status).toBe("review");
        expect(overallVideoStatus(added)).toBe("ok");
        const swapped = applyVideoEdit(before, "youtube", shorts);
        expect(swapped.youtube).toEqual({ url: shorts, status: "ok", note: null });
        const erased = applyVideoEdit(before, "youtube", "  ");
        expect(erased.youtube).toEqual({ url: null, status: "missing", note: null });
        expect(applyVideoEdit(erased, "tiktok", null).tiktok.status).toBe("missing");
    });
    it("vídeo antigo entra como YouTube preservando status e nota", () => {
        const migrated = videoLinksFromLegacy(yt, "review", "conferir");
        expect(migrated.youtube).toEqual({ url: yt, status: "review", note: "conferir" });
        expect(migrated.tiktok.url).toBeNull();
        expect(migrated.instagram.url).toBeNull();
    });
});
describe("CRUD do catálogo: grupos e tipos", () => {
    it("os 14 grupos musculares, sem repetir", () => {
        expect(MUSCLE_GROUPS).toEqual([
            "Abdômen", "Aeróbio", "Antebraço", "Bíceps", "Costas",
            "Funcional", "Glúteos", "Manguito", "Ombro", "Panturrilha",
            "Peitoral", "Posterior", "Quadríceps", "Tríceps",
        ]);
        expect(new Set(MUSCLE_GROUPS).size).toBe(14);
    });
    it("tipos de técnica com os rótulos da tela", () => {
        expect(TECHNIQUE_KINDS.map((kind) => kind.key)).toEqual([
            "estrutura", "execucao", "intensidade", "prescricao",
            "agrupamento", "item_proprio", "validar",
        ]);
        expect(TECHNIQUE_KIND_LABELS).toEqual({
            estrutura: "estrutura da série",
            execucao: "jeito de executar",
            intensidade: "intensidade",
            prescricao: "prescrição",
            agrupamento: "agrupamento",
            item_proprio: "item próprio do dia",
            validar: "a validar",
        });
    });
});
describe("CRUD do catálogo: dono e visibilidade", () => {
    const seed = { ownerId: null };
    const minePersonal = { ownerId: "u1", visibility: "personal" };
    const mineGlobal = { ownerId: "u1", visibility: "global" };
    const otherPersonal = { ownerId: "u2", visibility: "personal" };
    const otherGlobal = { ownerId: "u2", visibility: "global" };
    const admin = { userId: "admin", isAdmin: true };
    const user = { userId: "u1", isAdmin: false };
    it("visibilidade efetiva: gravada, senão seed global e dono pessoal", () => {
        expect(catalogItemVisibility(seed)).toBe("global");
        expect(catalogItemVisibility({})).toBe("global");
        expect(catalogItemVisibility({ ownerId: "u1" })).toBe("personal");
        expect(catalogItemVisibility(mineGlobal)).toBe("global");
        expect(catalogItemVisibility({ ownerId: null, visibility: "personal" }))
            .toBe("personal");
    });
    it("meu item só com dono igual ao usuário logado", () => {
        expect(isCatalogItemMine(minePersonal, "u1")).toBe(true);
        expect(isCatalogItemMine(minePersonal, "u2")).toBe(false);
        expect(isCatalogItemMine(seed, "u1")).toBe(false);
        expect(isCatalogItemMine(minePersonal, null)).toBe(false);
        expect(isCatalogItemMine(minePersonal, undefined)).toBe(false);
        expect(isCatalogItemMine({ ownerId: null }, null)).toBe(false);
    });
    it("editar completo: dono do item ou admin em seed", () => {
        expect(canEditCatalogItem(minePersonal, user)).toBe(true);
        expect(canEditCatalogItem(mineGlobal, user)).toBe(true);
        expect(canEditCatalogItem(seed, user)).toBe(false);
        expect(canEditCatalogItem(otherPersonal, user)).toBe(false);
        expect(canEditCatalogItem(otherGlobal, user)).toBe(false);
        expect(canEditCatalogItem(seed, admin)).toBe(true);
        expect(canEditCatalogItem({ ownerId: "admin" }, admin)).toBe(true);
        // Admin não edita por completo item de outro usuário.
        expect(canEditCatalogItem(otherPersonal, admin)).toBe(false);
        expect(canEditCatalogItem(otherGlobal, admin)).toBe(false);
        expect(canEditCatalogItem(seed, { userId: null, isAdmin: false }))
            .toBe(false);
    });
    it("interruptor global: só admin, em item dele ou de seed", () => {
        expect(canToggleCatalogGlobal({ ownerId: "admin" }, admin)).toBe(true);
        expect(canToggleCatalogGlobal(seed, admin)).toBe(true);
        expect(canToggleCatalogGlobal(otherPersonal, admin)).toBe(false);
        expect(canToggleCatalogGlobal(otherGlobal, admin)).toBe(false);
        // Usuário comum nunca, nem no item dele.
        expect(canToggleCatalogGlobal(minePersonal, user)).toBe(false);
        expect(canToggleCatalogGlobal(seed, user)).toBe(false);
    });
    it("selo: nos itens dele e, p/ admin, nos de seed; resto sem selo", () => {
        expect(catalogVisibilityBadge(minePersonal, user)).toBe("pessoal");
        expect(catalogVisibilityBadge(mineGlobal, user)).toBe("global");
        // Usuário comum não vê selo em global de seed nem de outro.
        expect(catalogVisibilityBadge(seed, user)).toBeNull();
        expect(catalogVisibilityBadge(otherGlobal, user)).toBeNull();
        expect(catalogVisibilityBadge(otherPersonal, user)).toBeNull();
        // Admin vê selo no seed (inclusive desligado) e no dele.
        expect(catalogVisibilityBadge(seed, admin)).toBe("global");
        expect(catalogVisibilityBadge({ ownerId: null, visibility: "personal" }, admin)).toBe("pessoal");
        expect(catalogVisibilityBadge({ ownerId: "admin", visibility: "global" }, admin)).toBe("global");
        expect(catalogVisibilityBadge({ ownerId: "admin", visibility: "personal" }, admin)).toBe("pessoal");
        // Mas não em item de outro usuário.
        expect(catalogVisibilityBadge(otherGlobal, admin)).toBeNull();
        expect(catalogVisibilityBadge(otherPersonal, admin)).toBeNull();
    });
});
describe("catalogNameConflict", () => {
    const items = [
        { id: 1, name: "Supino Reto", ownerId: null, archived: false },
        { id: 2, name: "Rosca Minha", ownerId: "u1",
            visibility: "personal", archived: false },
        { id: 3, name: "Rosca do Outro", ownerId: "u2",
            visibility: "personal", archived: false },
        { id: 4, name: "Global do Outro", ownerId: "u2",
            visibility: "global", archived: false },
        { id: 5, name: "Arquivado", ownerId: null, archived: true },
        { id: 6, name: "Seed Desligado", ownerId: null,
            visibility: "personal", archived: false },
    ];
    it("pessoal não repete nome de global (seed ou de outro), sem acento", () => {
        expect(catalogNameConflict(items, "supino reto", { userId: "u1" }))
            .toBe('Já existe "Supino Reto" como item global. Escolha outro nome.');
        expect(catalogNameConflict(items, "GLOBAL DO OUTRO", { userId: "u1" }))
            .toContain("global");
    });
    it("não repete o próprio pessoal; pessoal de outro pode repetir", () => {
        expect(catalogNameConflict(items, "Rosca Minha", { userId: "u1" }))
            .toBe('Você já tem "Rosca Minha" como item pessoal. '
            + "Escolha outro nome.");
        expect(catalogNameConflict(items, "Rosca do Outro", { userId: "u1" }))
            .toBeNull();
        // Para o dono dele, o mesmo nome conflita.
        expect(catalogNameConflict(items, "Rosca do Outro", { userId: "u2" }))
            .toContain("pessoal");
    });
    it("arquivado libera o nome e seed desligado é invisível", () => {
        expect(catalogNameConflict(items, "Arquivado", { userId: "u1" }))
            .toBeNull();
        expect(catalogNameConflict(items, "Seed Desligado", { userId: "u1" }))
            .toBeNull();
    });
    it("edição ignora o próprio item; nome novo e vazio passam", () => {
        expect(catalogNameConflict(items, "Supino Reto", { userId: "u1", excludeId: 1 })).toBeNull();
        expect(catalogNameConflict(items, "Nome Novo", { userId: "u1" }))
            .toBeNull();
        expect(catalogNameConflict(items, "  ", { userId: "u1" })).toBeNull();
        expect(catalogNameConflict([], "Supino Reto", { userId: null }))
            .toBeNull();
    });
    it("global é relatado antes do pessoal e rótulo entra na frase", () => {
        const both = [
            { id: 1, name: "Repetido", ownerId: "u1",
                visibility: "personal", archived: false },
            { id: 2, name: "Repetido", ownerId: null, archived: false },
        ];
        expect(catalogNameConflict(both, "Repetido", { userId: "u1", itemLabel: "exercício" }))
            .toBe('Já existe "Repetido" como exercício global. '
            + "Escolha outro nome.");
        expect(catalogNameConflict(items, "Rosca Minha", { userId: "u1", itemLabel: "técnica" }))
            .toContain("como técnica pessoal");
    });
});
describe("parseAliases", () => {
    it("separa por vírgula, apara e descarta vazio", () => {
        expect(parseAliases(" Barra W ,testa,,  ")).toEqual(["Barra W", "testa"]);
        expect(parseAliases("")).toEqual([]);
        expect(parseAliases(null)).toEqual([]);
        expect(parseAliases(undefined)).toEqual([]);
    });
    it("duplicado sem acento nem caixa sai, mantendo a 1ª grafia", () => {
        expect(parseAliases("Tríceps, triceps, TRÍCEPS, Banco"))
            .toEqual(["Tríceps", "Banco"]);
    });
});
describe("buildTechniqueParams", () => {
    it("vazio não entra; texto e número viram inteiro", () => {
        expect(buildTechniqueParams({})).toEqual({ params: {}, error: null });
        expect(buildTechniqueParams({
            drops: "2", pauseSec: 15, blockReps: null, blockRestSec: " ",
            holdSec: undefined,
        })).toEqual({ params: { drops: 2, pauseSec: 15 }, error: null });
        // Tempo pode ser 0 (drop-set sem pausa).
        expect(buildTechniqueParams({ drops: 1, pauseSec: 0 }).params)
            .toEqual({ drops: 1, pauseSec: 0 });
        expect(buildTechniqueParams({ blockReps: 3, blockRestSec: 10 }).params)
            .toEqual({ blockReps: 3, blockRestSec: 10 });
        expect(buildTechniqueParams({ holdSec: "3" }).params)
            .toEqual({ holdSec: 3 });
    });
    it("escada marca recordType ladder", () => {
        expect(buildTechniqueParams({ ladderStepSec: 1 })).toEqual({
            params: { ladderStepSec: 1, recordType: "ladder" }, error: null,
        });
    });
    it("recusa zero onde o mínimo é 1, negativo, decimal e texto", () => {
        expect(buildTechniqueParams({ drops: 0 }).error)
            .toBe("Quedas precisa ser um número inteiro de pelo menos 1.");
        expect(buildTechniqueParams({ blockReps: "0" }).error)
            .toContain("Reps por bloco");
        expect(buildTechniqueParams({ ladderStepSec: 0 }).error)
            .toContain("Segundos por degrau da escada");
        expect(buildTechniqueParams({ pauseSec: -1 }).error)
            .toBe("Pausa entre quedas (s) precisa ser um número inteiro "
            + "de pelo menos 0.");
        expect(buildTechniqueParams({ blockRestSec: 1.5 }).error)
            .toContain("Descanso entre blocos (s)");
        expect(buildTechniqueParams({ holdSec: "abc" }).error)
            .toContain("Segurar no pico (s)");
        expect(buildTechniqueParams({ drops: "1.5" }).error)
            .toContain("Quedas");
        expect(buildTechniqueParams({ drops: Number.NaN }).error)
            .toContain("Quedas");
    });
    it("erro não devolve parâmetro parcial", () => {
        expect(buildTechniqueParams({ drops: 2, pauseSec: -5 }))
            .toEqual({
            params: {},
            error: "Pausa entre quedas (s) precisa ser um número inteiro "
                + "de pelo menos 0.",
        });
    });
});
describe("validateCatalogExerciseInput e validateCatalogTechniqueInput", () => {
    it("exercício: nome e grupo dos 14 obrigatórios", () => {
        expect(validateCatalogExerciseInput({ name: "Supino", muscleGroup: "Peitoral" })).toBeNull();
        expect(validateCatalogExerciseInput({ muscleGroup: "Peitoral" }))
            .toBe("Dê um nome ao exercício.");
        expect(validateCatalogExerciseInput({ name: "  ", muscleGroup: "Peitoral" }))
            .toBe("Dê um nome ao exercício.");
        expect(validateCatalogExerciseInput({ name: "Supino" }))
            .toBe("Escolha o grupo muscular do exercício.");
        expect(validateCatalogExerciseInput({ name: "Supino", muscleGroup: " " }))
            .toBe("Escolha o grupo muscular do exercício.");
        expect(validateCatalogExerciseInput({ name: "Supino", muscleGroup: "Peito" }))
            .toBe("Escolha um grupo muscular válido.");
        for (const group of MUSCLE_GROUPS) {
            expect(validateCatalogExerciseInput({ name: "X", muscleGroup: group })).toBeNull();
        }
    });
    it("técnica: nome e tipo válido obrigatórios", () => {
        expect(validateCatalogTechniqueInput({ name: "Drop-Set", kind: "estrutura" })).toBeNull();
        expect(validateCatalogTechniqueInput({ kind: "estrutura" }))
            .toBe("Dê um nome à técnica.");
        expect(validateCatalogTechniqueInput({ name: null, kind: "estrutura" }))
            .toBe("Dê um nome à técnica.");
        expect(validateCatalogTechniqueInput({ name: "Drop-Set" }))
            .toBe("Escolha o tipo da técnica.");
        expect(validateCatalogTechniqueInput({ name: "Drop-Set", kind: " " }))
            .toBe("Escolha o tipo da técnica.");
        expect(validateCatalogTechniqueInput({ name: "Drop-Set", kind: "outro" }))
            .toBe("Escolha um tipo de técnica válido.");
        for (const kind of TECHNIQUE_KINDS) {
            expect(validateCatalogTechniqueInput({ name: "X", kind: kind.key })).toBeNull();
        }
    });
});
