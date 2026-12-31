# Bloco 4 — Histórico e máximas

Objetivo: enxergar a evolução de verdade — histórico por exercício entre
planilhas, gráfico pela combinação exata de técnicas realmente feitas,
carga máxima com reset, volume do dia/semana/grupo muscular e uma área
Histórico na navegação. Aprovado por Jonatas em 28/12/2026 para entregar
completo de uma vez e ajustar depois do teste no aparelho.

## User Stories

### US4.1 — Histórico por exercício

Como usuário, quero abrir um exercício no Histórico ou no treino e ver
todos os registros dele, de qualquer planilha, do mais recente ao mais
antigo.

- Cada registro mostra data real, planilha, semana e dia, séries/reps/
  carga, quedas, outro lado, série extra, técnicas realmente feitas
  (com ⚠️) e comentário.
- Tocar num registro abre ele completo.
- Registro em andamento, exercício pulado e dia pulado não contam como
  feito: não entram no histórico, no gráfico, na máxima nem no volume.
  Registro feito em dia incompleto ou ainda pendente conta.

### US4.2 — Gráfico de evolução

Como usuário, quero ver minha evolução no exercício sem misturar jeitos
diferentes de executar.

- O gráfico filtra pela combinação exata de técnicas realmente feitas:
  sem técnica é uma combinação, Contração de Pico é outra, Contração de
  Pico + Drop-Set é outra. Há a opção de ver todas as combinações.
- O ponto é a maior carga do registro, sem aquecimento. Na escada da
  Tensão Progressiva, o ponto é o degrau alcançado; no Cluster, o maior
  total de reps de uma série; em peso corporal, reps (ou segundos, em
  exercício de tempo).
- Tocar num ponto mostra o registro completo daquele dia dentro do
  bloco do gráfico (29/12/2026, mock aprovado): mesmo contêiner com
  borda de destaque, linha tracejada descendo da bolinha selecionada
  até o detalhe tingido de verde, selo "● Selecionado no gráfico" +
  valor, séries completas; trocar de bolinha troca só o detalhe, com
  transição suave (sem animação com `prefers-reduced-motion`). A
  lista de registros vem separada depois, com título "Registros";
  tocar num registro da lista seleciona o mesmo detalhe no gráfico.
- Gráfico leve em SVG, sem biblioteca nova, legível no celular e nos
  dois temas.

### US4.3 — Carga máxima e reset

Como usuário, quero saber minha máxima em cada combinação e poder
recomeçar a referência sem apagar o passado.

- A máxima é pela combinação exata e mostra qual registro a fez
  (valor, data e planilha).
- Resetar grava a data/hora do reset para aquela combinação; a máxima
  passa a contar só registros depois dele. O histórico continua inteiro.
- A referência de máxima mostrada no treino (card e registro) respeita
  a combinação prescrita e o reset dela.

### US4.4 — Volume

Como usuário, quero ver quanto levantei no dia, na semana e por grupo
muscular.

- Volume soma reps × carga das séries válidas, incluindo quedas, outro
  lado e séries extras. Fora: aquecimento, peso corporal, aeróbico e
  alongamento.
- O histórico do dia mostra o volume do dia e a quebra por grupo; o
  resumo da semana mostra o volume da semana e a quebra por grupo.

### US4.5 — Área Histórico

Como usuário, quero uma área própria para rever os dias treinados.

- Botão "Histórico" na barra inferior/coluna, depois de Catálogo:
  Treino, Planilhas, Catálogo, Histórico, Perfil — ícone monocromático
  no mesmo estilo dos demais.
- Sai o "Histórico · em breve" de dentro do Perfil.
- A área lista os dias treinados do mais recente ao mais antigo, com
  data, planilha/semana/dia, foco, volume e comentário do dia. Abrir um
  dia mostra os exercícios e registros dele e o volume por grupo.
- No Perfil sai o ícone duplicado do BulkLab à direita do nome/e-mail;
  fica só o logo no topo ao lado do título.

### US4.6 — Abas do Histórico: Treino e Máximas

Como usuário, quero o Histórico separado em duas abas: os dias
treinados de um lado e as máximas por exercício do outro.
(Pedido de Jonatas em 28/12/2026.)

- Aba **Histórico de Treino**: é a área como já era (US4.5), sem
  mudança além de virar aba.
- Aba **Histórico de Máximas**: lista só os exercícios com registro
  feito, ordenados pelo nome, com busca pelo nome. Cada linha mostra
  a maior máxima vigente entre as combinações (valor, data e
  combinação dela, cada combinação respeitando o próprio reset),
  quantas combinações de técnica existem, quantos registros e a data
  do último. Exercício sem registro feito não entra; registro sem
  métrica ou tudo antes dos resets entra como "Sem máxima vigente".
- Tocar num exercício abre a mesma tela do histórico dele (US4.1 a
  US4.3): gráfico, chips de combinação exata/Todas, máximas por
  combinação e reset — mesmo componente, sem lógica duplicada. A
  métrica segue a do Bloco 4 (carga, degrau da escada, reps do
  Cluster/peso corporal, segundos no tempo).
- A última aba aberta fica lembrada no aparelho.

## Decisões deste bloco

- Regras puras em `packages/core/src/history.ts` com cobertura total:
  o que conta como feito, ordenação do histórico, combinações exatas,
  métrica do ponto do gráfico (carga/escada/cluster/reps/segundos),
  máxima com reset e volume por grupo/dia/semana.
- Reset de máxima é o único dado novo: tabela
  `personal_record_resets` (dono, exercício, chave da combinação,
  instante do reset), RLS do dono e unicidade por
  dono+exercício+combinação — resetar de novo só atualiza o instante.
  A mutação entra na mesma fila offline das demais (upsert idempotente).
- Sem biblioteca de gráfico: SVG próprio, pontos tocáveis com alvo de
  toque maior que o ponto desenhado.
- O histórico lê o mesmo snapshot/cache do treino quando já está em
  memória e busca as tabelas quando abre direto (área Histórico), sem
  travar a tela se a rede falhar e houver cache.
- A lista da aba de Máximas é regra pura do core
  (`exerciseMaximumSummaries` em `history.ts`, cobertura total):
  ordenação pelo nome, contagens e a maior máxima vigente entre as
  combinações. A aba lembrada mora no aparelho
  (`bulklab-history-tab`), como a preferência das semanas.

## Ajustes de 29/12/2026

- **Catálogo sem histórico**: o detalhe do exercício no Catálogo não
  mostra mais combinações, máxima, reset nem gráfico. Catálogo é só
  catálogo (nome, grupo, vídeo, descrição e edição); histórico e
  máximas moram na área Histórico e na folha do treino.
- **Ponto selecionado integrado ao gráfico** (US4.2 acima) e **tocar
  no ícone da área atual volta ao topo** fechando dia/exercício
  abertos no Histórico (detalhe no bloco 3).

## Fora do escopo deste bloco

Migração dos dados reais e virada para produção (Bloco 5); editar ou
apagar registro a partir do histórico (o registro continua editável no
treino); exportar histórico.

## Validação

A preencher após o aval na homologação.

## Filtro de data e busca no Histórico de Treino (29/12/2026)

### US4.7 — Filtrar os dias treinados por período

Como usuário, quero ver só os dias de um período no Histórico de
Treino, combinando com a busca, para rever uma fase sem rolar tudo.

- Chips de período: Tudo (padrão), Hoje, 7 dias, 30 dias e
  Personalizado (De/Até, pontas incluídas). 7/30 dias incluem
  hoje. A data que vale é a real do registro mais recente do dia.
- Busca própria da aba (planilha, foco, exercício, comentário,
  data), sem acento nem caixa, combinando com o período com E
  lógico. Não vaza para a aba de Máximas, que mantém a busca dela.
- Com filtro ativo, a lista mostra só os dias visíveis e o resumo
  do topo vira **"Resumo do período"**: dias, volume e quebra por
  grupo só dos dias filtrados. Sem filtro, o topo continua o
  resumo da semana mais recente treinada. Dentro do dia aberto, a
  linha "Semana X" segue sendo a semana inteira, como contexto.
- Filtro sem resultado mostra mensagem e "Limpar filtros"; tocar
  no ícone do Histórico de novo também limpa busca e período.
- Regra pura no core: `resolveDateRange`/`isIsoDateInRange`
  (`audit.ts`, mesmo período da Auditoria) e
  `filterHistoryDaySummaries`/`historyPeriodSummary`
  (`history.ts`), cobertura total; tela em `History.tsx` com o
  `DateFilter` compartilhado (`ui.tsx`).

## Esforço e avaliação no histórico (30/12/2026)

- Registro com esforço percebido mostra "Esforço: [rosto] Puxado"
  (emoji no tamanho do texto) na lista de registros do exercício,
  no detalhe selecionado do gráfico e na linha do exercício dentro
  do dia; bi/tri-set aparece como "Esforço do conjunto".
- Dia avaliado mostra as estrelas na linha do Histórico de Treino
  e "Avaliação do treino" no detalhe do dia.
- Resumos ganham **avaliação média** (uma casa, só dias avaliados;
  sem nenhum, não mostra): semana mais recente e resumo do
  período no topo, linha da semana dentro do dia, celebração da
  semana e resumo da planilha concluída. Regra pura
  `averageRating` no core (`effort.ts`), somada em
  `historyWeekSummary`/`historyPeriodSummary`/
  `planCompletionSummary`.
