# Bloco 0 — Fundação

Objetivo: o esqueleto de pé nos dois ambientes, com login por convite,
banco protegido por usuário, pipeline testando e publicando sozinho e
backup agendado. Nenhuma funcionalidade de treino ainda.

## User Stories

### US0.1 — Entrar com Google (só convidados)
Como usuário convidado, quero entrar com minha conta Google para acessar
o app sem criar senha nova.
- Quem foi convidado e aprovado entra e vê a tela inicial com seu nome.
- Quem não foi convidado não entra, mesmo com conta Google válida, e vê
  uma mensagem clara de acesso apenas por convite.
- A sessão persiste no aparelho; sair e entrar de novo funciona.

### US0.2 — Dados isolados por usuário
Como usuário, quero que meus dados sejam só meus, para nenhum outro
usuário enxergar ou alterar o que é meu.
- Toda tabela de dados do usuário nasce com Row Level Security ligado.
- Teste automatizado prova que o usuário A não lê nem altera linha do
  usuário B, mesmo chamando a API diretamente.

### US0.3 — Pipeline que testa e publica
Como dono do projeto, quero que cada push rode os testes e publique na
homologação, para validar sem processo manual.
- Push na branch principal roda unitários, API e interface; se algo
  falhar, nada é publicado.
- Com testes verdes, a homologação é atualizada automaticamente.
- Produção só recebe a versão após aprovação manual no pipeline.
- Nenhum segredo aparece no código ou nos logs do pipeline.

### US0.4 — App instalável
Como usuário, quero instalar o app na tela inicial do celular para abrir
como aplicativo, inclusive sem internet.
- O app é um PWA instalável com nome e ícone próprios.
- Aberto sem internet, mostra a tela inicial a partir do cache (os dados
  de treino offline chegam no Bloco 3).

### US0.5 — Backup agendado
Como dono do projeto, quero backup automático do banco de produção, para
não depender do plano gratuito.
- Backup roda em horário agendado e fica guardado fora do provedor do
  banco.
- Um teste de restauração em ambiente descartável prova que o backup
  abre e os dados voltam.

## Fora do escopo deste bloco

Catálogo, planilhas, registro de treino, histórico — blocos seguintes.
Domínio próprio e abertura para convidados além do dono.

## Validação em 25/12/2026

- Pipeline verde: testes, build, Playwright e deploy da homologação.
- Migrações aplicadas pelo deploy via pooler do Supabase (runners do
  GitHub não têm IPv6 para a conexão direta).
- Login com Google funcionando na homologação para convidado aprovado;
  sem convite, o app mostra a tela de acesso só por convite.
- Front: https://bulklab-homolog.pages.dev
- API: https://bulklab-api-homolog.bulklab.workers.dev/health
