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
