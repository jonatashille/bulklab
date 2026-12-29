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
