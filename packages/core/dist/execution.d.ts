import { type PrescribedTechnique, type TechniqueScope } from "./plans.js";
/**
 * Estado da execução: uma ativa por vez; pausada retoma de onde
 * parou; concluída encerrou; arquivada saiu da gestão sem apagar
 * registro nenhum (histórico de cargas é do exercício, para sempre).
 */
export type ExecutionStatus = "active" | "paused" | "completed" | "archived";
export type DayStatus = "pending" | "completed" | "incomplete" | "skipped";
export type SetKind = "normal" | "warmup" | "extra" | "other_side";
/** Estado de um registro: feito, pulado ou ainda em andamento. */
export type RecordStatus = "done" | "skipped" | "in_progress";
export interface SetDrop {
    reps: number | null;
    loadKg: number | null;
    pauseSec: number;
}
/**
 * Escada da Tensão Progressiva: `step` é o último degrau fechado
 * (1 rep, depois 2, depois 3…) e `partial` são as reps feitas no
 * degrau seguinte sem fechá-lo (onde quebrou).
 */
export interface LadderState {
    step: number;
    partial: number;
}
export interface RecordedSet {
    kind: SetKind;
    reps: number | null;
    loadKg: number | null;
    drops: SetDrop[];
    /** Só em série de Tensão Progressiva; reps guarda o total da escada. */
    ladder?: LadderState;
}
export interface ExecutionDayLike {
    id: string;
    weekNumber: number;
    dayKey: string;
    plannedDate: string;
    status: DayStatus;
}
export declare const DAY_ORDER: readonly ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
export declare function addDays(iso: string, days: number): string;
/**
 * Data planejada de um dia da execução: a semana 1 começa na data de
 * início e cada dia cai no seu dia da semana dentro daquela semana;
 * semanas seguintes somam 7 dias por semana. Recalculável a qualquer
 * momento a partir da data de início.
 */
export declare function plannedDate(startDate: string, weekNumber: number, dayKey: string): string;
/**
 * O mínimo da execução para decidir qual é a ativa. Aceita os campos
 * em camelCase (core) e em snake_case (linha do banco/cache), para a
 * tela poder passar a linha como veio.
 */
export interface ExecutionLike {
    id: string;
    status: ExecutionStatus | string;
    createdAt?: string | null;
    updatedAt?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}
/**
 * A execução ativa, de forma determinística: só "active" conta —
 * pausada, concluída e arquivada nunca abrem como treino. Se o cache
 * tiver mais de uma ativa (estado que o banco não permite, mas o
 * aparelho pode ter guardado), vence a mais recente por updatedAt
 * (sem updatedAt, por createdAt; sem nenhum, o mais antigo possível),
 * depois a criada mais tarde, e o desempate final é o menor id —
 * sempre a mesma escolha, nunca "uma hora uma, outra hora outra".
 */
export declare function chooseActiveExecution<T extends ExecutionLike>(executions: T[]): T | null;
/**
 * Execução que a tela de treino abre: exatamente a ativa (ver
 * chooseActiveExecution). Sem ativa, null — retomar/iniciar é decisão
 * da área Planilhas, nunca chute da tela de treino.
 */
export declare function resolveTrainingExecution<T extends ExecutionLike>(executions: T[]): T | null;
/** Semana aberta: a primeira com treino pendente. null = tudo encerrado. */
export declare function openWeek(days: ExecutionDayLike[]): number | null;
/**
 * Dia que abre ao entrar no app: o treino planejado para hoje, se
 * pendente; se hoje não é dia de treino ou já foi encerrado, o próximo
 * pendente da semana aberta (o primeiro pendente, se todos já passaram).
 * null quando não há pendente.
 */
export declare function initialTrainingDay<T extends ExecutionDayLike>(days: T[], today: string): T | null;
/**
 * O que fez a tela de Treino chegar ao dia: abertura/troca de área
 * e volta da folha depois de salvar são chegadas e focam o card
 * "Agora". Navegação manual dentro do Treino e atualização de dados
 * não puxam a tela de quem já está lendo outro ponto.
 */
export type TrainingFocusTrigger = "arrival" | "editor-saved" | "manual" | "data-refresh";
export type TrainingFocusTarget = {
    kind: "current";
    itemId: string;
} | {
    kind: "top";
} | null;
/**
 * Destino da rolagem numa chegada ao Treino: dia pendente com
 * exercício atual foca esse card; dia encerrado ou sem "Agora"
 * fica no topo do dia. Fora das chegadas, nenhum foco automático.
 */
export declare function trainingFocusTarget(trigger: TrainingFocusTrigger, dayStatus: DayStatus | null, currentItemId: string | null): TrainingFocusTarget;
/** Só a semana aberta libera registro; as seguintes ficam bloqueadas. */
export declare function isWeekUnlocked(days: ExecutionDayLike[], weekNumber: number): boolean;
export declare function isWeekClosed(days: ExecutionDayLike[], weekNumber: number): boolean;
export declare function isExecutionFinished(days: ExecutionDayLike[]): boolean;
export type WeekCellState = "completed" | "current" | "future" | "empty";
export interface WeekSummary {
    total: number;
    current: number;
    remaining: number;
    /** Semana final (domingo a sábado) em datas ISO, ou null sem dias. */
    endsOn: {
        start: string;
        end: string;
    } | null;
    cells: {
        weekNumber: number;
        state: WeekCellState;
    }[];
}
/**
 * Resumo para a grade de semanas: onde a pessoa está, quantas faltam,
 * quando a planilha termina e o estado de cada semana. Semana sem dia
 * na execução (planilha com semana vazia) é "empty" — futura sem
 * planilha; semana futura com dias segue bloqueada até a atual fechar.
 */
export declare function weekSummary(days: ExecutionDayLike[], totalWeeks: number): WeekSummary;
/**
 * Pular a semana: só os pendentes daquela semana viram pulados; o já
 * feito não é reescrito.
 */
export declare function skipWeek<T extends ExecutionDayLike>(days: T[], weekNumber: number): T[];
/**
 * Empurrar a semana: pendentes da semana (e das seguintes, que atrasam
 * junto) ganham 7 dias na data planejada, mantendo o número da semana.
 * Nada vira pulado.
 */
export declare function pushWeek<T extends ExecutionDayLike>(days: T[], weekNumber: number): T[];
/**
 * Dia da semana em que o treino cai na exibição: o da data planejada,
 * não o dia original da planilha (dayKey). Com troca de dias, o treino
 * de terça feito na segunda aparece como Segunda — a terça não vai na
 * frente da segunda na fileira (correção de 29/12/2026). O dayKey
 * continua sendo a identidade do dia na planilha, só não é o rótulo.
 */
export declare function displayDayKey(day: Pick<ExecutionDayLike, "plannedDate">): string;
/**
 * Ordem de exibição dos dias da execução: semana, depois o dia da
 * semana da data planejada (Domingo a Sábado), sempre nessa ordem —
 * a troca de dias muda qual treino cai em cada dia, não a posição do
 * dia na fileira. Desempate pela data e pelo id, determinístico.
 */
export declare function sortExecutionDays<T extends ExecutionDayLike>(days: T[]): T[];
/** Troca de dias: os dois dias trocam a data planejada entre si. */
export declare function swapDays<T extends ExecutionDayLike>(days: T[], aId: string, bId: string): T[];
/**
 * Volume do dia em kg: repetições × carga das séries válidas, incluindo
 * drops, outro lado e extras. Aquecimento e peso corporal (sem carga)
 * ficam fora.
 */
export declare function setsVolume(sets: RecordedSet[]): number;
/** Séries que contam no progresso (aquecimento fora). */
export declare function countedSets(sets: RecordedSet[]): number;
/**
 * Reps feitas nas séries válidas, incluindo quedas, outro lado e
 * extras; aquecimento fora. É a mesma base do volume, sem a carga:
 * peso corporal conta reps, e a escada já grava o total em reps.
 */
export declare function setsReps(sets: RecordedSet[]): number;
/** Maior carga do registro, sem aquecimento. null se peso corporal. */
export declare function maxLoad(sets: RecordedSet[]): number | null;
/**
 * Chave da combinação exata de técnicas realmente feitas: sugestão da
 * última vez e carga máxima seguem esta combinação.
 */
export declare function techniqueComboKey(techniqueIds: number[]): string;
export interface LastRecordLike {
    exerciseId: number;
    techniqueIds: number[];
    recordedOn: string;
    sets: RecordedSet[];
}
/** Último registro do exercício com a mesma combinação de técnicas. */
export declare function lastRecordFor<T extends LastRecordLike>(records: T[], exerciseId: number, techniqueIds: number[]): T | null;
/** Carga máxima histórica do exercício na combinação exata de técnicas. */
export declare function personalRecord(records: LastRecordLike[], exerciseId: number, techniqueIds: number[]): number | null;
/**
 * Monta as séries iniciais do registro a partir da prescrição: séries
 * prescritas em branco, com as quedas da técnica estrutural já vinculadas
 * nas séries em que ela vale (exercício inteiro, uma série ou só a
 * última). Pausa 0 = drop sem pausa; pausa > 0 = rest-pause/1 Rest.
 */
export declare function initialSets(input: {
    prescribedSets: number | null;
    drops: number;
    pauseSec: number;
    scope: "exercise" | "set" | "last_set" | null;
    setIndex: number | null;
    otherSide?: boolean;
}): RecordedSet[];
/**
 * Garante o outro lado por série num registro existente: o n-ésimo
 * "outro lado" gravado (formato antigo: um só embaixo de todas, ou
 * vários no fim) vai para logo abaixo da n-ésima série; série sem
 * outro lado ganha uma linha em branco (com as quedas da série, para
 * técnica estrutural valer nos dois lados). Outro lado além do número
 * de séries é preservado no fim — nada gravado some. Aquecimento e
 * série extra mantêm a posição.
 */
export declare function ensureOtherSidePerSet(sets: RecordedSet[]): RecordedSet[];
/**
 * Copiar série anterior é por série completa, não por linha: copia
 * reps, carga e quedas da série anterior inteira (lado principal e
 * outro lado) para a série do índice dado. Aquecimento não é série;
 * série extra copia da anterior também. Linha sem correspondente na
 * série anterior fica como está. Sem série anterior, nada muda.
 */
export declare function copyPreviousSeries(sets: RecordedSet[], targetIndex: number): RecordedSet[];
/**
 * Número da série a que uma linha do registro pertence, para decidir
 * onde a técnica vale: série normal é o seu ordinal; série extra vem
 * depois das prescritas (total de normais + ordinal da extra); outro
 * lado pertence à série (normal ou extra) logo acima dele.
 * Aquecimento e outro lado órfão (sem série acima) não têm número.
 */
export declare function seriesNumberForRow(kinds: SetKind[], index: number): number | null;
/**
 * A técnica vale nesta linha do registro? Série prescrita e seu outro
 * lado seguem o escopo prescrito. Série extra (e o outro lado dela) é
 * outra série feita do mesmo jeito: técnica do exercício inteiro ou
 * da última série vale nela também — leitura do Cluster, escada,
 * quedas e ⚠️ acompanham a extra. Técnica de uma série específica só
 * vale na extra se o número dela for o prescrito. Aquecimento nunca.
 */
export declare function techniqueAppliesToRow(technique: {
    scope: TechniqueScope;
    setIndex: number | null;
}, kind: SetKind, seriesNumber: number | null, totalSets: number): boolean;
/**
 * Divisor entre dois blocos do registro: entre um lado e o outro do
 * unilateral não há descanso nem linha ("none") — descanso entre lados
 * só se um dia for explícito na prescrição. Entre séries, divisor com
 * o descanso prescrito embutido ("rest"). Depois do aquecimento, só a
 * linha ("plain"). Sem próximo bloco, nada.
 */
export declare function setDividerAfter(current: SetKind, next: SetKind | null): "rest" | "plain" | "none";
/**
 * Limpa o registro ao completar: série prescrita não feita (em branco,
 * sem quedas preenchidas) sai; o que foi feito fica.
 */
export declare function cleanSets(sets: RecordedSet[]): RecordedSet[];
/** Registro encerrado: feito ou pulado. Em andamento não encerra. */
export declare function isRecordConcluded(status: RecordStatus): boolean;
/**
 * Registro completo: toda série normal e todo outro lado têm reps (e
 * carga, salvo peso corporal), e as quedas idem. Aquecimento e série
 * extra em branco não bloqueiam — mas parcialmente preenchidos (só
 * reps, só carga, queda pela metade) bloqueiam: ou a linha está
 * inteira em branco, ou está inteira preenchida. Sem série normal,
 * incompleto.
 */
export declare function isRecordComplete(sets: RecordedSet[], bodyweight: boolean): boolean;
/**
 * Estado ao salvar: "done" se a pessoa concluiu na mão ou se o
 * registro já está completo; senão continua em andamento.
 */
export declare function recordSaveStatus(sets: RecordedSet[], bodyweight: boolean, conclude: boolean): "done" | "in_progress";
/**
 * O dia fecha sozinho quando está pendente, tem itens e todos eles
 * têm registro encerrado (feito ou pulado). Dia já encerrado, dia sem
 * itens ou item sem registro (ou em andamento) não fecha.
 */
export declare function dayAutoCompletes(dayStatus: DayStatus, itemIds: string[], records: {
    planItemId: string;
    status: RecordStatus;
}[]): boolean;
/**
 * Exercício extra ao fim do dia (29/12/2026): fora da prescrição,
 * adicionado no treino quando a flag da planilha está ligada. Dia
 * pendente recebe direto; dia já concluído reabre para o extra
 * (continuar treinando), sem apagar celebração nem registro. Dia
 * pulado/incompleto e semana bloqueada não recebem extra.
 */
export declare function canAddExtraExercise(input: {
    enabled: boolean;
    weekUnlocked: boolean;
    dayStatus: DayStatus;
}): boolean;
/** Adicionar extra num dia concluído reabre o dia. */
export declare function extraExerciseReopensDay(dayStatus: DayStatus): boolean;
/**
 * Técnica do exercício extra (29/12/2026): só o extra escolhe
 * técnica na hora — exercício prescrito segue a planilha. Vale a
 * mesma combinação da prescrição: até 3 técnicas, no máximo 1
 * estrutural, sempre no exercício inteiro. Tocar numa já escolhida
 * tira; tocar numa que quebra a regra não aplica e devolve o
 * motivo, para a tela avisar sem perder o que já estava montado.
 */
export declare function toggleExtraTechnique(current: PrescribedTechnique[], candidate: PrescribedTechnique): {
    techniques: PrescribedTechnique[];
    error: string | null;
};
/**
 * Remonta a estrutura do registro do extra quando a técnica muda,
 * preservando o que já foi digitado: quedas da técnica
 * (Drop-Set/Rest-Pause/1 Rest) nascem na quantidade/pausa dela,
 * outro lado do No-Stop nasce por série e a escada da Tensão
 * Progressiva passa a valer. Ao trocar/tirar a técnica, só sai
 * estrutura em branco (queda/outro lado sem nada digitado); queda
 * ou outro lado preenchidos ficam, e a escada removida vira o
 * total de reps na série. `removed` lista o que saiu, para a tela
 * avisar. `keepOtherSide` segura o outro lado que vem do exercício
 * unilateral, não da técnica. Aquecimento não é mexido.
 */
export declare function applyTechniqueStructure(sets: RecordedSet[], techniques: PrescribedTechnique[], options?: {
    keepOtherSide?: boolean;
}): {
    sets: RecordedSet[];
    removed: string[];
};
export type CelebrationLevel = "day" | "week" | "plan";
/**
 * Qual celebração mostrar quando um dia é concluído (29/12/2026):
 * o maior feito manda — planilha > semana > dia — e só na transição
 * real de concluir. Dia que já estava encerrado (reabrir dia
 * concluído, massa de teste, só abrir a tela) não celebra; dia sem
 * nenhum exercício feito (tudo pulado) também não. Semana/planilha
 * só celebram se este fechamento foi o que as fechou.
 */
export declare function celebrationLevel(input: {
    dayWasPending: boolean;
    hasDoneRecord: boolean;
    weekWasClosed: boolean;
    weekNowClosed: boolean;
    executionWasFinished: boolean;
    executionNowFinished: boolean;
}): CelebrationLevel | null;
/**
 * Total de reps da escada: soma dos degraus fechados (1+2+…+step)
 * mais o parcial onde quebrou. Sem degrau fechado, só o parcial.
 */
export declare function ladderTotal(step: number, partial: number): number;
/**
 * Métrica da escada pelo degrau alcançado: degrau fechado mais a
 * fração do parcial dentro do próximo degrau (degrau 3 com parcial 2
 * de 4 = 3.5). Comparável entre registros mesmo com totais próximos.
 */
export declare function ladderMetric(step: number, partial: number): number;
/**
 * Quantos degraus a tela mostra: o prescrito ou o já feito, o que for
 * maior, e pelo menos 1 — sem prescrição, a escada nasce com 1 degrau
 * e cresce conforme a pessoa avança.
 */
export declare function ladderShownSteps(prescribedStep: number | null | undefined, doneStep: number): number;
export interface ClusterReading {
    /** Blocos inteiros fechados. */
    blocks: number;
    /** Reps no bloco em que quebrou (0 = fechou exato). */
    remainder: number;
    label: string;
    /** Leitura curta para embaixo da série: "= 5 blocos de 3 + 1". */
    shortLabel: string;
}
/**
 * Leitura do total de reps em blocos de Cluster: 16 reps em blocos de
 * 3 = "5 blocos de 3 + 1 onde quebrou"; fechando exato, sem o resto.
 * A leitura curta ("= 5 blocos de 3 + 1") vai embaixo de cada série,
 * sem repetir a parte fixa da técnica. Total ausente/não positivo ou
 * bloco menor que 1 não tem leitura.
 */
export declare function clusterReading(totalReps: number | null, blockReps: number): ClusterReading | null;
export interface SyncOp {
    id: string;
    table: string;
    kind: "upsert" | "delete";
    row: Record<string, unknown>;
    queuedAt: number;
}
/** A operação `op` aponta para a linha que `parent` grava? */
export declare function syncOpDependsOn(op: SyncOp, parent: SyncOp): boolean;
/**
 * Ordem segura de envio da fila: quem libera o lugar de ativa vai
 * antes de quem ativa outra execução, e linha pai vai antes da
 * filha que aponta para ela. Sem isso, retomar a execução B antes
 * de pausar a A bateria no índice único de uma ativa por usuário, e
 * o registro do extra bateria na FK do extra ainda não sincronizado.
 * O movimento é mínimo: só a operação necessária sobe, para logo
 * antes da primeira que depende dela; todo o resto mantém a ordem
 * de chegada. Operação da mesma execução nunca passa na frente da
 * ativação dela — o estado final dela é o último que foi pedido.
 * Fila antiga já persistida no aparelho também se reordena ao ler.
 */
export declare function orderSyncOps(queue: SyncOp[]): SyncOp[];
/**
 * Motivo legível de uma recusa de sincronização, sem nome de
 * constraint nem jargão do banco para o usuário.
 */
export declare function syncErrorMessage(raw: string): string;
/**
 * Enfileira uma mutação. Upsert do mesmo registro substitui o anterior
 * (só o estado final importa); delete remove upserts pendentes do mesmo
 * registro. A fila é persistida no aparelho e drenada ao voltar a rede,
 * já na ordem segura de orderSyncOps.
 */
export declare function enqueueOp(queue: SyncOp[], op: SyncOp): SyncOp[];
/**
 * Próxima operação a enviar, já na ordem segura — fila antiga
 * persistida no aparelho também drena pausando antes de ativar.
 */
export declare function nextOp(queue: SyncOp[]): SyncOp | null;
export declare function dequeueOp(queue: SyncOp[], opId: string): SyncOp[];
/**
 * Aplica as operações ainda pendentes da fila sobre as linhas que
 * vieram do servidor, para a tela mostrar o estado do aparelho
 * enquanto a sincronização não termina. Sem isso, recarregar o app
 * (ex.: atualização do PWA após um deploy) com a fila travada fazia
 * o servidor "vencer" e os registros não sincronizados sumiam da
 * tela, mesmo continuando na fila (incidente de 29/12/2026).
 * Upsert substitui a linha de mesmo id ou acrescenta; delete remove.
 * Operação de outra tabela não mexe nas linhas.
 */
export declare function applySyncOps<T extends {
    id: unknown;
}>(table: string, rows: T[], queue: SyncOp[]): T[];
