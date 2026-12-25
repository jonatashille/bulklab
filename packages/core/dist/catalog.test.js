import { describe, expect, it } from "vitest";
import { filterExercises, filterTechniques, isValidYoutubeUrl, muscleGroups, normalizeText, youtubeEmbedUrl, youtubeVideoId, } from "./catalog.js";
const exercise = (partial) => ({
    id: 1,
    name: "Tríceps Testa",
    muscleGroup: "Tríceps",
    subgroup: null,
    modality: "musculação",
    aliases: [],
    videoUrl: null,
    videoStatus: "missing",
    videoNote: null,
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
    videoUrl: null,
    videoStatus: "missing",
    videoNote: null,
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
