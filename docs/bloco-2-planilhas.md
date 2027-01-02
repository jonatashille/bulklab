# Bloco 2 — Planilhas e montador

Objetivo: as planilhas modelo (sem datas) dentro do app na nuvem,
privadas por usuário, com o montador para criar planilhas próprias.
Execução com datas, registro e cronômetro são do Bloco 3.

## User Stories

### US2.1 — Ver minhas planilhas
Como usuário convidado, quero ver só as minhas planilhas, com semanas e
dias, para navegar na prescrição.
- Lista mostra nome, semanas, dias e itens de cada planilha.
- Detalhe navega semana → dia → exercícios prescritos, com séries,
  repetições, descanso, variação, observação e ⚠️ nas técnicas.
- Bi-set/tri-set aparecem agrupados, com o descanso do conjunto.
- Vídeo do exercício acessível a partir do item prescrito.
- Programa indisponível aparece como indisponível, sem itens inventados.

### US2.2 — Planilha migrada somente leitura, clonável
Como dono das planilhas migradas, quero que elas não sejam editáveis,
mas possa cloná-las para adaptar.
- Somente leitura é garantida no banco (RLS), não só na tela.
- Clone nasce editável, completo: semanas, dias, itens, técnicas,
  agrupamentos e itens próprios de aeróbico/alongamento.

### US2.3 — Montar planilha própria
Como usuário, quero montar uma planilha do zero e ir ajustando.
- Criar com nome, número de semanas e dias da semana.
- Adicionar/remover/duplicar semana; adicionar/remover/duplicar dia
  (inclusive para outra semana).
- Dia montado com exercícios do catálogo (busca + filtro por grupo),
  séries, repetições em texto livre, descanso, ângulo/variação e
  observação.
- Técnicas de 0 a 3 por exercício, no máximo 1 estrutural, valendo para
  o exercício inteiro, uma série ou só a última, com parâmetros
  herdando o padrão do catálogo e ajustáveis.
- Bi-set/tri-set com descanso próprio após o conjunto.
- Aeróbico/alongamento prescrito como item próprio do dia.
- Rascunho salva a cada alteração; avisos de semana/dia vazio e
  exercício sem séries não bloqueiam o rascunho.

### US2.4 — Planilhas privadas
Como dono do projeto, quero que cada usuário enxergue só as próprias
planilhas, mesmo chamando a API diretamente.
- Tabelas com RLS dono = auth.uid() e grants mínimos.

## Decisões deste bloco

- Planilha modelo sem datas; o modelo de dados já separa prescrição de
  execução, que chega no Bloco 3. Sem botão de iniciar neste bloco.
- As 13 planilhas atuais entram como planilhas privadas do dono
  inicial por importação idempotente no primeiro acesso dele
  (`import_seed_plans`), sem a migração presumir o UUID dele. Para
  qualquer outro usuário a importação não faz nada; planilha de outro
  usuário nasce do montador ou de importação futura dele.
- Somente leitura no banco: políticas de escrita das tabelas filhas
  exigem planilha editável do dono; clone é função no banco que copia
  tudo de uma vez.
- Prescrição fiel à fonte: séries, repetições em texto livre, descanso
  mínimo/máximo, técnicas com escopo e parâmetros, agrupamentos e
  itens próprios. Contagens conferidas contra a fonte na entrega.

## Fora do escopo deste bloco

Execução, registro de séries, cronômetro, trocar dias da execução
(com modal de confirmação), histórico e máximas — blocos seguintes.

## Validação

A preencher após o aval na homologação.

## Gestão repensada (28/12/2026)

Decisão de Jonatas depois da confusão com duas planilhas de mesmo
nome ("uma hora abre uma, outra hora abre outra"):

- **Modelo × minha planilha** (`plans.kind`): planilha estrutural/
  migrada é **modelo** — abre para ver semanas, dias e exercícios,
  mas **não inicia execução direto**. Para treinar, a pessoa cria a
  própria a partir do modelo ("Criar minha planilha"), com nome
  próprio, e é essa que inicia e pode ser adaptada. Planilha do
  montador e cópia de planilha própria também nascem "minha".
- **Nome único**: nenhuma planilha da pessoa nasce com nome repetido
  de outra dela (comparação sem caixa/espaço sobrando; no cliente,
  também sem acento). O app sugere nome distinto — "Nome (minha)" a
  partir de modelo, "Nome (cópia)" ao duplicar, sufixo " 2", " 3"
  quando preciso — e barra nome igual ao criar, duplicar e renomear.
  O banco garante com índice único entre as planilhas próprias.
- **Lista separada**: "Minhas planilhas" (a em uso primeiro),
  "Modelos" e "Arquivadas" recolhidas. Arquivar planilha não apaga
  nada e exige pausar a execução em uso antes; planilha com execução
  não é excluída, só arquivada, para preservar o histórico.
- Clone copia também a configuração da tela do exercício
  (`record_display` da planilha e dos itens), que a função antiga
  perdia.

## Reparo e exclusão (28/12/2026, noite)

- **Planilha com registro nunca some**: depois da gestão repensada,
  a planilha com semanas registradas não aparecia acessível (só a
  zerada de nome parecido), embora o Histórico mostrasse os
  registros. Reparo no banco (migração
  `20251228000004_reparo_planilhas_com_registro.sql`): planilha com
  execução ativa/pausada/concluída ou registro é própria, editável
  e não arquivada; execução arquivada com registro volta a pausada
  se for o único caminho; ativa zerada com irmã pausada com registro
  (mesmo nome base) troca o "em uso" para a com registro; sem ativa,
  a pausada com mais registros volta a ser a em uso. Na tela, a
  seção da lista (`planListSection` no core) também nunca esconde
  planilha com treino em Modelos/Arquivadas.
- **Excluir planilha própria**: permitido mesmo com histórico, com
  confirmação do que some (planilha, prescrição e execuções da
  gestão) e do que fica (histórico de cargas, que é do exercício).
  A exclusão é invisível (`deleted_at` + execuções arquivadas):
  registros, dias e prescrição ficam preservados e ligados, e o
  Histórico continua mostrando de qual planilha cada registro veio.
  Modelo não exclui; planilha em uso exige pausar a execução antes.
- **Histórico, data real**: o dia da semana exibido é o da data real
  do registro (`weekdayLabel` no core, pelo calendário), e o dia da
  planilha aparece como informação separada ("dia da planilha:
  Segunda-feira") — treino de segunda feito no domingo exibe a data
  de domingo.

- **Causa confirmada pelo diagnóstico agregado** (antes/depois no
  pipeline, sem nome/id): havia uma única planilha própria com duas
  execuções — a pausada com 15 registros até a semana 8 e uma ativa
  zerada, que era a que o Treino abria; a "Adaptada 2" não existia
  como planilha. Reparo complementar
  (`20251228000006_reparo_execucao_em_uso.sql`): ativa zerada com
  pausada com registro na mesma planilha troca o "em uso" para a
  registrada, e modelo de seed sem registro volta a ser modelo.

## Modelo em branco e data do Histórico (28/12/2026, noite)

- **"Protocol Black" em branco que não apagava**: era o modelo de
  seed com uma execução pausada sem registro. A lista promovia
  qualquer execução pausada a "planilha com treino"
  (`planHasTraining` no core) e o modelo caía em "Minhas
  planilhas", mas modelo não exclui — clicava e ela ficava lá.
  Correção: pausada zerada não é treino (registro ou execução
  ativa/concluída é); migração
  `20251228000007_modelo_sem_treino.sql` arquiva execução não
  ativa zerada de modelo, sem apagar nada. Planilha própria vazia
  continua em Minhas e pode ser excluída.
- **Data do Histórico ainda lida como errada**: o título já era a
  data real com o dia certo ("27/12/2026 · Domingo"), mas o
  subtítulo "dia da planilha: Segunda-feira" logo abaixo lia como
  rótulo da data. Agora o dia da planilha só aparece quando difere
  do dia real, como "treino de Segunda-feira da planilha". E o PWA
  atualiza sozinho ao abrir/voltar (service worker sem cache HTTP,
  `updateViaCache: "none"`, recarrega uma vez quando a versão nova
  assume, `_headers` com no-cache para sw.js/index) — ninguém
  precisa limpar cache na mão para receber correção.

## Modelos pessoal × global (29/12/2026)

### US2.5 — Compartilhar modelo, se eu quiser
Como usuário, quero escolher por modelo se ele é pessoal ou global,
para compartilhar com amigos só o que eu decidir.
- Lista separada em "Minhas planilhas", "Meus modelos" (pessoais e
  globais meus, com selo) e "Modelos globais" (de outras pessoas,
  assinados "por <autor>").
- Criar modelo do zero no montador, pessoal por padrão, com
  interruptor "Modelo global".
- "Publicar como modelo" no ⋯ de uma planilha própria: copia só a
  prescrição, sem registros, com nome próprio e escolha
  global/pessoal.
- Dono edita o próprio modelo (exercícios, séries, técnicas) e
  liga/desliga o global na tela do modelo; quem já clonou não é
  afetado. Para quem clona, modelo de outra pessoa é somente
  leitura, garantido na RLS.
- Modelos de seed são globais do dono e editáveis por ele; em
  produção nova nascem globais no primeiro login dele.
- Nome único dentro do mesmo dono; entre usuários, modelo global
  pode repetir nome — a assinatura diferencia.

## Protocol Mass completo (01/01/2027)
O modelo que existia listado sem planilha foi preenchido com as
12 semanas (72 dias, 591 itens prescritos), no mesmo formato dos
demais modelos: dias deslocados como nos outros programas
(segunda da planilha original cai no domingo), exercícios casados
com o catálogo e 6 cadastros novos sem equivalente (Desenvolvimento,
Manguito Rotador Externo, Pullover Declinado, Remada Pronada,
Rosca 45º Inversa e Rosca Atrás da Cabeça). A migração é
idempotente: só preenche o modelo seed-13 ainda sem semanas e
atualiza o payload de seed para banco novo; execução, registros e
outros modelos não são tocados. Alguns itens trazem 4 técnicas ou
duas estruturais, como prescrito na origem; o editor segue com o
limite de 3 técnicas/1 estrutural ao editar um clone.
