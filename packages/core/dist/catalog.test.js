import { describe, expect, it } from "vitest";
import { applyVideoEdit, availableVideoSources, detectVideoSource, emptyVideoLinks, filterExercises, filterTechniques, instagramVideoId, isValidVideoUrlForSource, isValidYoutubeUrl, muscleGroups, normalizeText, overallVideoStatus, parseVideoUrl, tiktokVideoId, videoChoiceMode, videoLinksFromLegacy, youtubeEmbedUrl, youtubeVideoId, } from "./catalog.js";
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
