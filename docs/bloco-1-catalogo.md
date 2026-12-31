# Bloco 1 — Catálogo

Objetivo: o catálogo genérico de exercícios e técnicas dentro do app na
nuvem, igual para todos os usuários convidados, com busca, filtros e
vídeos. Nomes de exercícios e técnicas são universais na musculação; o
catálogo é do sistema, não de um usuário. Planilhas continuam por
usuário e chegam no Bloco 2.

## User Stories

### US1.1 — Navegar pelo catálogo
Como usuário convidado, quero ver os exercícios e as técnicas do
catálogo para conhecer o que existe antes de montar minha planilha.
- Após o login aprovado, o app mostra o catálogo com abas de exercícios
  e técnicas, com a contagem de cada um.
- Exercício mostra grupo muscular, subgrupo e modalidade; técnica mostra
  tipo de registro, descrição e parâmetros padrão.
- Item arquivado não aparece na lista.

### US1.2 — Buscar e filtrar
Como usuário, quero buscar por nome ou apelido e filtrar por grupo
muscular para achar um exercício rápido.
- A busca ignora maiúsculas e acentos e encontra pelo apelido.
- O filtro por grupo muscular combina com a busca.
- Sem resultado, a tela avisa em vez de ficar em branco.

### US1.3 — Vídeo de cada item
Como usuário, quero assistir ao vídeo do exercício ou da técnica para
conferir a execução.
- Item com vídeo mostra o vídeo embutido no detalhe.
- Item sem vídeo confiável mostra aviso claro de vídeo faltando.
- Item com vídeo ainda não conferido mostra selo de revisar.

### US1.4 — Adicionar ou trocar o vídeo
Como usuário convidado, quero adicionar a URL do vídeo que falta, ou
trocar um vídeo errado, para o catálogo melhorar com o uso.
- URL inválida ou que não é do YouTube é recusada com mensagem clara.
- Ao salvar um vídeo novo, o selo de faltando/revisar some.
- A edição vale só para as colunas de vídeo; nome, grupo e o restante do
  cadastro não são editáveis pelo cliente.

### US1.5 — Catálogo protegido
Como dono do projeto, quero que só convidados aprovados enxerguem o
catálogo, para o acesso continuar sendo só por convite.
- Sem sessão ou sem convite aprovado, nenhuma linha do catálogo é
  legível, mesmo chamando a API diretamente.
- As tabelas nascem com Row Level Security e grants mínimos.

## Decisões deste bloco

- O catálogo inicial entra como migração de seed idempotente: rodar de
  novo não duplica nem sobrescreve vídeos editados no app.
- Edição de vídeo liberada para qualquer usuário com convite aprovado,
  restrita por grant de coluna às colunas de vídeo. Cadastro novo,
  arquivar e mesclar ficam para o dono, por migração ou painel.
- Busca e filtro rodam no cliente sobre o catálogo inteiro carregado de
  uma vez; com centenas de itens, isso é instantâneo e simplifica o
  offline do Bloco 3.

## Fora do escopo deste bloco

Planilhas, montador, registro de treino e histórico — blocos seguintes.
Cadastro de exercício/técnica novo pelo app e revisão em lote dos vídeos
marcados.

## Validação

A preencher após o aval na homologação.

## Vídeos de três fontes (29/12/2026)

US1.3/US1.4 ampliadas a pedido do dono, após mock aprovado:

- Exercício e técnica têm vídeo em **YouTube, TikTok e Instagram
  (Reels)**, um link por fonte (`youtube_video_*`, `tiktok_video_*`,
  `instagram_video_*`); o vídeo antigo virou a fonte YouTube.
- Detalhe do catálogo: player embutido no topo, fontes preenchidas
  abaixo com ícone e nome, ativa destacada; fonte vazia não
  aparece. Shorts/TikTok/Reels verticais, vídeo normal do YouTube
  horizontal — a orientação vem do link.
- Edição com os três campos; link de um app no campo de outro é
  barrado com aviso. Apagar o link remove a fonte.
- Status geral: **sem vídeo** só com as três fontes vazias;
  **revisar vídeo** só quando toda fonte preenchida está marcada.
  A tag é da fonte: link novo/trocado entra conferido e limpa a
  tag daquela fonte; apagar a fonte marcada tira a tag junto.
- No treino, botão Vídeo no card e na folha (exercício e técnica):
  uma fonte toca direto, duas ou mais abrem "Assistir onde?".
- Player oficial embutido de cada fonte, com "Abrir no app" de
  reserva quando não toca embutido ou está offline.

## CRUD do catálogo e item global × pessoal (31/12/2026)

Pedido do dono treinando: cadastrar exercício e técnica novos pelo
app, podendo tornar global o que ele criar.

- **Criar/editar/excluir** exercício e técnica no Catálogo, com
  formulário celular primeiro: nome, grupo muscular (os 14 do
  catálogo, mais grupo existente ao editar item antigo), subgrupo e
  modalidade opcionais, descrição, apelidos separados por vírgula e
  vídeos nas três fontes com as regras de sempre. Técnica tem tipo
  de registro e parâmetros padrão opcionais (quedas/pausa, blocos do
  Cluster, degrau da escada, segurar no pico).
- **Visibilidade**: item criado pelo dono (admin) nasce pessoal ou
  **global**, pelo interruptor Global que só ele vê e opera — no
  formulário e no detalhe. Item criado por outro usuário nasce
  **pessoal**, visível só para ele (catálogo, montador, exercício
  extra e técnica do extra), sem opção de global; o banco força
  isso mesmo chamando a API direto. Seed continua global sem dono,
  editável por completo só pelo dono. Selo discreto `global`/
  `pessoal` só nos itens do próprio usuário (e, para o dono, nos de
  seed).
- **Desligar o global** de item em uso não quebra ninguém: some do
  catálogo e das buscas dos outros, mas prescrição e histórico de
  quem já usa continuam legíveis (leitura por referência no banco).
- **Nome duplicado** barrado com mensagem clara: nunca dois globais
  iguais nem dois pessoais iguais do mesmo dono; pessoal também não
  repete nome de global, para não duplicar na busca. Pessoal de
  outro usuário é invisível e pode repetir.
- **Excluir**: item nunca usado apaga de verdade; item em uso
  (prescrição, registro ou extra; técnica em prescrição) **arquiva**
  — some do catálogo e de todas as buscas, sem quebrar planilha nem
  histórico — e pode ser restaurado na seção Arquivados do
  Catálogo. Decisão é do banco (RPC), não da tela.
- **Segurança**: `owner_id` + `visibility` nas duas tabelas, RLS de
  leitura global-ou-dono-ou-referenciado, escrita só do dono (ou do
  dono do app em item de seed), global só admin por trigger/RPC
  conferindo `app_admins`. Vídeo/descrição de global continuam
  editáveis por convidado aprovado, como antes.
- **Auditoria**: criar/editar (normal), ligar/desligar global
  (atenção) e excluir/arquivar (crítico, em Exclusões), no filtro
  novo Catálogo da tela de Auditoria. Edição só de vídeo não entra.
