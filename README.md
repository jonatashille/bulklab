# BulkLab

App de treino de musculação: catálogo de exercícios e técnicas, montador de
planilhas, registro de séries com técnicas avançadas, histórico e carga
máxima por combinação de técnicas. Funciona offline na academia e sincroniza
depois.

Projeto pessoal de aprendizado, sem fins comerciais. Acesso só por convite.

## Stack

- TypeScript em tudo
- Front: React + Vite (PWA instalável) no Cloudflare Pages
- Back: Hono em Cloudflare Workers
- Banco e autenticação: Supabase (Postgres + Auth + Row Level Security)
- Testes: Vitest (unitário/API) e Playwright (interface)
- Pipeline: GitHub Actions (testes a cada push, deploy por ambiente)

## Ambientes

- **Homologação**: validação de cada bloco antes de produção
- **Produção**: dados reais de treino

## Como o projeto é construído

Por blocos de funcionalidade, cada um com User Stories e Critérios de
aceitação escritos antes do código, testes automatizados junto e validação
na homologação antes do próximo bloco. Ver `docs/`.

## Estrutura (planejada)

```
apps/web/       front React + Vite (PWA)
apps/api/       back Hono (Cloudflare Workers)
packages/core/  regras de negócio compartilhadas e testadas
supabase/       migrações do banco
docs/           decisões, blocos, stories e critérios de aceitação
```

## Rodando localmente

```bash
npm install
npm run build -w @bulklab/core
npm test          # unitário (core, cobertura 100% das regras) + API
npm run build     # core + api + web
npm run dev       # front em http://localhost:5173
npm run test:e2e  # Playwright contra o preview (requer build antes)
```

Sem as variáveis do Supabase, a tela inicial mostra "Ambiente ainda não
configurado" e o botão de login fica desabilitado. Para login de verdade,
copie `.env.example` para `apps/web/.env.local` e preencha com a URL e a
chave anon do projeto Supabase do ambiente.

## Configuração para a homologação ir ao ar

Secrets no GitHub (Settings → Secrets and variables → Actions):

- `CLOUDFLARE_API_TOKEN` — token com permissão de Pages e Workers
- `CLOUDFLARE_ACCOUNT_ID`
- `VITE_SUPABASE_URL_HOMOLOG` e `VITE_SUPABASE_ANON_KEY_HOMOLOG`
- `VITE_SUPABASE_URL_PROD` e `VITE_SUPABASE_ANON_KEY_PROD` (produção)
- `SUPABASE_DB_URL_PROD` — connection string do banco de produção, só para o backup

Environments no GitHub (Settings → Environments): `homologacao` e
`producao`, com "Required reviewers" em `producao` para a aprovação manual.

No Supabase (cada ambiente):

1. Rodar a migração de `supabase/migrations/` (SQL Editor ou CLI).
2. Authentication → Providers → Google: ativar, com Client ID/Secret de um
   projeto no Google Cloud.
3. Authentication → URL Configuration: Site URL e Redirect URLs com o
   endereço do front do ambiente (e `http://localhost:5173` para dev).
4. Inserir o primeiro convite aprovado na tabela `invites` com o e-mail do dono.

Na Cloudflare: os projetos Pages `bulklab-homolog`/`bulklab` e os Workers
`bulklab-api-homolog`/`bulklab-api` são criados pelo primeiro deploy do
pipeline, desde que o token tenha permissão.

<!-- deploy homologacao: secrets configurados em 25/12/2026 -->

<!-- subdominio workers.dev registrado: bulklab -->

<!-- migracoes: secrets do supabase configurados -->

<!-- token supabase novo com api keys read -->

<!-- secret anon homologacao ajustado -->

## Instalar como app (PWA)

O BulkLab é um PWA instalável: abre em tela cheia, com ícone próprio,
e funciona offline depois do primeiro acesso (o registro sincroniza
quando a rede volta).

No Android com Chrome:

1. Abra o endereço do ambiente (ex.: https://bulklab-homolog.pages.dev)
   e entre com o Google.
2. Toque no menu ☰ do app e em **⬇ Instalar app**, se aparecer.
3. Se não aparecer, use o menu ⋮ do Chrome → **Instalar app** ou
   **Adicionar à tela inicial**.
4. Confirme: o ícone do BulkLab aparece na tela inicial e o app abre
   sem a barra do navegador.
