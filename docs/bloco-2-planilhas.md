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
