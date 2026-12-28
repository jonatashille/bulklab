# Bloco 4 — Histórico e máximas

Objetivo: enxergar a evolução de verdade — histórico por exercício entre
planilhas, gráfico pela combinação exata de técnicas realmente feitas,
carga máxima com reset, volume do dia/semana/grupo muscular e uma área
Histórico na navegação. Aprovado por Jonatas em 28/12/2026 para entregar
completo de uma vez e ajustar depois do teste no aparelho.

## User Stories

### US4.1 — Histórico por exercício

Como usuário, quero abrir um exercício no catálogo ou no treino e ver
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
- Tocar num ponto mostra o registro completo daquele dia.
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
  memória e busca as tabelas quando abre direto (catálogo/área), sem
  travar a tela se a rede falhar e houver cache.

## Fora do escopo deste bloco

Migração dos dados reais e virada para produção (Bloco 5); editar ou
apagar registro a partir do histórico (o registro continua editável no
treino); exportar histórico.

## Validação

A preencher após o aval na homologação.
