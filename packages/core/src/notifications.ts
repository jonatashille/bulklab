// Notificações push (30/12/2026): regras puras da notificação do
// treino do dia — banco de frases pronto no sistema (nada é buscado
// na internet na hora do envio), fila sem repetir por usuário,
// janela de envio e conteúdo por estado do dia. Quem envia é o
// Worker agendado; quem guarda assinatura/preferência é o banco.
import { addDaysIso } from "./audit.js";

export type NotificationKind = "training" | "rest";

export interface MotivationalPhrase {
  id: string;
  text: string;
  author: string;
}

/** Horário padrão da notificação do treino do dia (decisão do dono). */
export const DEFAULT_NOTIFICATION_TIME = "06:00";
/** Janela após o horário escolhido em que o envio ainda vale. */
export const NOTIFICATION_WINDOW_MINUTES = 30;

// Frases de esportistas, militares e pessoas relevantes, em
// português, curtas para caber no card da notificação. O banco é
// do sistema: entra no código e só muda em deploy.
const TRAINING_PHRASE_ROWS: [string, string][] = [
  ["Não conte os dias, faça os dias contarem.", "Muhammad Ali"],
  ["Eu sou o maior. Disse isso antes mesmo de saber que era.", "Muhammad Ali"],
  ["Sofra agora e viva o resto da vida como campeão.", "Muhammad Ali"],
  ["Se a mente consegue conceber, o corpo consegue alcançar.", "Muhammad Ali"],
  ["A luta é ganha ou perdida longe das testemunhas.", "Muhammad Ali"],
  ["Se você quer ser bem-sucedido, precisa de dedicação total.", "Ayrton Senna"],
  ["Na adversidade, uns desistem, outros batem recordes.", "Ayrton Senna"],
  ["O medo faz parte da vida da gente. Algumas pessoas não sabem como enfrentá-lo, outras aprendem a conviver com ele.", "Ayrton Senna"],
  ["O sucesso não é acidente. É trabalho duro e perseverança.", "Pelé"],
  ["Quanto mais difícil a vitória, maior a felicidade de vencer.", "Pelé"],
  ["Entusiasmo é tudo. Deve ser tenso e vibrante como uma corda de violão.", "Pelé"],
  ["Eu errei mais de nove mil arremessos. É por isso que tenho sucesso.", "Michael Jordan"],
  ["Talento vence jogos, mas trabalho em equipe vence campeonatos.", "Michael Jordan"],
  ["Posso aceitar o fracasso. Não posso aceitar não tentar.", "Michael Jordan"],
  ["Obstáculos não precisam te parar. Se encontrar um muro, não desista.", "Michael Jordan"],
  ["O trabalho duro supera o talento quando o talento não trabalha duro.", "Kevin Durant"],
  ["Descansar no fim, não no meio.", "Kobe Bryant"],
  ["A grandeza não é para poucos. É para quem a persegue.", "Kobe Bryant"],
  ["Se você tem medo de falhar, provavelmente vai falhar.", "Kobe Bryant"],
  ["Tudo negativo — pressão, desafios — é oportunidade para crescer.", "Kobe Bryant"],
  ["Eu não paro quando estou cansado. Paro quando termino.", "David Goggins"],
  ["A motivação some. A disciplina fica.", "David Goggins"],
  ["Você está em perigo de viver uma vida tão confortável que nunca vai saber do que é capaz.", "David Goggins"],
  ["Ninguém vai vir te salvar. Essa vida é sua.", "David Goggins"],
  ["Seja mais forte que suas desculpas.", "David Goggins"],
  ["O corpo alcança o que a mente acredita.", "Napoleon Hill"],
  ["A força não vem da capacidade física. Vem de uma vontade indomável.", "Mahatma Gandhi"],
  ["Primeiro eles te ignoram, depois riem, depois lutam, então você vence.", "Mahatma Gandhi"],
  ["Seja a mudança que você quer ver no mundo.", "Mahatma Gandhi"],
  ["A disciplina é a ponte entre metas e realizações.", "Jim Rohn"],
  ["Não deseje que seja mais fácil. Deseje ser melhor.", "Jim Rohn"],
  ["Você deve assumir responsabilidade pessoal. Não pode mudar as circunstâncias, só a si mesmo.", "Jim Rohn"],
  ["O sucesso não é mais que algumas disciplinas simples, praticadas todo dia.", "Jim Rohn"],
  ["A dor que você sente hoje será a força que você sentirá amanhã.", "Arnold Schwarzenegger"],
  ["Você não pode escalar a escada do sucesso com as mãos nos bolsos.", "Arnold Schwarzenegger"],
  ["A mente é o limite. Enquanto a mente imaginar que você consegue, você consegue.", "Arnold Schwarzenegger"],
  ["Força não vem de vencer. Suas lutas desenvolvem sua força.", "Arnold Schwarzenegger"],
  ["Todo mundo quer ser fisiculturista, mas ninguém quer levantar peso pesado.", "Ronnie Coleman"],
  ["Nada além de peso leve, baby.", "Ronnie Coleman"],
  ["A dor é temporária. O orgulho é para sempre.", "Lance Armstrong"],
  ["Não há atalhos para qualquer lugar que valha a pena ir.", "Beverly Sills"],
  ["A diferença entre o impossível e o possível está na determinação.", "Tommy Lasorda"],
  ["Você perde 100% dos tiros que não dá.", "Wayne Gretzky"],
  ["Não é o tamanho do cachorro na luta, é o tamanho da luta no cachorro.", "Mark Twain"],
  ["A coragem não é ausência de medo. É agir apesar dele.", "Mark Twain"],
  ["Daqui a vinte anos, você vai se arrepender mais do que não fez.", "Mark Twain"],
  ["Se você atravessar o inferno, continue andando.", "Winston Churchill"],
  ["O sucesso é ir de fracasso em fracasso sem perder o entusiasmo.", "Winston Churchill"],
  ["Nunca, nunca, nunca desista.", "Winston Churchill"],
  ["Um pessimista vê dificuldade em toda oportunidade. Um otimista vê oportunidade em toda dificuldade.", "Winston Churchill"],
  ["Faça o que puder, com o que tiver, onde estiver.", "Theodore Roosevelt"],
  ["Não é o crítico que importa. O mérito é de quem está na arena.", "Theodore Roosevelt"],
  ["Acredite que você consegue e você já está no meio do caminho.", "Theodore Roosevelt"],
  ["É duro falhar, mas é pior nunca ter tentado vencer.", "Theodore Roosevelt"],
  ["A melhor hora para plantar uma árvore foi há vinte anos. A segunda melhor é agora.", "Provérbio chinês"],
  ["A jornada de mil milhas começa com um passo.", "Lao Tsé"],
  ["Quem vence os outros é forte. Quem vence a si mesmo é poderoso.", "Lao Tsé"],
  ["Conheça a si mesmo e vencerá todas as batalhas.", "Sun Tzu"],
  ["A vitória está reservada para quem está disposto a pagar o preço.", "Sun Tzu"],
  ["No meio do caos, também há oportunidade.", "Sun Tzu"],
  ["Não tema o homem que praticou dez mil chutes uma vez. Tema o que praticou um chute dez mil vezes.", "Bruce Lee"],
  ["Seja água, meu amigo.", "Bruce Lee"],
  ["Conhecimento não basta, é preciso aplicar. Querer não basta, é preciso fazer.", "Bruce Lee"],
  ["Se você sempre colocar limite em tudo que faz, isso se espalha para o trabalho e para a vida.", "Bruce Lee"],
  ["Não reze por uma vida fácil. Reze por força para suportar uma difícil.", "Bruce Lee"],
  ["O obstáculo é o caminho.", "Marco Aurélio"],
  ["Você tem poder sobre sua mente, não sobre os eventos. Perceba isso e encontrará força.", "Marco Aurélio"],
  ["A alma se tinge da cor dos seus pensamentos.", "Marco Aurélio"],
  ["Não é o que acontece com você, é como você reage que importa.", "Epicteto"],
  ["Nenhum homem é livre se não é mestre de si mesmo.", "Epicteto"],
  ["Primeiro diga a si mesmo quem você quer ser. Depois faça o que precisa ser feito.", "Epicteto"],
  ["Sofremos mais na imaginação do que na realidade.", "Sêneca"],
  ["Não é que tenhamos pouco tempo. É que desperdiçamos muito.", "Sêneca"],
  ["A sorte é o que acontece quando a preparação encontra a oportunidade.", "Sêneca"],
  ["Enquanto esperamos para viver, a vida passa.", "Sêneca"],
  ["A excelência não é um ato, é um hábito.", "Aristóteles"],
  ["Somos o que fazemos repetidamente.", "Aristóteles"],
  ["Conhece-te a ti mesmo.", "Sócrates"],
  ["A vida não examinada não vale a pena ser vivida.", "Sócrates"],
  ["Parece sempre impossível até que seja feito.", "Nelson Mandela"],
  ["Eu nunca perco. Ou ganho ou aprendo.", "Nelson Mandela"],
  ["A educação é a arma mais poderosa para mudar o mundo.", "Nelson Mandela"],
  ["Seja a mudança. Comece por você.", "Nelson Mandela"],
  ["O único modo de fazer um ótimo trabalho é amar o que você faz.", "Steve Jobs"],
  ["Continue faminto, continue tolo.", "Steve Jobs"],
  ["Inovação distingue um líder de um seguidor.", "Steve Jobs"],
  ["A imaginação é mais importante que o conhecimento.", "Albert Einstein"],
  ["A vida é como andar de bicicleta. Para manter o equilíbrio, é preciso continuar se movendo.", "Albert Einstein"],
  ["No meio da dificuldade encontra-se a oportunidade.", "Albert Einstein"],
  ["Nada na vida deve ser temido, apenas compreendido.", "Marie Curie"],
  ["Seja menos curioso sobre pessoas e mais curioso sobre ideias.", "Marie Curie"],
  ["Gênio é um por cento inspiração e noventa e nove por cento transpiração.", "Thomas Edison"],
  ["Eu não falhei. Encontrei dez mil maneiras que não funcionam.", "Thomas Edison"],
  ["Nossa maior fraqueza é desistir. O caminho mais certo é tentar mais uma vez.", "Thomas Edison"],
  ["Se você pode sonhar, pode fazer.", "Walt Disney"],
  ["A maneira de começar é parar de falar e começar a fazer.", "Walt Disney"],
  ["Todos os nossos sonhos podem se tornar realidade se tivermos coragem de persegui-los.", "Walt Disney"],
  ["O futuro pertence a quem acredita na beleza dos seus sonhos.", "Eleanor Roosevelt"],
  ["Ninguém pode fazer você se sentir inferior sem o seu consentimento.", "Eleanor Roosevelt"],
  ["Faça uma coisa todos os dias que te assuste.", "Eleanor Roosevelt"],
  ["A melhor maneira de prever o futuro é criá-lo.", "Abraham Lincoln"],
  ["Eu caminho devagar, mas nunca para trás.", "Abraham Lincoln"],
  ["Seja o que você for, seja um bom.", "Abraham Lincoln"],
  ["A persistência é o caminho do êxito.", "Charles Chaplin"],
  ["A vida é maravilhosa se não se tem medo dela.", "Charles Chaplin"],
  ["Um dia sem riso é um dia desperdiçado.", "Charles Chaplin"],
  ["Não importa o quão devagar você vá, desde que não pare.", "Confúcio"],
  ["Escolha um trabalho que você ame e não terá que trabalhar um dia sequer.", "Confúcio"],
  ["O homem que move uma montanha começa carregando pedras pequenas.", "Confúcio"],
  ["A disciplina militar é a base do sucesso.", "George Washington"],
  ["É melhor ser temido que amado, se não puder ser os dois.", "Nicolau Maquiavel"],
  ["A sorte favorece os corajosos.", "Virgílio"],
  ["Quem ousa, vence.", "Lema do SAS britânico"],
  ["Sem dor, sem ganho.", "Jane Fonda"],
  ["A única sessão ruim é a que não aconteceu.", "Provérbio do treino"],
  ["Seu corpo aguenta quase tudo. É sua mente que você precisa convencer.", "Provérbio do treino"],
  ["Não pare até se orgulhar.", "Provérbio do treino"],
  ["Constância vence intensidade.", "Provérbio do treino"],
  ["Um por cento melhor todo dia.", "James Clear"],
  ["Você não sobe ao nível das suas metas. Você cai ao nível dos seus sistemas.", "James Clear"],
  ["Cada ação é um voto no tipo de pessoa que você quer se tornar.", "James Clear"],
  ["Hábitos são os juros compostos do autoaperfeiçoamento.", "James Clear"],
  ["Seja tão bom que não possam te ignorar.", "Steve Martin"],
  ["A perfeição não é alcançável, mas se perseguirmos a perfeição, alcançaremos a excelência.", "Vince Lombardi"],
  ["Vencer não é tudo, mas querer vencer é.", "Vince Lombardi"],
  ["A única hora em que você não pode falhar é a última vez que você tenta.", "Vince Lombardi"],
  ["Líderes não nascem, são feitos. E são feitos pelo esforço.", "Vince Lombardi"],
  ["Não é se você cai, é se você levanta.", "Vince Lombardi"],
  ["A força da equipe está em cada membro. A força de cada membro está na equipe.", "Phil Jackson"],
  ["Boas equipes se tornam grandes quando os membros confiam uns nos outros.", "Phil Jackson"],
  ["O segredo de ir em frente é começar.", "Mark Twain"],
  ["Daqui a um ano, você vai desejar ter começado hoje.", "Karen Lamb"],
  ["Não espere. O momento nunca será o ideal.", "Napoleon Hill"],
  ["O que a mente do homem pode conceber e acreditar, ela pode alcançar.", "Napoleon Hill"],
  ["Um objetivo é um sonho com prazo.", "Napoleon Hill"],
  ["A ação é a chave fundamental de todo sucesso.", "Pablo Picasso"],
  ["Inspiração existe, mas precisa te encontrar trabalhando.", "Pablo Picasso"],
  ["Aprenda as regras como um profissional, para quebrá-las como um artista.", "Pablo Picasso"],
  ["Seja você mesmo. Todos os outros já existem.", "Oscar Wilde"],
  ["Viver é a coisa mais rara do mundo. A maioria apenas existe.", "Oscar Wilde"],
  ["A experiência é simplesmente o nome que damos aos nossos erros.", "Oscar Wilde"],
  ["O que não me mata me fortalece.", "Friedrich Nietzsche"],
  ["Quem tem um porquê para viver suporta quase qualquer como.", "Friedrich Nietzsche"],
  ["Sem música, a vida seria um erro.", "Friedrich Nietzsche"],
  ["A coragem é a primeira das qualidades humanas, porque garante todas as outras.", "Aristóteles"],
  ["Faça de cada dia a sua obra-prima.", "John Wooden"],
  ["Não deixe o que você não pode fazer interferir no que você pode fazer.", "John Wooden"],
  ["O sucesso é paz de espírito por saber que você fez o melhor.", "John Wooden"],
  ["A habilidade pode te levar ao topo, mas é o caráter que te mantém lá.", "John Wooden"],
  ["Seja rápido, mas não tenha pressa.", "John Wooden"],
  ["Eu prefiro morrer de paixão do que de tédio.", "Vincent van Gogh"],
  ["Grandes coisas são feitas por uma série de pequenas coisas reunidas.", "Vincent van Gogh"],
  ["Se você ouvir uma voz dizendo que não sabe pintar, pinte mesmo assim.", "Vincent van Gogh"],
  ["A única maneira de se livrar da tentação é ceder a ela.", "Oscar Wilde"],
  ["Não julgue cada dia pela colheita, mas pelas sementes que você planta.", "Robert Louis Stevenson"],
  ["Mantenha seus olhos nas estrelas e os pés no chão.", "Theodore Roosevelt"],
  ["Acredite que pode e já estará no meio do caminho.", "Theodore Roosevelt"],
  ["O futuro depende do que você faz hoje.", "Mahatma Gandhi"],
  ["Viva como se fosse morrer amanhã. Aprenda como se fosse viver para sempre.", "Mahatma Gandhi"],
  ["A força não vem da vitória. Suas lutas desenvolvem sua força.", "Arnold Schwarzenegger"],
  ["Você pode ter resultados ou desculpas. Não os dois.", "Arnold Schwarzenegger"],
  ["Trabalhe duro, divirta-se e faça história.", "Jeff Bezos"],
  ["Se você não quer ser criticado, não faça nada novo.", "Jeff Bezos"],
  ["O risco maior é não correr risco nenhum.", "Mark Zuckerberg"],
  ["Feito é melhor que perfeito.", "Sheryl Sandberg"],
  ["A pergunta não é quem vai me deixar, é quem vai me impedir.", "Ayn Rand"],
  ["Não é o mais forte que sobrevive, é o que melhor se adapta.", "Charles Darwin"],
  ["A vida é 10% o que acontece com você e 90% como você reage.", "Charles Swindoll"],
  ["Se você quer algo que nunca teve, precisa fazer algo que nunca fez.", "Thomas Jefferson"],
  ["Eu sou um grande crente na sorte. Quanto mais trabalho, mais sorte tenho.", "Thomas Jefferson"],
  ["Não há nada mais poderoso que uma ideia cujo tempo chegou.", "Victor Hugo"],
  ["Até o menor dos atos de coragem muda o rumo do dia.", "BulkLab"],
  ["Hoje é dia de provar para você mesmo.", "BulkLab"],
  ["Levanta, respira e vai. O resto a gente resolve no caminho.", "BulkLab"],
  ["Seu eu de amanhã está contando com o treino de hoje.", "BulkLab"],
  ["Não precisa ser perfeito. Precisa ser feito.", "BulkLab"],
  ["A constância de hoje é o resultado de amanhã.", "BulkLab"],
  ["Troque a desculpa por uma série a mais.", "BulkLab"],
  ["O treino de hoje é o presente que você dá para o seu futuro.", "BulkLab"],
  ["Corpo forte, mente forte. Começa agora.", "BulkLab"],
  ["Quem aparece todo dia, vence quem aparece só quando está motivado.", "BulkLab"],
];

const REST_PHRASE_ROWS: [string, string][] = [
  ["Hoje é descanso. Recupere bem: o músculo cresce no descanso.", "BulkLab"],
  ["Dia de descanso. Hidrate-se, coma bem e durma cedo.", "BulkLab"],
  ["Hoje o treino é recuperar. Amanhã a gente volta mais forte.", "BulkLab"],
  ["Descanso também é treino. Aproveite o dia leve.", "BulkLab"],
  ["Sem treino hoje. Uma caminhada leve e boa comida já ajudam.", "BulkLab"],
  ["Hoje é dia de recarregar as energias. Sem culpa, faz parte do plano.", "BulkLab"],
  ["Descanso programado: seu corpo agradece e o próximo treino rende mais.", "BulkLab"],
  ["Hoje não tem ferro. Tem recuperação, sono e constância.", "BulkLab"],
  ["Dia livre no plano. Cuide do corpo que ele cuida de você.", "BulkLab"],
  ["Descansar também é disciplina. Hoje é esse o treino.", "BulkLab"],
  ["Hoje é descanso. Alongue, respire e prepare a cabeça para amanhã.", "BulkLab"],
  ["Sem pressa hoje: recuperação é parte do progresso.", "BulkLab"],
  ["O plano de hoje é simples: descansar bem.", "BulkLab"],
  ["Dia de pausa. O próximo treino já está te esperando.", "BulkLab"],
  ["Hoje o corpo se reconstrói. Dê a ele sono e boa comida.", "BulkLab"],
  ["Descanso merecido. Amanhã tem mais.", "BulkLab"],
  ["Hoje é leve de propósito. Confie no processo.", "BulkLab"],
  ["Sem treino hoje, mas a constância continua: descanse direito.", "BulkLab"],
  ["Recupere hoje para render o dobro amanhã.", "BulkLab"],
  ["Dia de descanso: nada de culpa, tudo de estratégia.", "BulkLab"],
  ["Hoje a missão é recuperar. Simples assim.", "BulkLab"],
  ["Pausa no plano, não no objetivo. Bom descanso.", "BulkLab"],
  ["Seu corpo pediu e o plano ouviu: hoje é descanso.", "BulkLab"],
  ["Descanso de hoje, força de amanhã.", "BulkLab"],
  ["Hoje é dia de cuidar das articulações e da cabeça.", "BulkLab"],
  ["Sem ferro hoje. Um banho, boa comida e cama cedo resolvem.", "BulkLab"],
  ["O descanso de hoje faz parte da planilha. Cumpra ele também.", "BulkLab"],
  ["Dia livre: recarregue para voltar com tudo.", "BulkLab"],
  ["Hoje não se treina, se prepara. Bom descanso.", "BulkLab"],
  ["Descansar bem hoje é treinar melhor amanhã.", "BulkLab"],
];

function toPhrases(
  rows: [string, string][], prefix: string,
): MotivationalPhrase[] {
  return rows.map(([text, author], index) => ({
    id: `${prefix}${String(index + 1).padStart(3, "0")}`,
    text,
    author,
  }));
}

export const TRAINING_PHRASES: MotivationalPhrase[] =
  toPhrases(TRAINING_PHRASE_ROWS, "t");
export const REST_PHRASES: MotivationalPhrase[] =
  toPhrases(REST_PHRASE_ROWS, "r");

export function phrasesForKind(
  kind: NotificationKind,
): MotivationalPhrase[] {
  return kind === "rest" ? REST_PHRASES : TRAINING_PHRASES;
}

/** Frase formatada para o corpo da notificação. */
export function formatPhrase(phrase: MotivationalPhrase): string {
  return `“${phrase.text}” — ${phrase.author}`;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface NextPhrase {
  phrase: MotivationalPhrase;
  /** Fila restante depois desta frase (ids ainda não usados). */
  remainingIds: string[];
  /** True quando a fila acabou e um novo ciclo embaralhado começou. */
  reshuffled: boolean;
}

/**
 * Próxima frase da fila do usuário, sem repetir: a frase usada sai
 * da fila e só volta quando todas acabarem e um novo ciclo for
 * embaralhado. Ids desconhecidos ou repetidos na fila guardada são
 * descartados (banco de frases pode mudar entre deploys).
 */
export function nextPhrase(
  kind: NotificationKind,
  remainingIds: string[],
  random: () => number = Math.random,
): NextPhrase {
  const phrases = phrasesForKind(kind);
  const byId = new Map(phrases.map((phrase) => [phrase.id, phrase]));
  const seen = new Set<string>();
  const queue = remainingIds.filter((id) => {
    if (!byId.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  if (queue.length === 0) {
    const cycle = shuffled(phrases.map((phrase) => phrase.id), random);
    const [first, ...rest] = cycle;
    return { phrase: byId.get(first)!, remainingIds: rest, reshuffled: true };
  }
  const [first, ...rest] = queue;
  return { phrase: byId.get(first)!, remainingIds: rest, reshuffled: false };
}

/** "HH:MM" válido (00:00–23:59)? */
export function isValidNotificationTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  return Number(match[1]) <= 23 && Number(match[2]) <= 59;
}

function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export interface NotificationDue {
  due: boolean;
  /** Data local da ocorrência (AAAA-MM-DD), mesmo virando a meia-noite. */
  occurrenceDate: string;
}

/**
 * A notificação das `scheduledTime` está na janela de envio agora?
 * Vale do horário escolhido até 30 minutos depois (cron atrasado ou
 * aparelho que ligou depois não perde o aviso, mas também não
 * recebe de madrugada um aviso das 6h). Horário perto da
 * meia-noite: a ocorrência é do dia em que o horário caiu.
 */
export function notificationDue(
  todayIso: string,
  nowTime: string,
  scheduledTime: string,
): NotificationDue {
  const diff = (minutesOfDay(nowTime) - minutesOfDay(scheduledTime) + 1440)
    % 1440;
  const occurrenceDate = minutesOfDay(nowTime) < minutesOfDay(scheduledTime)
    && diff < NOTIFICATION_WINDOW_MINUTES
    ? addDaysIso(todayIso, -1)
    : todayIso;
  return { due: diff < NOTIFICATION_WINDOW_MINUTES, occurrenceDate };
}

export type NotificationDayStatus =
  | "pending" | "incomplete" | "completed" | "skipped" | "rest" | null;

export interface DailyNotificationInput {
  /** Sem planilha em uso, não manda nada (decisão do dono). */
  hasActivePlan: boolean;
  dayStatus: NotificationDayStatus;
  /** Foco do dia já resolvido (ex.: "Pernas"), quando houver treino. */
  focus: string | null;
  phrase: MotivationalPhrase;
}

export interface DailyNotificationContent {
  kind: NotificationKind;
  title: string;
  body: string;
}

/**
 * Conteúdo da notificação do dia. Sem planilha em uso, dia já
 * concluído ou pulado: silêncio (não cobra quem já resolveu o dia).
 * Descanso: frase pessoal de descanso, sem foco. Treino pendente
 * ou incompleto: foco do dia + frase de motivação.
 */
export function dailyNotificationContent(
  input: DailyNotificationInput,
): DailyNotificationContent | null {
  if (!input.hasActivePlan) return null;
  if (input.dayStatus === "rest") {
    return {
      kind: "rest",
      title: "Hoje é descanso",
      body: formatPhrase(input.phrase),
    };
  }
  if (input.dayStatus !== "pending" && input.dayStatus !== "incomplete") {
    return null;
  }
  const focus = input.focus?.trim();
  return {
    kind: "training",
    title: focus ? `Hoje é dia de ${focus}` : "Treino de hoje",
    body: formatPhrase(input.phrase),
  };
}

/**
 * Endereço da API do BulkLab para a tela de Notificações (chave
 * pública do push e botão de teste). Variável de build manda;
 * sem ela, o endereço segue o ambiente pelo nome do site.
 */
/**
 * Motivo legível da falha de envio, a partir dos códigos que o
 * serviço de push (FCM e afins) respondeu por aparelho. A tela
 * mostra isso em vez de um "não consegui" genérico: assinatura
 * expirada (404/410) a própria tela recupera assinando de novo;
 * chave recusada (401/403) é problema do servidor.
 */
/**
 * A assinatura precisa ser refeita neste aparelho? Expirada
 * (404/410) ou feita com chave VAPID antiga/divergente da que o
 * servidor assina hoje (401/403 do serviço de push): nos dois
 * casos a tela assina outra vez com a chave atual e repete o
 * envio sozinha, sem a pessoa desligar e ligar.
 */
export function pushSubscriptionNeedsRenewal(
  statuses: number[],
): boolean {
  return statuses.length > 0 && statuses.every(
    (status) => status === 401 || status === 403
      || status === 404 || status === 410);
}

export function pushFailureMessage(statuses: number[]): string {
  if (statuses.length === 0) {
    return "Nenhum aparelho assinado para receber o teste. "
      + "Desligue e ligue o Treino do dia para assinar este aparelho.";
  }
  if (statuses.every((status) => status === 404 || status === 410)) {
    return "A assinatura deste aparelho expirou no serviço de "
      + "notificações. Toque em enviar o teste de novo para "
      + "assinar outra vez.";
  }
  const code = statuses.find((status) => status !== 0) ?? 0;
  if (code === 401 || code === 403) {
    return `O serviço de notificações recusou a chave do servidor `
      + `(código ${code}). Isso é problema do servidor, não do `
      + `aparelho: avise o dono do app.`;
  }
  if (code === 400 || code === 413) {
    return `O serviço de notificações recusou a mensagem `
      + `(código ${code}). Avise o dono do app.`;
  }
  if (code === 429 || code >= 500) {
    return `O serviço de notificações está indisponível agora `
      + `(código ${code}). Tente de novo em alguns minutos.`;
  }
  if (code === 0) {
    return "O servidor não conseguiu falar com o serviço de "
      + "notificações. Confira a conexão e tente de novo.";
  }
  return `O serviço de notificações recusou o envio (código ${code}). `
    + `Tente de novo; se repetir, avise o dono do app.`;
}

export interface NotificationBanner {
  title: string;
  body: string;
}

const NOTIFICATION_BANNER_TITLE_LIMIT = 160;
const NOTIFICATION_BANNER_BODY_LIMIT = 500;

function cleanNotificationBannerText(
  value: string | null, limit: number,
): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, limit);
}

/**
 * Endereço aberto ao tocar na notificação. Além de cair no Treino,
 * leva o resumo e a frase daquela notificação para a faixa no topo
 * do app. Abertura normal, sem esses parâmetros, não mostra faixa.
 */
export function notificationOpenUrl(title: string, body: string): string {
  const params = new URLSearchParams({
    treino: "1",
    notificacao: "1",
    titulo: cleanNotificationBannerText(
      title, NOTIFICATION_BANNER_TITLE_LIMIT),
    frase: cleanNotificationBannerText(
      body, NOTIFICATION_BANNER_BODY_LIMIT),
  });
  return `/?${params.toString()}`;
}

/**
 * Faixa da notificação a partir da URL de abertura. Só existe com
 * `notificacao=1` e algum texto; título ou frase sozinhos já bastam.
 */
export function parseNotificationBanner(
  search: string,
): NotificationBanner | null {
  const params = new URLSearchParams(search);
  if (params.get("notificacao") !== "1") return null;
  const title = cleanNotificationBannerText(
    params.get("titulo"), NOTIFICATION_BANNER_TITLE_LIMIT);
  const body = cleanNotificationBannerText(
    params.get("frase"), NOTIFICATION_BANNER_BODY_LIMIT);
  if (!title && !body) return null;
  return { title: title || "Treino de hoje", body };
}

export function resolveApiUrl(
  envUrl: string | null | undefined,
  hostname: string,
): string {
  const clean = (envUrl ?? "").trim().replace(/\/+$/, "");
  if (clean) return clean;
  if (hostname.includes("homolog")) {
    return "https://bulklab-api-homolog.bulklab.workers.dev";
  }
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return "http://localhost:8787";
  }
  return "https://bulklab-api.bulklab.workers.dev";
}
