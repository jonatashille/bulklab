// Tela de exercício clean: o que aparece no registro é configurado por
// exercício na montagem da planilha. No treino aparece só o configurado,
// sem botão para revelar o resto; para mudar, edita-se a planilha.
export const RECORD_FIELD_LABELS = {
    drops: "Quedas (drop/rest-pause)",
    otherSide: "Outro lado",
    extraSet: "Série extra",
    addSet: "Adicionar série",
    warmup: "Aquecimento",
    copyPrevious: "Copiar série anterior",
    lastSuggestion: "Sugestão da última vez",
    editTechniques: "Editar técnicas feitas",
    comment: "Comentário",
    exerciseVideo: "Vídeo do exercício",
    techniqueInfo: "Descrição da técnica",
    techniqueVideo: "Vídeo da técnica",
    personalRecord: "Carga máxima de referência",
    restHint: "Descanso sugerido entre séries",
};
export const RECORD_FIELDS = Object.keys(RECORD_FIELD_LABELS);
const normalize = (value) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const dropsOf = (technique) => typeof technique.params.drops === "number" ? technique.params.drops : 0;
/**
 * Padrão derivado da técnica prescrita (e do nome do exercício):
 * - técnica estrutural com quedas (drop-set, rest-pause, 1 Rest, cluster,
 *   strip-set...) já mostra as quedas;
 * - qualquer técnica prescrita mostra o aviso ⚠️ com a descrição dela,
 *   para executar certo sem abrir nada;
 * - "Aquecer Antes" libera o aquecimento;
 * - exercício unilateral/alternado libera o outro lado;
 * - todo o resto nasce desligado: tela clean, só registrar, tempo e
 *   próximo. Vídeo, comentário, sugestão, máxima, editar técnicas e
 *   botões extras só aparecem se forem ligados na planilha.
 */
export function defaultRecordDisplay(techniques, exerciseName = "") {
    const name = normalize(exerciseName);
    return {
        drops: techniques.some((t) => t.kind === "estrutura" && dropsOf(t) > 0),
        otherSide: /unilateral|alternad|um lado|uma perna|um braco/.test(name),
        extraSet: false,
        addSet: false,
        warmup: techniques.some((t) => normalize(t.name).includes("aquec")),
        copyPrevious: false,
        lastSuggestion: false,
        editTechniques: false,
        comment: false,
        exerciseVideo: false,
        techniqueInfo: techniques.length > 0,
        techniqueVideo: false,
        personalRecord: false,
        restHint: false,
    };
}
/**
 * Configuração efetiva do registro: padrão derivado da técnica com os
 * desvios salvos no item por cima. Valor salvo inválido é ignorado.
 */
export function resolveRecordDisplay(techniques, overrides, exerciseName = "") {
    const config = defaultRecordDisplay(techniques, exerciseName);
    if (overrides) {
        for (const field of RECORD_FIELDS) {
            if (typeof overrides[field] === "boolean")
                config[field] = overrides[field];
        }
    }
    return config;
}
/**
 * O que salvar no item: só os campos que diferem do padrão derivado.
 * Assim, trocar a técnica depois atualiza o padrão do que não foi
 * mexido na mão, e o que foi configurado continua valendo.
 */
export function recordDisplayOverrides(config, techniques, exerciseName = "") {
    const base = defaultRecordDisplay(techniques, exerciseName);
    const overrides = {};
    for (const field of RECORD_FIELDS) {
        if (config[field] !== base[field])
            overrides[field] = config[field];
    }
    return overrides;
}
