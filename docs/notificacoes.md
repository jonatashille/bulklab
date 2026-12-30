# Notificações push

Desenho aprovado pelo dono em 30/12/2026. Primeira notificação: o
**treino do dia**. O push do gestor (aviso genérico ou específico
disparado pelo dono) fica para depois; a base — assinatura por
usuário/aparelho — já está pronta.

## O que o usuário vê

- **Perfil → Notificações** (tela própria, para todo usuário):
  interruptor do treino do dia, horário do aviso (padrão **6h**),
  fuso do aparelho e botão **Enviar notificação de teste**.
- A permissão do navegador só é pedida ao ativar, nunca ao abrir
  o app. Desativar desliga o aviso da conta e cancela a
  assinatura daquele aparelho.
- No horário escolhido chega o card: frase de motivação de
  esportista, militar ou pessoa relevante + foco do treino do
  dia ("Hoje é dia de Pernas"). Dia de descanso: frase pessoal
  de descanso, sem foco. **Sem planilha em uso, não manda nada.**
  Dia já concluído ou pulado também fica em silêncio — não cobra
  quem já resolveu o dia. Dia incompleto recebe o aviso.
- Na barra de status vai só o haltere dentro do hexágono, fundo
  transparente e monocromático (`icons/badge-96.png`, gerado por
  `scripts/gerar-icones.py`). Expandida, aparece o logo completo
  do BulkLab. Tocar abre o app direto no treino do dia
  (`/?treino=1`).
- Banco de frases pronto no sistema (`packages/core/src/notifications.ts`):
  181 frases de treino e 30 de descanso, nada buscado na internet
  na hora do envio. Sorteio sem repetir por usuário e por tipo:
  a frase usada sai da fila; acabando todas, embaralha um ciclo
  novo e recomeça.

## Como funciona

- **Web Push padrão** (VAPID ES256 + payload `aes128gcm`
  criptografado com as chaves da assinatura), implementado com
  WebCrypto no Worker (`apps/api/src/push.ts`), sem biblioteca de
  Node. O service worker recebe o push e trata o clique.
- **Assinatura por usuário/aparelho** em `push_subscriptions`,
  preferência em `notification_preferences`, fila de frases em
  `notification_phrase_state` e uma entrega por usuário/dia em
  `notification_deliveries` (é o que impede duplicar se o cron
  repetir). RLS do dono nas tabelas do usuário; fila, entregas e
  configuração do servidor sem grant para cliente.
- **Envio agendado no Worker** (cron de minuto em minuto,
  `apps/api/wrangler.toml`, custo zero): o banco decide quem está
  na janela de 30 minutos do horário dele no fuso dele
  (`push_due_notifications`), o Worker reivindica a entrega
  (`push_claim_delivery`, que também avança a fila de frases),
  envia para todos os aparelhos da pessoa e fecha a entrega
  (`push_finish_delivery`). Assinatura expirada/inválida
  (404/410) é apagada no envio. Falha em todos os aparelhos
  tenta de novo dentro da janela, até 3 vezes.
- As RPCs `push_*` do servidor exigem o segredo do cron; o banco
  guarda só o SHA-256 dele (`push_server_config`). O botão de
  teste chama `POST /push/test` na API com o token do usuário
  aprovado e envia só para os aparelhos dele, sem consumir a
  entrega do dia. `GET /push/public-key` entrega a chave pública
  VAPID para a tela assinar o aparelho.
- Ativar/desativar notificação entra na auditoria como evento
  normal em Acessos (`notifications_enabled`/`disabled`), gravado
  por trigger no banco.
- Assinatura que expira no serviço de push (404/410) ou feita
  com chave antiga não deixa a tela mentindo "ativado": ao abrir
  Notificações e antes do teste, a tela confere a assinatura
  contra a chave atual e refaz o registro; se o teste voltar
  expirado, ela assina outra vez neste aparelho e repete o
  envio uma vez, sozinha. Falha que sobra mostra o motivo em
  linguagem clara com o código do serviço (`pushFailureMessage`
  no core), nunca um "não consegui" genérico.
- `GET /push/self-check` responde só booleanos — segredo do
  Worker confere com o banco (`push_server_configured`) e par
  VAPID confere entre si — para diagnosticar o servidor sem
  expor segredo.
- Falhas de 30/12/2026, em sequência: primeiro a tela escondia
  o motivo; depois ela mostrou "código 403". Esse 403 era da
  nossa rota, não do serviço de push: o Worker consultava a
  tabela de convites com a chave anon, mas ela só tem grant para
  `authenticated` e a RLS lê o e-mail do JWT — a consulta voltava
  vazia e o acesso era negado para todo mundo, antes de qualquer
  envio. A consulta passou a ir com o token do usuário (vale
  também para o `/me`). Assinatura expirada (404/410) ou de
  chave VAPID divergente (401/403 do serviço) a tela recupera
  sozinha: assina outra vez com a chave atual e repete o teste.
  A recusa do serviço guarda o corpo do motivo, que vai para o
  log do Worker e para a mensagem da tela. O deploy de
  homologação roda um envio real controlado, uma única vez
  (`scripts/teste-push-real.py`, com marcador no banco), para
  provar que o serviço aceita a assinatura do dono.

## Segredos e deploy

- Nenhuma ação manual e nenhum segredo no repositório ou no
  chat: o pipeline deriva o par VAPID e o segredo do cron da
  senha do banco do ambiente (HMAC com separação de domínio,
  `scripts/configurar-push.py`), grava só o hash no banco e
  entrega os valores ao Wrangler como secret do Worker
  (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_CRON_SECRET`).
  A derivação é determinística: a chave pública não muda entre
  deploys e as assinaturas seguem válidas. Trocar a senha do
  banco troca as chaves — assinaturas antigas morrem e cada
  aparelho assina de novo ao abrir a tela de Notificações.
- Homologação configura no deploy normal. Produção configura
  quando os secrets do banco dela existirem
  (`SUPABASE_DB_PASSWORD_PROD`, `SUPABASE_PROJECT_REF_PROD` e, se a
  região não for São Paulo, `SUPABASE_POOLER_HOST_PROD`); sem
  eles, o cron de produção não faz nada e a tela avisa que as
  notificações ainda não estão configuradas no servidor.
- iPhone: push web só com o app instalado na tela inicial.
  Android/Chrome com o PWA instalado recebe igual a app nativo,
  inclusive com o app fechado.

## Testes

- Core: fila de frases sem repetir, janela de envio (inclusive
  virando a meia-noite), conteúdo por estado do dia e endereço
  da API — cobertura 100%.
- API: JWT VAPID verificado, payload aberto do outro lado como o
  aparelho faria, envio diário sem duplicar, botão de teste e
  limpeza de assinatura morta.
- Playwright: tela de Notificações com push simulado — ativar,
  horário, teste e desativar.

## Abertura pela notificação e foco no "Agora" (30/12/2026)

- Tocar na notificação abre o Treino do dia com uma **faixa no
  topo** trazendo o resumo e a frase daquela notificação
  (`notificationOpenUrl`/`parseNotificationBanner` no core; o
  service worker completa título/frase também para notificação
  enviada antes da faixa). A faixa fica abaixo do cabeçalho
  enquanto a tela rola até o card atual e é dispensável tocando
  nela ou no ✕. Abertura normal não mostra faixa, e os parâmetros
  são limpos da URL para recarregar não repetir a chegada.
- Chegar ao Treino — abrir o app, voltar de outra área ou tocar
  na notificação — seleciona o treino do dia e rola até o card
  **"Agora"** (`trainingFocusTarget` no core), respeitando
  `prefers-reduced-motion`. Voltar da folha depois de salvar ou
  concluir foca o próximo "Agora". Dia encerrado ou sem "Agora"
  fica no topo do dia. Navegação manual dentro do Treino,
  atualização de dados e fechar a folha sem salvar não puxam a
  tela; tocar de novo no ícone Treino continua voltando ao topo.
