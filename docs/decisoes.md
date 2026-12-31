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

## Botão oficial do Google no login (28/12/2026)

- O login principal é o **botão oficial do Google** (Google
  Identity Services) na página do app + `signInWithIdToken` no
  Supabase Auth: a escolha de conta acontece numa janelinha do
  Google dentro do app, **sem a tela de permissão com o domínio
  do projeto Supabase** que o fluxo por redirect mostrava.
- **Nonce** novo a cada tentativa, como o Supabase recomenda: o
  Google recebe o hash SHA-256 (hex) e o `signInWithIdToken`
  recebe o nonce cru para conferir com o ID token.
- O **redirect antigo continua como reserva**: se o script do
  Google não carregar (rede/bloqueador, com tempo limite), o
  botão "Entrar com Google" de antes assume; com o botão oficial
  na tela, a reserva fica discreta em "Problemas com o botão?
  Entrar de outro jeito". Convite, aprovação e revogação não
  mudam — quem decide continua sendo o banco, após a sessão.
- Client ID é **público** (vai no front) e vem da variável de
  build `VITE_GOOGLE_CLIENT_ID`. Homologação: cliente Web
  "BulkLab Supabase Homolog" no projeto Google do app, com
  **Authorized JavaScript origin
  `https://bulklab-homolog.pages.dev`** cadastrada e conferida
  em 28/12/2026; esse Client ID é o padrão de homologação/local
  no código (`resolveGoogleClientId` no core) e também vai
  explícito no build de homologação do CI. Origem recém-cadastrada
  no Google pode levar de 5 minutos a algumas horas para valer —
  erro de origem no primeiro teste é esperar e tentar de novo,
  entrando pela reserva enquanto isso.
- **Produção usa o cliente dela** — passo manual na virada:
  criar o cliente Web de produção no console do Google (ou
  reaproveitar com as duas origens), cadastrar a **origem de
  produção** em Authorized JavaScript origins e o callback do
  Supabase de produção em Authorized redirect URIs, conferir
  que esse Client ID é o configurado no provider Google do
  Supabase de produção (é a audiência que o `signInWithIdToken`
  valida) e guardar o Client ID no secret
  `VITE_GOOGLE_CLIENT_ID_PROD` do GitHub. Sem esse secret,
  produção não mostra o botão oficial e o login segue só por
  redirect — nunca usa o cliente da homologação.
- Isto **não** mostra "BulkLab" com logo na tela do Google:
  nome/logo seguem dependendo de domínio próprio + verificação
  de marca no Google, como registrado acima. O botão resolve o
  endereço estranho, não o nome bonito.

## Massa de teste na homologação (28/12/2026)

- A pedido do dono, a planilha própria "Protocol Black Adaptada" da
  **homologação** foi preenchida por migração
  (`20251228000009_massa_teste_homologacao.sql`) com massa de teste
  realista: 12 semanas completas (04/10 a 26/12/2026), todos os
  dias/exercícios com séries, reps, cargas, quedas, outro lado,
  escada, cluster e comentários, calibrada pela magnitude das cargas
  reais do painel pessoal e com progressão leve (platô/queda pontual).
  O primeiro dia traz o comentário-marcador "Massa de teste de
  homologação" e a execução ficou concluída.
- **Não é treino real.** Na migração final (Bloco 5) essa massa deve
  ser limpa/ignorada: os dados reais vêm do painel pessoal. A
  migração é no-op num banco sem essa planilha do admin (produção) e
  idempotente pelo comentário-marcador.

## Limpeza + ensaio de migração na homologação (29/12/2026)

- Pedido do dono: ambiente real ainda em homologação para validar nos
  treinos desta e da próxima semana, antes da virada definitiva.
- Migração `20251229000001_limpeza_e_migracao_ensaio.sql`: apaga
  todos os dados de treino do dono na homologação (massa de teste,
  planilhas próprias/clonadas, registros e resets de máxima),
  deixando só os modelos de seed e o catálogo; convites/admin e
  dados de outro usuário intactos. No-op em banco novo/produção e
  idempotente depois do ensaio.
- Clona o modelo Protocol Black como **"Protocol Black - Jonatas"**
  e copia os dados reais do painel pessoal: execução ativa desde
  20/12/2026, 72 dias (7 concluídos, 2 pulados com motivo, 63
  pendentes), 67 registros, 2 itens de aeróbico, troca de dias das
  semanas 1 e 2 como datas planejadas trocadas, comentários e
  exercícios extras como itens no fim do dia.
- O painel pessoal continua oficial até a virada; a homologação é
  ensaio de validação. Na virada, recopiar/conferir o que tiver
  sido registrado nos dois lados.

## Modelos pessoal × global (29/12/2026)

- **Decisão anterior revisada pelo dono**: programas/modelos deixam
  de ser obrigatoriamente privados. É uso pessoal e não comercial;
  ele escolhe por modelo o que compartilhar com amigos — alguns sim,
  outros não. Nada visível de origem externa continua valendo.
- Modelo tem visibilidade (`plans.visibility`): **pessoal** só o
  dono vê; **global** todo usuário convidado vê e clona, assinado
  **"por <nome da conta de quem criou>"** (`plans.author_name`,
  gravado pelo banco a partir da sessão, nunca texto livre).
  Planilha própria é sempre pessoal.
- Qualquer usuário cria modelo do zero no montador (pessoal por
  padrão, com a opção global), publica uma planilha própria como
  modelo (cópia só da prescrição, registro nenhum vai junto), edita
  o próprio modelo e liga/desliga o global quando quiser. Desligar
  ou excluir não toca em cópia já clonada; quem clona nunca edita o
  original. Nome de modelo global não precisa ser único entre
  usuários diferentes — a assinatura diferencia; dentro do mesmo
  dono, nome único como antes.
- **Modelos de seed viraram globais do dono** (migração
  `20251229000002_modelos_globais.sql`), editáveis por ele. Em
  produção nova, antes do primeiro login dele não há modelo de seed;
  no login, `import_seed_plans` cria os modelos já globais e dele.
  Admin (`app_admins`) continua sendo só para convites.
- Segurança no banco: RLS lê planilha própria ou modelo global vivo;
  escrita só do dono; clone/publicar/alternar/excluir por RPC que
  confere dono e visibilidade. Modelo pessoal de outra pessoa nunca
  aparece, nem chamando a API direto.

## Auditoria e filtros (29/12/2026)

- Desenho aprovado pelo dono após discussão e mock: responder
  "quem apagou/mudou isso" e acompanhar o uso dos amigos. **Só o
  dono/admin vê a auditoria** (inclusive o que os outros fizeram);
  usuário comum não vê nem a entrada no Perfil e, chamando a API,
  não enxerga linha alguma. **Série salva não entra** — já está no
  Histórico; só ações importantes.
- Eventos e criticidade: **normal** clonar planilha/modelo,
  iniciar/pausar/retomar execução, criar planilha/modelo, publicar
  modelo e editar modelo; **atenção** convidar, revogar convite,
  primeiro acesso e ligar/desligar modelo global; **crítico**
  excluir planilha, excluir modelo, apagar registro e reset de
  máxima. Filtros da tela: funcionalidade (Tudo, Acessos, Modelos,
  Planilhas, Exclusões — exclusão/reset moram em Exclusões),
  criticidade (todas / atenção e crítico / só crítico), data
  (Hoje, 7 dias, 30 dias, personalizado, Tudo), pessoa e busca por
  texto (nome de planilha/modelo/e-mail, sem acento nem caixa),
  combináveis, com paginação de 50 em 50 ("Carregar mais").
- Gravação **pelo banco**, não pela tela (migração
  `20251229000003_auditoria.sql`): tabela `audit_events` (quem com
  nome/e-mail da conta, ação, funcionalidade, criticidade, item
  afetado, antes/depois resumido em `details`, quando), triggers
  nas tabelas das operações e RPC de primeiro acesso. RLS só o dono
  lê; cliente não escreve direto (sem grant de escrita). Retenção
  longa, sem expiração. A frase legível ("Jonatas Hille ligou o
  global do modelo Protocol Black") é gerada no core
  (`packages/core/src/audit.ts`) a partir dos campos gravados,
  sempre do mesmo jeito; criticidade/funcionalidade por ação
  também são regra do core, espelhada na migração.
- **Editar modelo agrupado**: o montador salva a cada alteração,
  então edições do mesmo dono no mesmo modelo dentro de 10 minutos
  viram um evento só (contagem e última alteração nos detalhes,
  nome antigo preservado); a montagem logo após criar/publicar é
  absorvida pelo evento de criação/publicação. Clone/publicar/seed
  marcam contexto na transação para o insert nascer com a ação
  certa; seed é sistema e não vira ação da pessoa. Ação sem sessão
  (migração, painel, service role) não é auditada como pessoa.
- **Primeiro acesso**: tabela `user_first_access` + RPC
  `register_first_access` chamada pelo app após confirmar o
  convite aprovado; grava uma vez só. Quem já tinha conta e
  convite aprovado antes da auditoria foi marcado como já visto
  na migração, **sem evento retroativo** — a auditoria começa da
  migração para frente, e a tela vazia diz isso. Em produção nova
  é no-op até o dono entrar (o primeiro acesso dele é auditado).
- **Filtro de data também no Histórico de Treino** (mesmos
  períodos), combinando com a busca da aba (planilha, foco,
  exercício, comentário). Com filtro ativo, o resumo do topo vira
  "Resumo do período" só com os dias visíveis; sem filtro, segue
  o resumo da semana mais recente. Dentro do dia aberto, a linha
  da semana continua sendo a semana inteira, como contexto.

## Vídeos de três fontes (29/12/2026)

- Desenho aprovado pelo dono após mock das telas de Catálogo e dia
  do treino: cada exercício e técnica tem **três campos de vídeo —
  YouTube, TikTok e Instagram (Reels)**, um link por fonte. Os
  vídeos atuais caem no campo do YouTube. Edição com os três campos
  e ícone de cada fonte; link de um app no campo de outro é barrado
  com aviso dizendo a fonte certa.
- **Catálogo**: player embutido no topo e as fontes preenchidas
  logo abaixo; tocar numa fonte troca o player, com a ativa
  destacada. Fonte vazia não aparece como opção de assistir.
- **Dia do treino**: botão **Vídeo** no card do exercício e também
  dentro da folha de registro (pedido do dono no mesmo dia: só fora
  não bastava). Vídeo do exercício e da técnica nascem ligados no
  padrão da tela do exercício; desligar na planilha esconde o botão
  de dentro, e o desligamento explícito é respeitado. Mais de uma
  fonte preenchida abre o modal **"Assistir onde?"** com ícone e
  nome de cada app; uma só toca direto, sem modal. Assistir não
  fecha a folha nem perde o que já foi digitado.
- **Orientação pelo link**: Shorts do YouTube
  (`youtube.com/shorts/...`) toca vertical, vídeo normal
  horizontal, TikTok e Reels verticais. Formatos aceitos: watch,
  youtu.be, shorts, embed e live; `tiktok.com/@usuario/video/...`,
  `/video/...`, embed/player e links curtos (`vm.`/`vt.`/`/t/`,
  resolvidos pelo oEmbed oficial ao salvar quando dá; sem resolver,
  o botão de abrir no app é a reserva); `instagram.com/reel/...`,
  `/reels/...`, `/p/...` e `/tv/...`.
- **Player oficial embutido** de cada fonte dentro do app
  (YouTube embed, TikTok Embed Player, Instagram `/embed/`). Se não
  tocar embutido — privado, removido, incorporação desligada,
  script bloqueado ou offline — fica o botão discreto **"Abrir no
  YouTube/TikTok/Instagram"**, sem quebrar a tela.
- **Status**: faltando só quando as três fontes estão vazias;
  qualquer fonte preenchida resolve. **"Para revisar" é tag da
  fonte, não do item**: nasceu da busca em massa, o usuário não a
  cria; colar/trocar link entra conferido e limpa a tag daquela
  fonte; apagar a fonte marcada tira a tag junto. Item com uma
  fonte conferida e outra em revisão conta como resolvido, mantendo
  a marca na fonte pendente. Nenhum status atual piora.
- Migração `20251229000004_videos_tres_fontes.sql` idempotente:
  colunas por fonte em exercícios e técnicas, vídeo antigo
  migrado para o YouTube com status/nota preservados, grants de
  edição seguindo o padrão atual (convidado aprovado edita só as
  colunas de vídeo) e conferência embutida. As colunas antigas
  seguem espelhando o YouTube.

## Exercício extra ao fim do dia (29/12/2026)

- Pedido do dono durante o treino: no painel antigo dava para
  adicionar exercício adicional ao fim do dia, fora da prescrição;
  no app só havia série extra dentro do exercício. A opção virou
  flag nas **configurações da planilha** — "Adicionar exercício ao
  dia", na mesma tela dos campos por planilha — e **nasce ligada**,
  para a planilha dele enxergar a opção sem caçar configuração.
  Desligar esconde o botão, sem apagar extra já adicionado.
- No dia do treino, botão **"+ Adicionar exercício"** no fim da
  lista abre busca no catálogo (nome ou grupo muscular); escolher
  entra como card extra no fim do dia, com selo "extra", e abre
  direto o registro (3 séries, descanso 60–90s). Registro normal:
  séries/reps/carga, técnicas conforme a configuração, comentário,
  vídeo e descanso; histórico, máxima, volume, progresso e
  celebração contam o extra como registro feito.
- Dia já concluído recebe extra reabrindo (continuar treinando);
  execução concluída volta a ativa junto. Dia pulado/incompleto e
  semana bloqueada não recebem. Remover o extra pelo menu do card
  pede confirmação se já tiver registro; prescrito não se apaga
  por esse caminho.
- Banco: tabela `execution_extra_exercises` (dono, dia, exercício,
  posição) e `execution_records.extra_exercise_id` — registro
  aponta para o item prescrito OU para o extra, nunca os dois.
  O extra mora na execução, não na planilha: clonar, publicar
  modelo e outras execuções não enxergam, e a prescrição não muda.
  Offline entra na fila como o resto (apagar o extra tira o
  registro pendente dele da fila). Auditoria pelo banco: adicionar
  é normal em Planilhas, remover é crítico em Exclusões, sem
  duplicar o evento de apagar registro na cascata.

## Técnica no exercício extra (29/12/2026)

- Pedido do dono durante o treino, aprovado na hora: no exercício
  extra do dia, poder selecionar uma técnica — **só no extra**;
  exercício configurado/prescrito segue a planilha, sem campo novo.
- Na folha do extra, campo **Técnica** recolhido por padrão,
  mostrando só a(s) selecionada(s) ou "nenhuma"; a setinha
  (▸/▾) abre busca e lista de tags e recolhe de volta, para a
  grade de técnicas não poluir a tela (ajuste pedido pelo dono
  após o treino de 29/12/2026). Aberto, escolhe uma ou combina
  até 3, no máximo 1 estrutural, sempre no
  exercício inteiro (mesma regra da prescrição, `toggleExtraTechnique`
  no core; combinação inválida não aplica e avisa o motivo).
- A estrutura monta na hora igual ao prescrito
  (`applyTechniqueStructure` no core): Drop-Set/Rest-Pause/1 Rest
  com quedas e pausas padrão, Cluster com parâmetros ajustáveis
  (reps por bloco e descanso) e leitura, Tensão Progressiva com
  escada, No-Stop com outro lado por série; ⚠️ no card e nas
  séries, etiqueta, descrição e vídeo da técnica disponíveis.
- Trocar/tirar antes de concluir preserva o digitado: só sai
  estrutura em branco (queda/outro lado sem nada), com aviso do
  que saiu; queda/outro lado preenchidos ficam e a escada removida
  vira o total de reps na série.
- A escolha mora na linha do extra
  (`execution_extra_exercises.techniques`, migração
  `20251229000006_tecnica_exercicio_extra.sql`, com backfill do
  registro já feito) e grava na hora pela fila offline: fechar a
  folha sem salvar não perde a técnica e o card já mostra a
  combinação. Ao salvar, o registro guarda as mesmas técnicas —
  máxima, histórico, gráfico e volume seguem a combinação
  realmente feita. Auditoria sem evento novo (update do extra não
  audita; adicionar/remover seguem como antes).

## Incidente de sincronização do exercício extra (29/12/2026)

- Relato do dono às 21h07: treino de pernas da Semana 2 registrado
  e concluído, com exercício extra e técnica, e depois 2 exercícios
  faltando na tela, dia como se estivesse em andamento.
- Causa raiz: a migração do extra ensinou `audit_log` e o trigger a
  gravar `extra_exercise_added`/`extra_exercise_deleted`, mas a
  CHECK constraint de `audit_events.action` não ganhou essas ações.
  O trigger derrubava a transação do insert do extra; a operação
  travava na fila offline e tudo atrás dela (técnica, registro do
  extra, exercícios seguintes, conclusão do dia) não sincronizava.
  Ao recarregar, o servidor vencia e o não sincronizado sumia da
  tela, embora continuasse na fila do aparelho. As simulações em
  Postgres não pegaram porque rodam sem `auth.uid()` e aí a
  auditoria não grava.
- Correção (migração `20251229000007`): constraint aceita todas as
  ações do `audit_log`. A fila do aparelho drena sozinha na próxima
  abertura — não limpar dados do site nem redigitar o que falta
  antes disso, para não duplicar registro.
- Blindagem: recarregar aplica a fila pendente sobre os dados do
  servidor (`applySyncOps` no core), erro de sincronização aparece
  no aviso em vez de ficar silencioso, e voltar ao app tenta
  drenar a fila de novo.

## Notificações push — treino do dia (30/12/2026)

- Pedido do dono, desenho discutido e aprovado: primeira
  notificação é o **treino do dia**, com frase de motivação de
  esportista, militar ou pessoa relevante e o foco do dia.
  Seção **Notificações** no Perfil (tela própria, todo usuário),
  ativar/desativar e horário por usuário, padrão **6h**.
  **Sem planilha em uso, não manda nada**; dia de descanso manda
  frase pessoal de descanso; dia concluído ou pulado fica em
  silêncio; incompleto recebe o aviso.
- Banco de frases pronto no sistema (181 de treino, 30 de
  descanso), sorteio sem repetir por usuário: frase usada sai da
  fila e só volta quando o ciclo inteiro acabar e embaralhar de
  novo. Nada é buscado na internet na hora do envio.
- Ícone como ele pediu: na barra de status, só o haltere dentro
  do hexágono, fundo transparente e monocromático (badge);
  expandida, o logo completo do BulkLab. Tocar abre direto no
  treino do dia. Botão de teste na tela, para conferir no
  aparelho sem esperar o horário.
- Push do gestor (aviso genérico/específico disparado pelo dono)
  fica para depois; a base de assinaturas por usuário/aparelho
  já nasceu pronta. Permissão só é pedida ao ativar na tela;
  desativar cancela a assinatura daquele aparelho. Ativar e
  desativar entram na auditoria como evento normal.
- Técnica e segredos em `docs/notificacoes.md`: Web Push padrão
  com VAPID, cron no Worker a cada minuto, janela de 30 minutos
  no fuso de cada usuário, uma entrega por dia sem duplicar,
  assinatura expirada limpa no envio. Chaves derivadas pelo
  pipeline da senha do banco do ambiente e gravadas como secret
  do Worker; no banco, só o hash do segredo do cron. Nenhuma
  ação manual, nenhum segredo no repositório.

## Faixa da notificação e foco no "Agora" (30/12/2026)

- Pedido do dono depois de testar a notificação: ao abrir por
  ela, faixa na parte superior com a descrição resumida do treino
  e a frase daquela notificação, dispensável ao tocar/fechar;
  abertura normal sem faixa.
- Em todos os casos de chegada ao módulo Treino — abrir o app,
  trocar para a área, voltar de outra área e voltar da folha
  após salvar/concluir — focar o treino do dia e o card "Agora".
  Sem brigar com a pessoa: leitura/rolagem manual e atualização
  de dados não puxam a tela, fechar sem salvar volta ao mesmo
  ponto e dia encerrado/sem "Agora" fica no topo. Bolha do
  descanso e voltar ao topo pelo ícone da área seguem como eram.

## Fila presa por FK do extra (30/12/2026)

- Print do dono: 17 alterações aguardando sincronização, servidor
  recusando o registro do exercício extra por FK
  (`extra_exercise_id`). Causa: salvar o registro do extra
  re-enfileirava o extra (com a técnica) depois do registro — o
  upsert substituía o anterior e ia para o fim da fila — e o extra
  nunca tinha subido (no incidente de 29/12 ele foi recusado pela
  auditoria; corrigida a auditoria, a ordem continuava errada).
  Tudo atrás do registro ficou preso no aparelho, sem perda: a
  tela mostrava o estado local e o servidor, o anterior.
- Correção na raiz: a fila ordena pai antes do filho
  (execução → dia → extra → registro), inclusive fila antiga já
  persistida no aparelho, que drena sozinha ao atualizar/recarregar
  sem duplicar (ids gerados no cliente, upsert idempotente).
  Salvar o extra também enfileira o extra antes do registro.
- Operação recusada fica isolada: continua guardada no aparelho,
  as seguintes independentes sobem, e o aviso mostra o motivo
  legível, sem nome de constraint. Nada é descartado em silêncio.

## Conclusão do exercício e do dia (30/12/2026)

- Antes do treino dinâmico/passo a passo (mock discutido e
  guardado), melhorar o que já funciona: esforço percebido ao
  concluir exercício, avaliação obrigatória ao concluir o dia e
  dia encerrado somente leitura. Desenho e regras no Bloco 3,
  item 6 da lista de melhorias; histórico no Bloco 4.
- Ordem dos modais quando o último exercício conclui: esforço
  primeiro, modal do dia depois. Pular o esforço não apaga
  comentário nem esforço já gravado; continuar treinando guarda
  avaliação/comentário como rascunho no dia pendente.

## CRUD do catálogo: global só do dono (31/12/2026)

- Exercício e técnica novos nascem pelo Catálogo. O que o dono
  (admin) cria pode virar **global** pelo interruptor que só ele vê;
  o que outro usuário cria nasce **pessoal** e nunca global — o
  banco força, não é só a tela escondendo o interruptor.
- Seed segue global sem dono; edição completa dele é só do dono do
  app. Vídeo/descrição de global continuam editáveis por aprovado.
- Nome pessoal não repete nome de global (decisão para não duplicar
  na busca de quem criou); pessoal de outro usuário pode repetir.
- Excluir item em uso arquiva (some das buscas, histórico intacto,
  restaurável); sem uso, apaga. Desligar global em uso mantém
  prescrição/histórico legíveis para quem já usa.
- Detalhe no Bloco 1 (catálogo).
