# Decisões de arquitetura

Registradas em 25/12/2026, antes do primeiro código.

## Objetivo

App na nuvem com custo zero. Um usuário no início; outras pessoas depois,
só por convite aprovado. Sem intenção de monetizar: aprendizado e registro
de treino mais dinâmico.

## Decisões

- **Repositório público** como portfólio. Pipeline do GitHub Actions faz
  testes e deploy; credenciais só no GitHub Secrets, nunca no código.
- **Infraestrutura em conta dedicada** do projeto (Cloudflare + Supabase),
  separada de contas pessoais.
- **Stack**: TypeScript; React + Vite (PWA) no Cloudflare Pages; Hono em
  Cloudflare Workers; Supabase Postgres + Auth + Row Level Security desde
  o primeiro dia, mesmo com um usuário só.
- **Login com Google**, acesso só por convite. Sem cadastro aberto.
- **Offline de verdade**: registrar séries sem internet e sincronizar
  depois, desenhado desde o início.
- **Produção e homologação separados**. Subdomínio gratuito por enquanto;
  domínio próprio quando abrir para outras pessoas.
- **Testes**: 100% das regras de negócio, Vitest + Playwright direto.
  Testes rodam local e no pipeline contra banco descartável e dados de
  teste apagados ao fim; nunca contra produção. Pipeline barra merge com
  teste vermelho.
- **Catálogo genérico**: exercícios e técnicas são universais da
  musculação, com vídeos públicos; entram como catálogo do sistema.
  **Programas de treino são por usuário**, privados; subir PDF de um
  programa é responsabilidade de cada usuário.
- **Cuidados do plano gratuito**: o banco pode pausar após uma semana de
  pouca atividade (o uso frequente cobre) e não há backup automático —
  backup próprio agendado faz parte do projeto.

## Estratégia

Paridade com o app atual por blocos de funcionalidade, cada bloco com
User Stories, Critérios de aceitação, testes junto e validação na
homologação antes do próximo:

0. Fundação
1. Catálogo
2. Planilhas e montador
3. Execução e registro (offline)
4. Histórico e máximas
5. Migração de dados e virada

## Marca em traço (28/12/2026)

- A marca do app é o hexágono com haltere **em traço**, sem o
  quadrado preto da marca antiga: verde escuro no tema claro, verde
  menta no escuro, acompanhando o tema (`apps/web/src/Logo.tsx`).
- O **ícone do PWA é a versão escura** da mesma marca: fundo escuro,
  traço verde menta, nos tamanhos any/maskable do manifest e no
  favicon. `assets/logo.png` e `apps/web/public/logo.png` são essa
  mesma versão; regenerar com `scripts/gerar-icones.py`.

## Convites no Perfil (28/12/2026)

- O dono convida pelo app: seção **Convites** dentro do Perfil, com
  campo de e-mail e botão Convidar. O convite nasce **aprovado** e a
  pessoa entra com o Google daquele e-mail. **Sem e-mail automático**:
  o dono avisa a pessoa e manda o endereço do app.
- Quem é o dono: tabela `app_admins`, sem e-mail pessoal no
  repositório. Na primeira aplicação da migração, o dono é o convite
  aprovado mais antigo; num banco novo (produção), o dono entra na
  mão uma única vez — convite aprovado + linha em `app_admins` pelo
  painel — e daí em diante convida pelo app.
- Segurança no banco, não só na tela: `app_admins` com RLS sem
  política (cliente não lê nem escreve direto) e gestão por RPCs
  `security definer` (`is_app_admin`, `list_invites`, `invite_user`,
  `revoke_invite`) que conferem o admin antes de qualquer leitura ou
  escrita. Convidado comum não vê a seção e, chamando a função,
  recebe erro sem enxergar linha alguma.
- Duplicado aprovado/pendente é barrado com mensagem clara; convite
  revogado convidado de novo é **reativado**. A lista mostra e-mail,
  status (aguardando entrar / já entrou / revogado), data do convite
  e o selo de dono.
- **Revogar** pede confirmação, bloqueia novos logins e **não apaga
  dado nenhum**: planilhas e registros da pessoa ficam guardados e
  voltam se ela for reconvidada. O dono não revoga a si mesmo nem
  outro admin pela tela.
- 28/12/2026 (noite): Convites saiu de dentro do Perfil e virou
  tela própria — no Perfil fica só a entrada "Convites" (só dono),
  formulário e registros moram na tela nova, com volta para o
  Perfil. Comportamento e segurança no banco inalterados.
- Nome no login Google: a tela/e-mail do Google mostra o domínio
  do projeto Supabase porque o retorno OAuth é o callback
  `*.supabase.co` e a marca do app OAuth ainda não foi verificada
  no Google. Site URL/nome do projeto no Supabase não mudam isso.
  Saídas: verificação de marca no Google (grátis, exige domínio
  próprio com homepage/privacidade/termos verificados), botão do
  Google com `signInWithIdToken` (grátis, mudança de código +
  origem autorizada no console) ou domínio customizado do
  Supabase (pago: Pro + add-on, quebra a regra de custo zero —
  não fazer sem decisão do dono).
