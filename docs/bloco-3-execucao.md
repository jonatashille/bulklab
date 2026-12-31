# Bloco 3 — Execução e registro

Objetivo: treinar de verdade na nuvem — iniciar uma planilha, registrar
séries dia a dia com as técnicas, cronômetro de descanso e funcionamento
offline com sincronização posterior. Histórico/gráfico e a migração dos
dados reais são dos blocos seguintes; aqui a execução começa vazia.

## User Stories

### US3.1 — Iniciar, pausar e retomar uma planilha
Como usuário, quero iniciar uma planilha numa data e acompanhar a
execução separada da planilha modelo.
- Só uma execução ativa por vez: iniciar ou retomar outra pausa a atual.
- Datas planejadas nascem da data de início e dos dias da semana do
  treino; a data real de cada registro fica separada da planejada.
- Último dia encerrado conclui a execução; reabrir o último dia reativa
  (pausando outra ativa, com aviso antes).

### US3.2 — Semana e dia do treino
Como usuário, quero ver a semana aberta, o progresso do dia e encerrar
cada treino do meu jeito.
- Dias da semana aberta em ordem livre; a semana seguinte só libera
  registro quando a atual fecha — e aí libera mesmo antes da data.
- Trocar dias dentro da semana pede confirmação em modal mostrando
  quais dias serão trocados antes de aplicar.
- Pular a semana marca só os pendentes como pulados e fecha; empurrar
  move os pendentes 7 dias, mantendo o número da semana e atrasando as
  seguintes, sem marcar pulado.
- Dia encerra concluído, incompleto ou pulado, com comentário; pode
  reabrir e editar. Exercício pode ser pulado e retomado depois.
- Aeróbico/alongamento do dia (prescrito ou adicionado) é marcável
  como feito.
- Progresso do dia: exercícios registrados/total, séries, volume em kg
  e barra; cartões numerados com estado, marca do atual e carga máxima
  de referência pela combinação exata de técnicas.

### US3.3 — Registrar séries
Como usuário, quero registrar o que fiz, do jeito que fiz.
- Séries pré-preenchidas pela prescrição; adicionar/remover linha;
  copiar cargas da série anterior; sugestão da última vez mesmo de
  outra planilha, pela combinação exata de técnicas.
- Série prescrita não feita fica em branco e sai ao completar.
- Quedas vinculadas conforme a técnica: drop-set sem pausa diferenciado
  de rest-pause/1 Rest com a pausa mostrada; adicionar/remover queda.
- Outro lado por série (correção de 27/12/2026): cada série tem a
  sua linha "↳ Outro lado" logo abaixo, nascendo junto com a série
  quando configurado no exercício ou pelo padrão unilateral/alternado
  — sem botão "+ Outro lado". As quedas prescritas valem também no
  outro lado. Registro antigo, com um outro lado só embaixo de todas,
  é remapeado ao abrir: o n-ésimo outro lado vai para a n-ésima
  série e as demais ganham linha em branco; nada gravado some.
  Série extra e aquecimento seguem como botões configuráveis.
- Técnicas realmente feitas (máx. 3, só 1 estrutural), seguindo o
  registro e não só a prescrição; ⚠️ nas técnicas especiais, vídeo do
  exercício e da técnica acessíveis no registro.
- Peso corporal sem coluna de carga, métrica por repetições.
- Bi-set/tri-set registrados em grupo, identificando cada parte.
- Comentário no registro; apagar registro pede confirmação.

### US3.4 — Cronômetro de descanso
Como usuário, quero descansar sem travar no tempo da planilha.
- Livre, com atalhos da prescrição (dois tempos no bi/tri-set e
  mini-atalho da pausa da técnica) + 60/90/120 + tempo ajustável.
- Início manual, visível na tela do dia e no registro, contagem
  persistindo ao navegar; apito e vibração ao zerar, tela acordada
  durante o descanso quando a plataforma permite.

### US3.5 — Offline de verdade
Como usuário, quero registrar na academia sem rede e sincronizar depois.
- Catálogo, planilhas e execução ficam em cache no aparelho.
- Toda mutação entra numa fila persistida e sincroniza ao voltar a
  rede, com IDs gerados no cliente e upsert idempotente (não duplica).
- A tela mostra quando há itens aguardando sincronização.

## Decisões deste bloco

- Regras puras em `packages/core/src/execution.ts` com cobertura total:
  datas planejadas, semana aberta/bloqueio, pular/empurrar/trocar,
  volume, combinação exata de técnicas, séries iniciais/limpeza e fila
  offline.
- Banco garante: uma execução ativa por usuário (índice único parcial),
  RLS dono em todas as tabelas, no máximo 3 técnicas por registro.
  Ficam no cliente (documentado): bloqueio da semana seguinte, no
  máximo 1 técnica estrutural e transições de estado do dia — travar
  isso no banco quebraria a fila offline, que precisa aceitar a
  mutação e sincronizar depois.
- Offline mínimo real: cache local (localStorage) do último estado
  carregado + fila de mutações persistida com retry ao voltar a rede e
  a cada abertura. Limites honestos: o cache é do navegador/aparelho
  (limpar dados do site apaga fila não sincronizada), não há resolução
  de conflito entre aparelhos (última escrita vence) e o primeiro
  acesso ainda precisa de rede para login e carga inicial.
- Som do cronômetro no silencioso/tela bloqueada segue limite da
  plataforma web; apito e vibração funcionam com o app aberto.

## Fora do escopo deste bloco

Histórico com gráfico, reset de carga máxima (Bloco 4) e importação dos
registros reais já feitos (Bloco 5).

## Validação

A preencher após o aval na homologação.

## Ajustes de 26/12/2026 (validação no celular)

- Cronômetro de descanso fixo encostado na base da viewport
  (safe-area respeitada), sem conteúdo vazando por baixo; a lista
  ganha espaço no fim para o último item não ficar atrás dele.
- Botão direto de registrar (ícone) em cada card de exercício: um
  toque abre o registro; o menu ⋯ fica só com ações secundárias
  (pular exercício, apagar registro).
- Cards de exercício separados visualmente (borda, fundo e respiro);
  bi-set/tri-set junto dentro do mesmo card agrupado.
- Aviso sonoro do cronômetro: 1 apito faltando 5 segundos; ao zerar,
  2 apitos curtos + 1 mais longo, em volume alto. Os apitos são
  agendados no relógio do Web Audio já no toque de iniciar, o Wake
  Lock mantém a tela acordada durante o descanso (retomado se a tela
  voltar) e há vibração nos 5 segundos finais e ao zerar.
- Limite honesto no Android/Chrome: com a tela bloqueada manualmente
  ou o aparelho no silencioso/não perturbe, o navegador pode suspender
  o áudio e a vibração da página — PWA instalada melhora a chance
  (processo próprio e Wake Lock), mas não há garantia como num app
  nativo com alarme do sistema. Com a tela acesa e o app aberto, o
  padrão de apitos e a vibração funcionam.

## Tela de exercício clean (27/12/2026)

Pedido do Jonatas treinando: a tela de exercício estava poluída; a
configuração do que aparece é feita na montagem da planilha, para na
hora do exercício ser clean — "só registrar, marcar o tempo e próximo".

Decisões fechadas com ele, nesta ordem:

1. A configuração é **por exercício** (não da planilha inteira).
2. O padrão ao adicionar o exercício **depende da técnica** prescrita.
3. No treino aparece **só o que foi configurado**, sem botão de
   "mostrar tudo": "Se precisar alterar, tem que ir na planilha e
   editar o exercicio na planilha, nao no treino."

### Como ficou

- Configuração persistida por item prescrito
  (`plan_items.record_display`, jsonb), guardando só os desvios do
  padrão derivado. Clone e duplicação de dia/semana preservam.
  Planilha migrada somente leitura e execução já iniciada usam o
  padrão puro, sem quebrar registro existente nem a fila offline.
- Campos/botões configuráveis: quedas, outro lado, série extra,
  adicionar série, aquecimento, copiar série anterior, sugestão da
  última vez, editar técnicas feitas, comentário, vídeo do exercício,
  descrição da técnica, vídeo da técnica, carga máxima de referência
  e descanso sugerido entre séries. Sempre visíveis (essencial):
  séries com reps/carga, salvar, concluir e o cronômetro.
- Montador: seção recolhida "Tela do exercício (o que aparece no
  treino)" na edição do exercício, com um interruptor por campo,
  já refletindo o padrão da técnica; trocar a técnica atualiza o
  padrão dos campos não mexidos na mão.
- Registro (modal) e card do dia mostram só o configurado, inclusive
  por parte do bi/tri-set. Dado já gravado em campo escondido
  (comentário, outro lado, queda preenchida...) continua preservado
  ao salvar — esconder não apaga.
- Regra do padrão derivado (`packages/core/src/record-display.ts`):
  técnica estrutural com quedas (drop-set, rest-pause, 1 Rest...)
  mostra as quedas; qualquer técnica prescrita mostra o ⚠️ com a
  descrição; "Aquecer Antes" libera o aquecimento; exercício
  unilateral/alternado libera o outro lado; todo o resto nasce
  desligado.

## Tema claro, escuro e sistema (27/12/2026)

Pedido do Jonatas junto com a tela clean: opção de tema claro e
escuro no app, podendo escolher no app ou usar a do sistema.

- Seletor **Sistema / Claro / Escuro** no menu ☰ (e na tela de
  login), salvo no aparelho (`localStorage`).
- Em Sistema, segue `prefers-color-scheme` e reage na hora à troca
  do tema do aparelho. Escolha manual vence o sistema e sobrevive ao
  recarregar.
- Tema aplicado antes do primeiro paint (script no `index.html`),
  sem piscar o tema errado; `meta theme-color` acompanha o tema
  efetivo. O manifest do PWA mantém o fundo escuro da marca — é o
  limite do formato, que não aceita tema por esquema.
- Cores viraram variáveis CSS; o claro mantém a identidade verde
  (destaque verde escuro sobre fundo claro) com contraste legível em
  login, catálogo, planilhas, montador, treino, modal, cronômetro e
  menus.
- Regra pura em `packages/core/src/theme.ts`, com testes; cenário
  Playwright cobre os três modos, persistência, reação ao sistema e
  ausência de overflow nos dois temas.

## Ajustes da lista de 27/12/2026

Três ajustes anotados por Jonatas testando e implementados de uma vez:

1. **Aviso ao iniciar outra planilha**: com execução ativa, "Iniciar
   outra planilha" abre modal avisando que só é possível iniciar outra
   pausando a atual primeiro, com o nome da planilha ativa. Botões:
   "Pausar atual e escolher outra" (pausa e abre a escolha) e
   "Cancelar" (não pausa nada). Nada é pausado sem confirmação na
   tela; a regra de uma execução ativa continua.
2. **Configuração da tela do exercício em dois níveis** — ele mudou de
   ideia sobre o item 1 da tela clean acima e decidiu campo a campo:
   - **Por planilha** (`plans.record_display`, painel em
     "Configurações da planilha" no montador): vídeo do exercício,
     vídeo da técnica, descrição da técnica, comentário, carga máxima
     de referência, sugestão da última vez, descanso sugerido, copiar
     série anterior e série extra.
   - **Por exercício** (`plan_items.record_display`, na edição do
     exercício): editar técnicas feitas, quedas, outro lado e
     aquecimento.
   - **"Adicionar série" saiu** da configuração e da tela; fica só a
     série extra. Registro existente com série adicionada não quebra
     nem perde dado (a linha continua no registro).
   - Migração sem perda: campo de planilha já salvo no item pela
     configuração anterior continua valendo até a planilha configurar
     aquele campo (configuração explícita da planilha vence); o legado
     "adicionar série" ligado vira série extra. Padrões derivados da
     técnica e planilha migrada somente leitura no padrão puro, como
     antes. Clone preserva os dois níveis.
3. **Descrição da técnica recolhida**: o ⚠️ mostra nome e escopo com
   setinha; o texto da descrição só abre ao clicar (e fecha de novo),
   no card do dia e no modal de registro, respeitando a configuração
   de exibição. No card, tocar na setinha não abre o registro.

## Próxima lista de ajustes (27/12/2026)

Quatro ajustes anotados por Jonatas testando, implementados de uma vez:

1. **Tema num ícone só**: saiu o texto Sistema/Claro/Escuro do menu
   (e da tela de login). Um ícone só, mudando a cada toque, ciclando
   claro (sol) → escuro (lua) → sistema (sol e lua com barra no
   meio). Rótulo acessível diz o modo atual e o próximo. Persistência
   no aparelho e reação ao sistema mantidas; regra do ciclo em
   `packages/core/src/theme.ts` (`nextThemePreference`), com teste.
2. **Quedas prescritas × adicionar queda**: as quedas configuradas na
   prescrição da técnica (quantidade, pausa e escopo) sempre aparecem
   no registro. O interruptor por exercício virou "Adicionar queda no
   treino" e controla só o botão de adicionar (e remover) queda
   durante o registro; nasce desligado. A chave salva continua
   `drops`, então configuração já gravada não quebra: quem tinha
   ligado ganha o botão, quem tinha desligado fica só com as quedas
   prescritas.
3. **⚠️ nas séries**: a linha da série onde a técnica vale mostra o
   ⚠️, respeitando o escopo (exercício inteiro, uma série, só a
   última), no modal de registro e no resumo do card, conforme a
   configuração de descrição da técnica. Regra pura
   `techniqueAppliesToSet` em `packages/core/src/plans.ts`, com
   testes.
4. **Cronômetro com play/pausa**: saiu o texto "Iniciar tempo"; play
   ▶ em ícone inicia o tempo ajustável e pausa ⏸ ao lado
   pausa/retoma a contagem. Pausar cancela os apitos agendados e
   solta a tela; retomar reagenda os apitos dos 5s e do zero a partir
   do tempo restante. Atalhos, apitos e Wake Lock como antes.

## Lista seguinte de ajustes (27/12/2026 à tarde)

Quatro ajustes anotados por Jonatas testando, implementados de uma vez:

1. **Marca do exercício atual**: saiu o texto "atual" do card. O card
   do exercício atual (primeiro sem registro do dia pendente) fica com
   cor mais destacada e um ícone de halter discreto e monocromático
   ao lado do nome, combinando com os temas claro/escuro.
2. **Controles do cronômetro juntos embaixo**: play ▶, pausa ⏸ e stop
   ⏹ (quadrado) todos juntos na parte de baixo; o "Parar" em texto que
   ficava em cima saiu. Pausado, o ícone de pausa continua pausa, só
   destacado — tocar de novo retoma. Apitos, Wake Lock e
   comportamento com tela bloqueada como antes.
3. **⋯ e setinha fixos à direita**: título do dia ou nome do
   exercício longo quebra só o texto; o menu ⋯ e a setinha › ficam
   fixos no lado direito (vale para os cabeçalhos com menu em geral:
   planilha, semana, dia, exercício e modal).
4. **Descanso entre séries × entre lados**: entre um lado e o outro
   do unilateral, sem descanso e sem linha divisória (descanso entre
   lados só se um dia for explícito na prescrição — hoje não há essa
   configuração). Entre séries, o divisor é a linha com o texto
   embutido, só "descanso 60–90s" (sem "sugerido"), respeitando a
   configuração de exibição do descanso da planilha: desligada, fica
   só a linha. Regra pura `setDividerAfter` em
   `packages/core/src/execution.ts`, com testes.

## Lista de ajustes de 27/12/2026 à noite

Três ajustes anotados por Jonatas testando, implementados de uma vez:

1. **Cronômetro mais limpo**: saíram os textos "Descanso" e "início
   manual"; o relógio fica centralizado e maior, aproveitando o
   espaço. Atalhos e play/pausa/stop como antes.
2. **Copiar série anterior por série**: um botão só, embaixo da série
   completa (depois do outro lado), copiando a série anterior inteira
   — os dois lados e as quedas — em vez de um botão por linha.
   Respeita a configuração por planilha. Regra pura
   `copyPreviousSeries` em `packages/core/src/execution.ts`, com
   testes.
3. **Seletor de semanas em grade**: saiu o combo box. No Treino, texto
   "Você está na Semana X de N · faltam Y semanas · termina na semana
   de DD/MM a DD/MM", grade com todas as semanas numeradas e
   clicáveis, estado por cor (concluída com ✓, atual com contorno,
   futura planejada, futura sem planilha) e legenda embaixo, nas cores
   dos temas claro/escuro. Semana bloqueada continua clicável para
   ver; o registro segue bloqueado até a atual fechar. Ações da
   semana (pular/empurrar) continuam no ⋯ ao lado do resumo. No
   detalhe da planilha, a mesma grade (sem resumo nem legenda;
   semana sem dias aparece vazia), com adicionar/duplicar/remover
   semana no ⋯. Regra pura `weekSummary` em
   `packages/core/src/execution.ts`, com testes.

## Lista de ajustes de 27/12/2026, 21h

Nove ajustes anotados por Jonatas testando, implementados de uma vez:

1. **Cronômetro sem atalho do exercício**: saiu o botão com nome do
   exercício e tempo proposto; atalhos só 30/60/90 e o campo de
   segundos livre, parte de baixo centralizada.
2. **Salvar/fechar ≠ concluir registro**: registro ganha o estado
   `in_progress`. Salvar e fechar com série em branco mantém o
   registro em andamento, com as linhas em branco ao reabrir, sem
   contar no progresso nem avançar o exercício atual. Tudo
   preenchido + salvar + fechar conclui. Fechar com dado não salvo
   pergunta se quer salvar. "Concluir registro" salva e conclui de
   uma vez, limpando as linhas em branco. Regras puras
   `isRecordComplete`/`recordSaveStatus` no core, com testes.
3. **"Copiar série anterior" alinhado** à esquerda com o campo de
   reps, bem embaixo dos quadradinhos de preenchimento.
4. **Comentário do dia** sempre visível no fim da tela do treino,
   além do comentário por exercício.
5. **Dia conclui sozinho** ao concluir todos os exercícios, sem
   clicar em encerrar; o dia continua na tela e exercício extra
   depois disso só entra reabrindo o dia — nunca cai no dia seguinte
   sem perceber. Apagar registro de dia concluído reabre o dia.
   Regra pura `dayAutoCompletes` no core, com testes.
   (29/12/2026: o fechamento virou confirmação no modal de
   celebração — ver "Lista de 29/12/2026" no fim deste documento.)
6. **Editar descrição das técnicas** no catálogo, incluindo
   preencher as vazias (grant de coluna + RLS de convidado aprovado,
   como o vídeo).
7. **Registro em escada da Tensão Progressiva** (mock aprovado):
   degraus prescritos vêm montados e tocáveis para marcar até onde
   foi, reps parciais do próximo degrau, total calculado, botão
   "+ Degrau" para passar do prescrito; sem prescrição (NO REPS)
   nasce só com o degrau 1. Configuração no catálogo da técnica
   (`recordType: ladder`, segundos por degrau) e degraus prescritos
   por exercício na planilha. Métrica pelo degrau alcançado
   (`ladderMetric` no core).
8. **Cluster com parâmetros e leitura automática**: reps por bloco
   e descanso entre blocos por exercício na planilha; no registro,
   digita só o total e a leitura sai sozinha (15 com bloco de 3 =
   5 blocos de 3; 16 = 5 blocos + 1 onde quebrou). Regra pura
   `clusterReading` no core, com testes.
9. **Técnica que pede campo próprio mostra esse campo mesmo
   combinada**: No-Stop sempre com outro lado, drop-set/rest com as
   quedas conforme prescrito, escada e cluster idem. Derivação de
   todas as técnicas combinadas em `techniqueRecordFields` no core,
   com testes.

## Correções dos testes de 28/12/2026

Dois erros encontrados por Jonatas testando o deploy da lista das 21h:

1. **Cluster sem repetição**: a parte fixa ("blocos de 3 reps · 10s
   entre blocos") aparece uma vez só no topo do registro, junto do ⚠️
   da técnica. Embaixo de cada série/lado fica só a leitura curta
   ("= 3 blocos de 3 + 1"), e série em branco não mostra leitura
   nenhuma. Leitura curta em `clusterReading` (`shortLabel`), com
   testes.
2. **"Quer salvar antes de fechar?" é modal de verdade**: fechar com
   registro não salvo (botão Fechar, ✕, Esc ou tocar fora do editor)
   abre um modal sobre a tela — inclusive sobre o cronômetro — com
   "Salvar e fechar", "Fechar sem salvar" e "Cancelar". Cancelar (ou
   Esc/tocar fora da pergunta) volta ao registro sem fechar nada. Saiu
   a mensagem no rodapé que só trocava os botões e parecia não fazer
   nada ao tocar no ✕.
3. **Série extra herda a técnica**: a leitura do Cluster não aparecia
   na linha Extra (só nas séries prescritas e no outro lado dela).
   A extra é outra série feita do mesmo jeito: técnica do exercício
   inteiro ou da última série vale nela e no outro lado dela —
   leitura do Cluster, escada da Tensão Progressiva, quedas
   prescritas de drop-set/rest e ⚠️ no rótulo (inclusive no resumo
   do card). Técnica de uma série específica só vale na extra de
   mesmo número; aquecimento nunca. Regras puras
   `seriesNumberForRow` e `techniqueAppliesToRow` no core, com
   testes; a extra já nasce com as quedas que valem nela.
4. **Botão de copiar mais clean**: "Copiar série anterior" virou
   ícone de copiar (duas folhas, monocromático) + "Copiar anterior",
   mantendo o alinhamento à esquerda com o campo de reps. O nome
   acessível e o tooltip continuam "Copiar série anterior".

## Lote 1 da interface nova (28/12/2026)

Jonatas aprovou trazer, pouco a pouco, ideias do branch de interface
`ui-treino-navegacao`, sem desfazer decisões anteriores. Primeiro
lote, implementado no main:

1. **Navegação**: barra inferior no celular (Treino/Planilhas/
   Catálogo) e coluna fixa à esquerda em tela larga (≥900px), com
   marca e "Conta e tema". Em tela larga, a folha de registro abre
   à direita com a lista do dia visível. O cronômetro mora no App,
   fora das telas: trocar de área não desmonta o componente, então
   contagem e apitos agendados sobrevivem à troca.
2. **Cabeçalho do dia curto**: planilha · semana, dia em forma
   curta, foco + data e progresso em linha (contagem/séries/volume).
3. **Planilha em uso primeiro** na lista, marcada "em uso" com
   atalho "Ir ao treino". A consulta da execução ativa é separada e
   não trava a lista: se falhar, a lista abre sem a marcação (o
   cache do aparelho dá a marcação inicial). Regra pura
   `orderPlansActiveFirst` no core, com testes.
4. **Etiqueta curta da técnica com escopo**, uma vez só no topo do
   card/registro/detalhe (ex.: "Drop-Set · 1 queda · sem pausa · só
   a última série"), com a descrição recolhida atrás dela como
   antes. O ⚠️ continua no card, no topo e em cada série/extra/
   outro lado onde a técnica vale. Regra pura `techniqueTagLabel`
   no core, com testes.
5. **Cronômetro sem cobrir card nem campo**: lista e folha reservam
   a altura atual dele (`--timer-h`, medido no componente); compacto
   parado e maior correndo; acima da barra inferior no celular e,
   com a folha aberta, a barra some e ele desce para a base. Só
   30/60/90 + campo livre, sem atalho do descanso prescrito e sem
   ±15s; play/pausa/stop juntos embaixo, apitos como estavam.
6. **Foco do dia derivado dos grupos musculares** quando o foco da
   planilha só repete o dia ("Terça-feira na planilha original") ou
   está vazio; foco muscular de verdade permanece. Regra pura
   `dayFocusLabel` no core, com testes.
7. **Card atual com selo "Agora" + halter monocromático juntos**
   (decisão dele neste lote).
8. **Grade de semanas recolhível** atrás do botão "Semanas"
   (resumo, grade e legenda dentro), com a preferência salva no
   aparelho como o tema: deixou aberta, abre aberta no dia
   seguinte; recolhida, abre recolhida. Primeira vez nasce
   recolhida. Regras puras `parseWeeksOpenPreference`/
   `weeksOpenPreferenceValue` no core, com testes.

Fora deste lote, para discutir depois: campos pré-preenchidos em
cinza, atalho do descanso prescrito/±15s no cronômetro, Salvar
escondido (o botão Salvar continua visível), logo nova, descrição
da técnica fora do card e "Nova planilha" no fim da lista.

## Relógio de descanso novo (28/12/2026)

Jonatas especificou o relógio com mockup, substituindo decisões
anteriores (o item 1 da lista das 21h de 27/12 — só 30/60/90 +
campo livre, sem atalho do exercício — e o item 5 do lote 1):
o atalho do tempo prescrito volta, o campo de segundos livre sai
e o ±15s entra.

1. **Só na tela do exercício**: relógio sempre visível e fixo na
   parte inferior da folha de registro, mesmo rolando, sem cobrir
   campos de séries/reps/carga (a folha reserva `--timer-h`).
   Fora dela some — lista do dia, Planilhas, Catálogo e
   "Conta e tema". O componente continua montado no App: fechar a
   folha ou trocar de área esconde, mas não mata contagem nem
   apitos agendados; reabrir o exercício mostra o restante.
2. **Tempo da planilha carregado e selecionado**: faixa nasce no
   maior tempo (60–90s → 90s); só o mínimo preenchido vale como
   tempo único; bi/tri-set usa o descanso do conjunto. Ao lado de
   "Descanso", o tempo sugerido (ex.: "90 s") e o ícone ⓘ, que
   abre um box só com "Tempo da planilha". Sugerido fora dos
   botões fixos (ex.: 45s) entra como opção própria selecionada,
   sem arredondar a prescrição. Sem prescrição, nasce em 60s.
   Reabrir o mesmo exercício não desfaz seleção manual; abrir
   outro com a contagem correndo não interrompe o descanso — o
   tempo novo vale ao parar/zerar.
3. **Botões 30s/60s/90s/120s**, um só selecionado com destaque
   verde do padrão; selecionar outro atualiza o relógio (correndo,
   recomeça a contagem no novo tempo).
4. **MM:SS grande e legível**, barra de progresso verde diminuindo
   conforme o descanso passa.
5. **−15s/+15s** imediatamente à esquerda e à direita do relógio;
   o restante nunca fica negativo. Ajustar correndo reagenda os
   apitos para o novo fim; subtrair até zerar encerra com a
   sequência final.
6. **Play** inicia/retoma, **Pause** pausa mantendo o restante
   (ícone continua pause, destacado — tocar retoma), **Stop**
   interrompe e restaura o tempo selecionado.
7. **Apitos como estavam**: 1 faltando 5s; ao zerar, 2 curtos +
   1 longo em volume alto, parando sozinho. Mesma mecânica que
   funciona no aparelho: agendados no Web Audio ao iniciar,
   keep-alive silencioso e Wake Lock até depois do último apito.
8. **Sem menu hambúrguer**: "Conta e tema" fica na barra inferior
   (celular) e na coluna (tela larga) e abre como tela própria,
   sem relógio por cima — tema, instalar o PWA e Sair acessíveis.
   A gaveta lateral saiu.
9. Regras puras em `packages/core/src/rest-timer.ts`
   (`suggestedRestSeconds`, `adjustRemainingSeconds`,
   `restTimerProgress`, `formatRestClock`), cobertura 100%;
   Playwright cobre relógio novo, ⓘ, ±15s reagendando apitos,
   Conta e tema sem relógio e sem hambúrguer.

## Bolha flutuante, apitos estridentes e Perfil (28/12/2026)

Pedidos de Jonatas depois de validar o relógio novo no aparelho:

1. **Bolha flutuante do descanso**: fechar o exercício com o
   descanso correndo mostra uma bolha só com o tempo restante
   (MM:SS), arrastável para qualquer lugar dentro do app (fora do
   app o navegador não permite). Arrastar não volta ao exercício;
   tocar na bolha volta à tela do exercício com o tempo rolando,
   mesmo vindo de outra área. A posição onde ele deixar fica salva
   no aparelho (`bulklab-rest-bubble-position`, como tema/semanas)
   e nasce, na primeira vez, no canto inferior direito acima da
   barra inferior. Pausado com tempo restante também mostra a
   bolha ao fechar (vazada/tracejada, para distinguir); ao zerar
   ou parar, ela some. Regras puras `restBubbleVisible`,
   `clampRestBubblePosition`, `parseRestBubblePosition` e
   `restBubblePositionValue` no core.
2. **Apitos mais altos/estridentes**: Jonatas achou os antigos
   (seno de 660/880 Hz a 0,9) baixos na academia com música. Cada
   apito virou fundamental quadrada aguda — 1760 Hz no aviso dos
   5s, 2093 Hz no fim — com harmônicos em 2× e 3×, envelope no
   pico 1 e compressor do Web Audio segurando a soma dos
   harmônicos sem clipar a ponto de quebrar: é o máximo que a
   página entrega. Acima disso só o volume do aparelho, e no
   silencioso o sistema pode segurar o som — limite que a página
   não contorna. Padrão mantido (1 faltando 5s; 2 curtos + 1 longo
   ao zerar) e mesma mecânica: agendados ao iniciar/retomar/
   ajustar, keep-alive silencioso e Wake Lock até depois do
   último apito. Regras puras `restBeepPlan` e `REST_BEEP_PARTIALS`
   no core.
3. **"Conta e tema" virou "Perfil"** (substitui o nome do item 8
   do relógio novo): mesmo ícone do bonequinho e rótulo "Perfil"
   na barra inferior e na coluna em tela larga. A tela tem título
   "Perfil"; no topo, foto e nome/sobrenome da conta Google
   (Supabase Auth: `full_name`/`name`, `avatar_url`/`picture`,
   com reserva nos dados da identidade), e-mail embaixo e o logo
   do BulkLab à direita. Sem foto/nome utilizável — ou se a foto
   não carregar — ícone e nome BulkLab ficam como reserva. Tema,
   instalar app e Sair continuam na tela, sem relógio completo
   por cima (a bolha do descanso, pequena e arrastável, pode
   aparecer ali com o descanso correndo/pausado). Regra pura
   `profileIdentity` no core.
4. Testes: core com cobertura 100% mantida (bolha, plano de
   apitos e identidade do Perfil); Playwright cobre bolha ao
   fechar correndo/pausado, arrastar sem voltar, posição salva
   valendo depois de recarregar, tocar voltando ao exercício
   (inclusive de outra área), bolha sumindo ao parar/zerar,
   apitos agudos com harmônicos/compressor e Perfil com
   foto/nome do Google e com a reserva BulkLab.

## Bolha do descanso: 00:00 piscando e ✕ (28/12/2026)

Ajuste pedido por Jonatas no mesmo dia da bolha flutuante
(substitui o "ao zerar ou parar, ela some" do item 1 da seção
anterior):

1. **Ao zerar fora da tela do exercício, a bolha não fecha**: fica
   aberta mostrando 00:00 piscando verde/vermelho (ciclo de 1s;
   mais lento com `prefers-reduced-motion`), para ele ver que o
   descanso acabou mesmo fora da tela. Para de piscar e fecha ao
   tocar na bolha (volta ao exercício) ou ao fechar no ✕. Os
   apitos do fim continuam como estavam (1 faltando 5s; ao zerar,
   2 curtos + 1 longo estridentes).
2. **✕ ao lado da bolha** (botão redondo próprio, alvo separado):
   fecha só a bolha — a contagem continua rodando por trás e os
   apitos tocam no fim; reabrir o exercício mostra o relógio. O ✕
   não dispara o toque de voltar nem atrapalha o arrastar (arrastar
   continua sendo só pela bolha, posição salva como antes; o
   conjunto bolha + ✕ é o que fica inteiro dentro da tela).
3. **Casos de borda decididos**:
   - Zerou **dentro** da tela do exercício: sem bolha duplicada e
     sem piscando ao fechar depois — ele já viu o 00:00 no relógio
     completo.
   - Fechou no ✕ correndo, reabriu o exercício e fechou de novo: a
     bolha **volta a aparecer** (o ✕ vale para aquele episódio fora
     da tela; abrir o exercício desfaz o ✕ e também encerra um
     alerta piscando pendente).
   - Zerou com a bolha **escondida no ✕**: ela não ressuscita
     piscando — o ✕ foi escolha explícita de não ver a bolha. Os
     apitos avisam e, ao reabrir o exercício, o 00:00 está lá.
   - Parar o descanso ou começar outro limpa os sinais da bolha.
4. Regras puras no core (`packages/core/src/rest-timer.ts`):
   `restBubbleMode` (hidden/running/paused/finished) e
   `nextRestBubbleFlags` (transições: começou, parou, abriu/fechou
   a folha, zerou dentro/fora, ✕, toque), substituindo
   `restBubbleVisible`. Cobertura 100% mantida.
5. Playwright (`navigation.spec.ts`, com relógio falso para zerar
   fora da tela): ✕ escondendo sem voltar ao exercício, sem
   cancelar os apitos agendados e com a contagem continuando
   (15s → 10s escondida); bolha voltando ao fechar o exercício de
   novo; 00:00 piscando verde/vermelho sem fechar sozinha; toque
   voltando ao exercício e encerrando o alerta; ✕ encerrando o
   piscando; escondida ao zerar sem ressuscitar, com apitos
   agendados intactos; e zerar dentro da tela sem bolha ao fechar.

## Gestão só em Planilhas e causa da troca de planilha (28/12/2026)

Jonatas relatou que, mesmo depois de renomear a duplicada zerada,
continuava "bem doido": uma hora abria uma planilha, outra hora
outra. Diagnóstico no código — não era uma causa só:

1. **Cache decidia a abertura**: o Treino renderizava o snapshot do
   aparelho (inclusive qual execução estava ativa) antes de o
   servidor confirmar, e a área inicial do app também vinha do
   cache. Mudança feita em Planilhas não atualizava esse cache.
2. **Fila offline podia travar**: retomar a execução B enfileirava
   "B ativa" antes de "A pausada" conforme a ordem das execuções;
   o índice único do banco recusava, a fila parava no primeiro erro
   e o servidor ficava com A ativa enquanto o cache mostrava B.
3. **Gestão espalhada**: iniciar/pausar/retomar/abrir outra morava
   nos ⋯ do Treino, dava para iniciar modelo direto e clonar sempre
   com o mesmo nome "(cópia)" — origem das duplicadas.
4. **Cache/fila sem dono**: trocar de conta no aparelho podia abrir
   dados da conta anterior.

Correções:

- **Gestão só na área Planilhas**: iniciar (com data), pausar,
  retomar, reativar, trocar (modal "pausar a atual primeiro" lá),
  renomear, arquivar/desarquivar planilha e arquivar/excluir
  execução vazia. O Treino só mostra o treino da planilha em uso,
  com o nome no cabeçalho e sem ⋯ de gestão; sem ativa, manda para
  Planilhas. Execução que conclui na sessão continua na tela até
  sair dela.
- **Servidor é a fonte da verdade**: com rede, o Treino não renderiza
  execução do cache antes de confirmar; cache é só partida offline
  e só do dono. Planilhas atualiza o cache ao mudar a execução.
  Fila e cache são por dono; fila legada só migra para a mesma conta.
- **Fila ordenada**: pausa/conclusão/arquivo de execução sempre
  antes de ativar outra, no core (`orderSyncOps`); ao sincronizar
  uma ativação, pausa antes qualquer outra ativa no servidor.
  Escolha da ativa é determinística (`chooseActiveExecution`) mesmo
  se o cache tiver mais de uma.
- **Banco transacional**: `start_execution` e `set_execution_status`
  validam modelo/arquivada/dono e pausam a atual na mesma transação
  que ativa a nova; execução só nasce em planilha própria. Delete
  de planilha/execução com registros é bloqueado — arquiva, porque
  o histórico de cargas é do exercício, para sempre, entre
  planilhas; o registro guarda a planilha de origem como etiqueta.

## Lista de 29/12/2026 (antes do Bloco 5)

1. **Celebração de conclusão em três níveis** (mock aprovado):
   avisar e congratular ao fechar dia, semana e planilha, crescendo
   com o feito, sem ser bobo. Regra pura `celebrationLevel` no core
   (planilha > semana > dia, só na transição real de concluir; dia
   já encerrado, tudo pulado, massa de teste e só abrir a tela não
   celebram) e `setsReps` para as reps do dia (quedas, outro lado e
   extras dentro; aquecimento fora — mesma base do volume).
   - **Dia**: ao concluir o último exercício, os registros já estão
     salvos e sobe o modal "Treino concluído" (selo verde ✓,
     exercícios, séries, reps e volume). O modal é a confirmação:
     **Concluir treino** fecha o dia (tag verde ✓); **Continuar
     treinando** (ou tocar fora/Esc) mantém o dia aberto para extra
     ou aeróbico — concluir depois pelo menu do dia ou ao salvar de
     novo, nunca caindo no dia seguinte sem perceber. Salvar o
     último exercício dentro da folha não joga o modal por cima do
     editor: ele espera a folha fechar.
   - **Semana**: se o fechamento do dia fechou a semana, modal
     "Semana X concluída" com os dias (✓/⏭/◐), volume da semana,
     **Ver a Semana X+1** e **Continuar treinando** (reabre o dia).
     Vale também concluindo pelo menu do dia; pular semana/dia não
     comemora.
   - **Planilha**: se fechou a última semana, confete discreto na
     tela toda, por cima do modal também, selo, **Escolher a
     próxima planilha** e **Ver meu histórico**.
     `prefers-reduced-motion`: sem confete nem animação.
     Resumo com mais dados (29/12/2026, mock aprovado; regra pura
     `planCompletionSummary` no core, dos registros reais da
     execução): anel de porcentagem em SVG próprio (treinos
     concluídos sobre o total, ex.: 72/72 = 100%, 60/72 = 83%),
     "X/Y treinos", "X concluídos · Z pulados" (incompletos só se
     houver), período do primeiro ao último treino feito, semanas
     fechadas sobre o total, registros/séries/reps somados (reps
     com quedas, outro lado e extras, fora aquecimento), volume
     total levantado em kg (regra do Bloco 4) e novas máximas no
     caminho — quantas vezes um registro superou a marca anterior
     da mesma combinação exata dentro da execução, em ordem
     cronológica; a primeira marca de uma combinação estabelece a
     referência e não conta, empatar não conta. Números em pt-BR.
2. **Tocar no ícone da área atual volta ao topo**: barra inferior e
   coluna em tela larga (Treino, Planilhas, Catálogo, Histórico,
   Perfil). Já estando na área, fecha sub-telas (detalhe de
   planilha, exercício/dia no Histórico, detalhe no Catálogo,
   Convites volta ao Perfil) e rola ao início, suave ou direto com
   `prefers-reduced-motion`. No Treino, a folha de registro aberta
   passa pela pergunta de salvar antes de fechar.
3. **Ordem dos dias com troca (29/12/2026, print do Jonatas)**: a
   troca de dias muda qual treino cai em cada dia e a data
   planejada, não a posição do dia na fileira. Exibição sempre
   Domingo a Sexta nessa ordem, com o rótulo sendo o dia da semana
   da data planejada (regras puras `displayDayKey` e
   `sortExecutionDays` no core): segunda com o treino de terça
   aparece como "Seg", terça com o de segunda como "Ter" — a terça
   não vai na frente da segunda. Vale para fileira de dias,
   cabeçalho do dia, diálogo de troca, celebração da semana e
   Histórico (que só anota "treino de X" quando o registro foi
   feito em dia diferente do planejado). O `day_key` continua sendo
   a identidade do dia na planilha; só não é o rótulo exibido.
4. **Exercício extra ao fim do dia (29/12/2026)**: flag "Adicionar
   exercício ao dia" nas configurações da planilha, nascendo
   ligada. Botão "+ Adicionar exercício" no fim da lista do dia,
   busca no catálogo por nome/grupo, card extra com selo "extra" e
   registro aberto direto. Conta no progresso, volume, histórico,
   máxima e celebração como registro feito. Remover pelo menu do card, com
   confirmação se já tiver registro. Migração
   `20251229000005_exercicio_extra_dia.sql`.
5. **Técnica no exercício extra (29/12/2026)**: só o extra escolhe
   técnica na folha (campo Técnica recolhido, mostrando só a
   selecionada ou "nenhuma"; setinha abre busca e tags, até 3,
   1 estrutural,
   exercício inteiro); estrutura monta na hora como no prescrito
   (quedas, Cluster com parâmetros e leitura, escada, outro lado,
   ⚠️/etiqueta/vídeo/descrição), trocar preserva o digitado e avisa
   o que saiu. Escolha guardada na linha do extra e gravada na hora
   pela fila offline; registro salvo leva a mesma combinação para
   máxima/histórico/volume. Prescrito não muda. Migração
   `20251229000006_tecnica_exercicio_extra.sql`.

6. **Esforço percebido, avaliação do treino e dia somente leitura
   (30/12/2026, mocks aprovados)**: melhorar a conclusão do
   exercício e do dia com o que a proposta do treino dinâmico
   trouxe, antes de qualquer visão nova.
   - **Esforço percebido**: ao concluir o exercício pelos caminhos
     que já concluem (preencher tudo e salvar e fechar, Concluir
     registro, salvar individual e fechar, pular o último do
     conjunto), modal pede esforço de 1 a 5 — 1 Tranquilo (rosto
     de óculos de sol), 2 Leve, 3 Moderado, 4 Puxado, 5 Morte
     (olhos em X) — rostos monocromáticos no verde do app, botões
     grandes. Não é obrigatório: **Pular** conclui sem esforço e
     sem apagar comentário. O comentário do modal é o mesmo campo
     do exercício, trazido para complementar. Bi/tri-set: um
     esforço só, do conjunto, comentário por exercício (um campo
     por exercício, nome no rótulo), modal só quando o último do
     conjunto conclui. Último exercício do dia: esforço primeiro,
     modal do dia depois. Aparece no card concluído com o emoji
     no tamanho do texto no lugar do número (uma vez no card
     agrupado) e no histórico do exercício (conjunto como esforço
     do conjunto). Reabrir e concluir de novo volta preenchido;
     desfazer a conclusão limpa o esforço. Exercício extra segue
     o caminho simples. Gravado em
     `execution_records.perceived_effort` +
     `effort_group_key` (dia + grupo), para estatística contar o
     conjunto uma vez só (`countedEfforts` no core).
   - **Treino do dia concluído**: modal de verdade no centro,
     selo ✓ e resumo (exercícios, séries, reps, volume).
     **Avaliação do treino** acima do comentário: 5 estrelas
     grandes, padrão em branco, **obrigatória** — concluir sem
     avaliar não fecha, o modal balança, a caixa das estrelas
     destaca e a mensagem diz "Avalie o treino para concluir:
     toque em uma estrela." **Comentário do dia** é o último
     campo antes dos botões, puxando o existente e salvando no
     mesmo campo. Continuar treinando não exige avaliação e
     guarda o que já foi marcado/digitado no dia pendente, para o
     modal voltar do mesmo jeito. Vale também para "Encerrar
     concluído" pelo menu; pular/incompleto não pedem avaliação.
     Avaliação em `execution_days.rating`; aparece junto do
     concluído no dia, no Histórico de Treino e como média nos
     resumos de semana, período e planilha.
   - **Dia encerrado somente leitura**: concluído, pulado ou
     incompleto não aceita exercício extra (o extra não reabre
     mais o dia sozinho), comentário do dia vira texto, aeróbico
     sem marcar/desmarcar/adicionar, registro sem apagar.
     Qualquer mudança exige **Reabrir dia** no menu.
   - Migração aditiva `20251231000001_esforco_e_avaliacao.sql`
     (colunas anuláveis, RLS do dono já existente); regras puras
     em `packages/core/src/effort.ts` com cobertura total; e2e
     `effort-rating.spec.ts`.
