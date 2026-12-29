export type TechniqueScope = "exercise" | "set" | "last_set";
export type GroupKind = "bi-set" | "tri-set";
/**
 * Natureza da planilha (gestão de planilhas, 28/12/2026): "model" é a
 * estrutural, só para ver e servir de base — nunca inicia direto;
 * "own" é a planilha própria da pessoa, criada a partir de um modelo
 * (ou do zero) e a única que pode iniciar execução. Desde 29/12/2026
 * o dono também edita o próprio modelo; para quem clona, ele segue
 * somente leitura.
 */
export type PlanKind = "model" | "own";
/**
 * Visibilidade do modelo (29/12/2026): "personal" só o dono vê;
 * "global" todo usuário convidado vê e pode clonar, com a assinatura
 * "por <autor>". Planilha própria é sempre pessoal.
 */
export type ModelVisibility = "personal" | "global";
export type PlanAvailability = "available" | "unavailable";
/** O mínimo da planilha para as regras de gestão (nome, início). */
export interface PlanManagementLike {
    kind: PlanKind;
    availability: PlanAvailability | string;
    archivedAt?: string | null;
    deletedAt?: string | null;
    ownerId?: string | null;
    visibility?: ModelVisibility | string | null;
    authorName?: string | null;
}
/**
 * Nome normalizado para comparar unicidade entre as planilhas da
 * pessoa: apara as pontas, colapsa espaços internos, ignora caixa e
 * acentos ("  Protocol   Black " = "protocol black" = "Prótocol
 * Black"). É a mesma comparação que o banco faz na migração de
 * gestão, lá sem a parte de acento (o cliente é a trava fina).
 */
export declare function normalizePlanName(name: string): string;
/**
 * O nome já está em uso entre as planilhas da pessoa (comparação
 * normalizada)? Quem renomeia deve passar os nomes das OUTRAS
 * planilhas — o nome atual da própria não conta como tomado.
 */
export declare function isPlanNameTaken(name: string, existingNames: string[]): boolean;
/**
 * Nome livre a partir do desejado: o próprio desejado (limpo) se
 * estiver livre; senão o desejado com sufixo " 2", " 3"… até achar
 * um livre. Desejado vazio vira "Planilha" (com sufixo se preciso),
 * para a sugestão nunca nascer vazia.
 */
export declare function suggestUniquePlanName(desired: string, existingNames: string[]): string;
/** Planilha modelo: só para ver e clonar, nunca inicia direto. */
export declare function isModelPlan(plan: Pick<PlanManagementLike, "kind">): boolean;
/**
 * Pode iniciar execução nesta planilha? Só planilha própria,
 * disponível e não arquivada. Modelo, indisponível e arquivada
 * nunca iniciam — o banco repete a trava (RLS, trigger e RPC).
 */
export declare function canStartPlan(plan: PlanManagementLike): boolean;
export interface PrescribedTechnique {
    techniqueId: number;
    name: string;
    kind: string;
    scope: TechniqueScope;
    setIndex: number | null;
    params: Record<string, unknown>;
}
export interface PlanItemLike {
    sets: number | null;
    repsLabel: string;
    techniques: PrescribedTechnique[];
}
export interface PlanDayLike {
    dayKey: string;
    items: PlanItemLike[];
    ownItems: unknown[];
}
export interface PlanWeekLike {
    weekNumber: number;
    days: PlanDayLike[];
}
export declare const DAY_LABELS: Record<string, string>;
export declare const SCOPE_LABELS: Record<TechniqueScope, string>;
export declare function techniqueParamDefaults(name: string): Record<string, number> | null;
/**
 * Completa os parâmetros que faltam com o padrão da técnica, sem
 * sobrescrever valor já ajustado (inclusive 0). Prescrição migrada
 * com params vazio nasce, por exemplo, Drop-Set com 1 queda e 0s,
 * Cluster com blocos de 3 e 10s.
 */
export declare function withTechniqueParamDefaults<T extends {
    name: string;
    params: Record<string, unknown>;
}>(technique: T): T;
/** Campos próprios que as técnicas prescritas abrem no registro. */
export interface TechniqueRecordFields {
    /** Quedas prescritas (drop-set/rest-pause/1 Rest), ou null. */
    drops: {
        count: number;
        pauseSec: number;
        scope: TechniqueScope;
        setIndex: number | null;
    } | null;
    /** No-Stop: alterna os lados sem parar, então há outro lado. */
    otherSide: boolean;
    /** Tensão Progressiva: degrau prescrito (0 = escada livre) e s/degrau. */
    ladder: {
        prescribedStep: number;
        stepSec: number;
    } | null;
    /** Cluster: reps por bloco, descanso entre blocos e onde vale. */
    cluster: {
        blockReps: number;
        blockRestSec: number;
        scope: TechniqueScope;
        setIndex: number | null;
    } | null;
}
/**
 * Deriva os campos do registro de TODAS as técnicas combinadas, não
 * só da estrutural: quedas vêm da técnica que tiver drops > 0 nos
 * parâmetros (com o padrão da técnica completado), outro lado de
 * qualquer No-Stop, escada da Tensão Progressiva e blocos do
 * Cluster. Técnica combinada não perde o campo dela.
 */
export declare function techniqueRecordFields(techniques: PrescribedTechnique[]): TechniqueRecordFields;
/** No máximo 3 técnicas por exercício, só 1 estrutural. */
export declare function validateTechniques(techniques: PrescribedTechnique[]): string[];
export declare function validatePrescription(item: PlanItemLike): string[];
/** Avisos do rascunho: nunca bloqueiam salvar. */
export declare function planWarnings(weeks: PlanWeekLike[]): string[];
export declare function restLabel(restMin: number | null, restMax: number | null): string | null;
export declare function prescriptionLabel(item: {
    sets: number | null;
    repsLabel: string;
    restMin: number | null;
    restMax: number | null;
}): string;
/** Tamanho esperado de um agrupamento bi/tri-set. */
export declare function groupSize(kind: GroupKind): number;
export declare function validateGroup(kind: GroupKind, memberCount: number): string[];
/** Próximo número de semana ao duplicar/adicionar (renumeração é do cliente). */
export declare function renumberWeeks<T extends {
    weekNumber: number;
}>(weeks: T[]): T[];
/**
 * A técnica vale nesta série? Respeita o escopo prescrito: exercício
 * inteiro (todas), uma série (só a de número `setIndex`, 1-based) ou
 * só a última. Usado para o ⚠️ na linha da série no registro.
 */
export declare function techniqueAppliesToSet(technique: Pick<PrescribedTechnique, "scope" | "setIndex">, setNumber: number, totalSets: number): boolean;
/**
 * Etiqueta curta da técnica com escopo, para aparecer uma vez só no
 * topo do card/registro (lote 1 da interface, 28/12/2026): nome,
 * detalhe dos parâmetros quando houver e onde vale. O ⚠️ continua
 * em cada série/extra/outro lado onde a técnica vale — a etiqueta
 * não substitui o aviso.
 */
export declare function techniqueTagLabel(technique: PrescribedTechnique): string;
/**
 * Foco do dia para exibição: foco muscular de verdade da planilha
 * permanece; foco que só repete o dia ("Terça-feira na planilha
 * original") ou está vazio vira os grupos musculares dos exercícios
 * do dia, sem repetir, na ordem em que aparecem.
 */
export declare function dayFocusLabel(focus: string | null | undefined, muscleGroups: (string | null | undefined)[]): string;
/**
 * Preferência da grade de semanas (aberta/recolhida), salva no
 * aparelho como o tema: só "open" abre; qualquer outra coisa
 * (inclusive primeira vez, sem preferência) nasce recolhida.
 */
export declare function parseWeeksOpenPreference(value: string | null): boolean;
export declare function weeksOpenPreferenceValue(open: boolean): string;
/**
 * Lista de planilhas com a da execução ativa primeiro ("em uso"),
 * mantendo a ordem das demais. Sem execução ativa (ou planilha
 * fora da lista), a ordem não muda.
 */
export declare function orderPlansActiveFirst<T extends {
    id: string;
}>(plans: T[], activePlanId: string | null): T[];
/** Seção da lista de planilhas onde a planilha aparece. */
export type PlanListSection = "own" | "my-model" | "global-model" | "archived" | "hidden";
export interface PlanExecutionLike {
    status: string;
    recordCount: number;
}
/**
 * A planilha tem treino de verdade? Registro feito/em andamento ou
 * execução ativa/concluída. Execução pausada ZERADA não conta: era o
 * modelo de seed com uma execução pausada sem registro aparecendo em
 * "Minhas planilhas" como planilha em branco que não apagava.
 */
export declare function planHasTraining(executions: PlanExecutionLike[]): boolean;
/** Modelo global: visível e clonável por qualquer usuário convidado. */
export declare function isGlobalModel(plan: Pick<PlanManagementLike, "kind" | "visibility">): boolean;
/**
 * Quem enxerga a planilha: o dono sempre; outra pessoa, só modelo
 * global não arquivado e não excluído. Modelo pessoal de outro e
 * planilha própria de outro nunca aparecem — o banco repete a trava
 * na RLS.
 */
export declare function canViewPlan(plan: Pick<PlanManagementLike, "kind" | "visibility" | "ownerId" | "archivedAt" | "deletedAt">, viewerId?: string | null): boolean;
/**
 * Quem edita a estrutura: só o dono, em planilha própria ou no
 * próprio modelo, fora arquivada/excluída. Quem clonou um modelo
 * global tem a cópia dele e não mexe no original — e editar o
 * modelo não muda cópia já feita.
 */
export declare function canEditPlan(plan: Pick<PlanManagementLike, "kind" | "ownerId" | "archivedAt" | "deletedAt">, viewerId?: string | null): boolean;
/** Só o dono liga/desliga o "Modelo global" do modelo dele. */
export declare function canToggleModelVisibility(plan: Pick<PlanManagementLike, "kind" | "ownerId" | "deletedAt">, viewerId?: string | null): boolean;
/**
 * Publicar como modelo: só planilha própria do dono, não excluída.
 * A cópia leva só a prescrição (semanas, dias, exercícios, técnicas
 * e itens próprios) — registro nenhum vai junto.
 */
export declare function canPublishAsModel(plan: Pick<PlanManagementLike, "kind" | "ownerId" | "deletedAt">, viewerId?: string | null): boolean;
/**
 * Assinatura do modelo global: "por <nome da conta de quem criou>".
 * Modelo pessoal não assina (só o dono vê) e nome em branco não
 * vira assinatura vazia.
 */
export declare function modelAuthorLabel(plan: Pick<PlanManagementLike, "kind" | "visibility" | "authorName">): string | null;
/**
 * Nome sugerido ao publicar uma planilha como modelo: "<nome>
 * (modelo)", livre entre as planilhas do dono (com sufixo se
 * preciso). Nome de modelo global não precisa ser único entre
 * usuários diferentes — a assinatura diferencia.
 */
export declare function suggestModelName(planName: string, existingNames: string[]): string;
/**
 * Onde a planilha aparece na lista de quem está olhando. Planilha
 * com treino (registro ou execução ativa/concluída) NUNCA some de
 * "Minhas planilhas": mesmo que um dado antigo a marque como modelo
 * ou arquivada, ela é planilha da pessoa. Sem treino: modelo do
 * dono em "Meus modelos" (pessoal ou global, com selo), modelo
 * global de outra pessoa em "Modelos globais", modelo pessoal de
 * outra pessoa escondido, própria arquivada em "Arquivadas" e
 * própria em "Minhas planilhas".
 */
export declare function planListSection(plan: Pick<PlanManagementLike, "kind" | "visibility" | "ownerId" | "archivedAt" | "deletedAt">, hasTraining: boolean, viewerId?: string | null): PlanListSection;
/**
 * Dia da semana de uma data real (AAAA-MM-DD), pelo calendário — é o
 * rótulo que acompanha a data exibida no Histórico. Não confundir
 * com o dia da planilha (day_key da execução): treino de segunda
 * feito no domingo exibe a data de domingo e "Domingo"; o dia da
 * planilha é informação separada. A conta é em UTC sobre a data
 * civil, sem deslocamento de fuso.
 */
export declare function weekdayLabel(isoDate: string): string;
/**
 * Pode excluir? O dono, na própria planilha ou no próprio modelo,
 * ainda não excluída e sem execução em uso — em uso exige pausar
 * antes, para nada sumir debaixo do treino. Excluir modelo global
 * some com ele para todo mundo, sem tocar em cópia já clonada.
 * Excluir some da gestão; o histórico de cargas é do exercício e
 * fica, mesmo com a planilha excluída.
 */
export declare function canDeletePlan(plan: Pick<PlanManagementLike, "kind" | "ownerId" | "deletedAt">, hasActiveExecution: boolean, viewerId?: string | null): boolean;
