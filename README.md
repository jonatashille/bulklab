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
