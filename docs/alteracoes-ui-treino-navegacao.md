# Alterações de interface: treino e navegação

Este documento descreve o que mudou no BulkLab em relação à versão anterior da branch padrão, tela por tela. A base é a revisão de interface do app. Os nomes de exercício das propostas visuais eram ilustrativos; a implementação usa os dados reais das planilhas, por exemplo a segunda da Boost PRO Ombro: Supino Reto, o bi-set Dumbell Press Inclinado (45º) + Crucifixo Inclinado, Crossover e os demais exercícios prescritos.

O que o app já fazia continua disponível: login por convite, planilhas, catálogo, execução, registro com técnicas, cronômetro, comentário do dia, aeróbico e alongamento, troca de dia, pular ou empurrar semana, tema e instalação do PWA. Não entraram funções de blocos futuros, como histórico com gráfico.

## Cores

A identidade verde permanece.

No tema escuro, o fundo continua `#0b0f0c` e o destaque `#b8f0cd`. O verde marca ação, dia atual, exercício da vez e o botão principal. A técnica deixou o triângulo amarelo e passou a uma etiqueta discreta, para não competir com o bege das semanas futuras (`#f5b544`) nem com o verde do dia ativo.

No tema claro, o verde do botão continua `#176b3a`. As bordas dos campos ficaram mais firmes: a borda geral passou de um verde claro para `#b7cbb9`, a borda forte para `#5f8668` e a borda do cartão para `#8aab90`. Os campos de reps e carga do registro usam `#4e7558`. O cronômetro ganhou fundo `#e4efe6` e sombra curta, para se separar da folha branca.

## Logo

O cabeçalho e o login não usam mais o quadrado preto com o símbolo dentro.

O hexágono e o haltere ficaram só em traço, na cor de destaque do tema, legíveis em tamanho pequeno. No cabeçalho, na coluna da tela larga e no login, o nome BulkLab fica ao lado do símbolo. No tema claro o mesmo desenho usa o verde escuro da interface.

Os ícones do PWA continuam os arquivos PNG já existentes. A mudança vale para a marca desenhada na interface.

## Login

O símbolo em traço e o nome ficam lado a lado, sem o quadrado preto. O texto de convite, o botão Entrar com Google e o seletor de tema continuam iguais. O seletor de tema segue sendo um ícone só, que cicla claro, escuro e sistema.

## Navegação

No celular, Treino, Planilhas e Catálogo ficam numa barra fixa na base. A área atual aparece em verde. Com a folha de registro aberta, a barra some para o cronômetro e o botão de concluir caberem na base.

Em tela larga, a partir de 900 px, a navegação vira uma coluna fixa à esquerda com a marca, Treino, Planilhas, Catálogo e Conta e tema. A barra inferior some. O conteúdo usa a largura disponível, sem a coluna estreita central de antes.

O botão de menu do cabeçalho continua. Ele abre conta, tema, Histórico · em breve, instalar o app quando o navegador oferece, e Sair. Na tela larga o mesmo painel abre por Conta e tema ou pelo botão do cabeçalho, porque o tema mora nesse painel.

## Planilhas

A planilha da execução ativa sobe para o primeiro lugar da lista, marcada com “em uso”, e ganha o atalho Ir ao treino. Se a consulta da execução demorar ou falhar, a lista abre mesmo assim, só sem essa marcação.

Nova planilha deixou de ser o botão principal acima da lista. Agora é um botão secundário, depois dos programas, para a leitura ficar na frente. Clonar, abrir o detalhe e montar rascunho continuam.

No detalhe do dia, um foco que só repetia o dia da planilha original, como “Terça-feira na planilha original”, deixa de aparecer. No lugar entra o foco muscular montado com os grupos dos exercícios daquele dia, sem repetir grupo. Se a planilha já traz um foco muscular de verdade, esse texto permanece.

## Catálogo

Busca, filtro por grupo muscular e detalhe com vídeo continuam iguais. A mudança é o caminho até a tela: barra inferior no celular e coluna fixa na tela larga. A largura da tela larga também vale para o catálogo.

## Treino: escolher e iniciar

Sem execução, a tela continua pedindo a planilha e a data de início. O cronômetro parado ficou mais baixo, então cobre menos o campo da data.

Com execução, a abertura continua caindo no treino do dia.

## Treino: dia aberto

O cabeçalho ficou curto.

- A linha de cima diz o nome da planilha e a semana, por exemplo “Boost PRO Ombro · Semana 1 de 8”.
- O título do dia é o dia do calendário em forma curta: Segunda, Terça, Sábado.
- Embaixo do título aparecem o foco muscular e a data. Na segunda da Boost PRO Ombro o foco antigo dizia “Terça-feira na planilha original”; agora o foco vem dos grupos dos exercícios, por exemplo peitoral, ombro e abdômen, conforme o catálogo.
- As abas dos dias da semana continuam.
- A grade de semanas começa recolhida. O botão Semanas abre o resumo, a grade e a legenda; Ocultar semanas recolhe de novo.
- O progresso do dia é uma linha, com a contagem de exercícios, séries e volume logo abaixo.
- As ações raras da execução ficam no menu ao lado do nome da planilha. As ações do dia ficam no menu ao lado do título do dia.

Cada exercício continua num cartão com número, nome, prescrição e, quando já houver registro, reps e cargas. O próximo exercício pendente ganha a marca Agora. A técnica aparece como etiqueta curta no cartão, sem o aviso amarelo.

O bi-set e o tri-set viram um cartão só. O cartão diz a regra do grupo, por exemplo “Bi-set · sem descanso entre os dois · 90s depois”, com os exercícios na ordem do treino. Na segunda da Boost PRO Ombro, Dumbell Press Inclinado (45º) e Crucifixo Inclinado ficam nesse único cartão. Crucifixo Inclinado não aparece de novo num cartão separado embaixo. Um toque abre o grupo inteiro. O menu de cada exercício, com pular e apagar registro, continua no cartão.

Comentário do dia, aeróbico e alongamento continuam no fim da lista. A área rolável do treino termina acima do cronômetro, no celular e na tela larga. Na abertura, a lista para no último cartão que cabe inteiro: o cronômetro não corta um cartão pela metade. Na segunda da Boost PRO Ombro, a abertura mostra o cartão inteiro do bi-set, com Dumbell Press Inclinado (45º) e Crucifixo Inclinado, e o cartão inteiro do Crossover, acima do cronômetro. O restante da lista rola e também para acima dele. Com o cronômetro na tela, as abas dos dias e o botão Semanas ficam na mesma linha.

## Registro

A folha ocupa a tela do celular. Na tela larga ela abre à direita, e a lista do dia permanece visível à esquerda.

No exercício simples, o título traz o nome, o grupo muscular e a prescrição. No grupo, o título é Bi-set ou Tri-set e o subtítulo junta os nomes.

A técnica fica numa etiqueta no topo da folha, uma vez só. Drop-set e rest-pause usam o texto curto, por exemplo “Drop-Set · 1 queda · sem pausa”. A descrição continua recolhida atrás da etiqueta. O triângulo amarelo não se repete em cada série.

Os campos nascem preenchidos e ainda não confirmados, em cinza:

- reps vêm da prescrição, quando o rótulo tem número claro. “12/8/8/6” preenche série a série. “10+10” preenche a série com 10 e a queda com 10. Faixa como “8-12” sugere o menor valor. “NO REPS”, “Falha” e cardio em minutos não sugerem número.
- carga vem da última vez daquele exercício com a mesma combinação de técnicas, quando existe registro anterior. O valor aparece em cinza, ainda não confirmado. Sem histórico, a carga fica vazia. As capturas desta revisão abriram uma execução nova, sem registro anterior de Dumbell Press Inclinado (45º) nem de Crucifixo Inclinado, então os campos de carga dessas telas ficaram vazios. Nenhum peso foi inventado para preencher a captura.
- tocar ou editar o campo confirma o valor e tira o cinza.
- Concluir grava o que está na folha, inclusive a sugestão que a pessoa deixou como estava.
- Salvar e fechar, no meio do exercício, grava só o que foi confirmado ou alterado. A sugestão intocada não vira registro em andamento, e ao reabrir os campos voltam a mostrar a sugestão em cinza.

A queda fica na linha de baixo, alinhada com reps e carga. O outro lado do unilateral continua embaixo de cada série, com o rótulo “Outro lado”. Entre séries continua a linha de descanso, com o texto quando a planilha pede essa dica.

Há um botão principal só: “Concluir” seguido do nome do exercício, ou “Concluir bi-set” / “Concluir tri-set”. Esse botão salva o grupo inteiro de uma vez. Fechar continua disponível como ação secundária. A pergunta ao fechar com campos alterados sem salvar continua. A folha de registro termina acima do cronômetro, no celular e na tela larga. No celular, a abertura do bi-set mostra a linha “passar direto para crucifixo inclinado” e o começo do segundo exercício, sem o cronômetro em cima. Na tela larga, a folha também termina acima do cronômetro. Rolar a folha alcança o segundo exercício e o botão Concluir bi-set, e os dois ficam acima do cronômetro.

No bi-set, entre um exercício e o outro aparece “passar direto para” e o nome do próximo. A mesma folha registra o par.

Escada, cluster, série extra, copiar série anterior, aquecimento, comentário e máxima, quando a planilha liga esses campos, continuam no registro.

## Cronômetro

Parado, o cronômetro ficou compacto. O relógio mostra o descanso prescrito do exercício atual, ou a pausa da técnica quando a folha aberta pede pausa. O atalho principal é esse tempo, em destaque. O play inicia o valor digitado ou, se o campo estiver vazio, o atalho principal.

30s, 60s e 90s continuam, sem repetir o tempo que já é o principal. O campo livre mostra a palavra “segundos” inteira no celular. No bi-set aberto, aparece também “0s entre” quando a planilha não pede descanso entre os dois, e o descanso de depois do par fica no atalho principal.

Com o tempo correndo, o relógio cresce. Ficam menos 15 segundos, pausa, mais 15 segundos e parar. A legenda diz o descanso da planilha. Apito, vibração e manter a tela acesa continuam.

No celular o cronômetro fica acima da barra inferior. Com a folha aberta, desce para a base. Na tela larga acompanha a largura do conteúdo e, com o registro aberto, fica junto da folha à direita. A lista e a folha reservam a altura atual do cronômetro, inclusive quando ele cresce com o tempo correndo ou quando a folha muda a posição dele. O cronômetro parado fica abaixo da lista e abaixo da folha, sem cobrir cartão, campo ou a linha de passagem do bi-set. Se o próximo cartão não cabe inteiro acima do cronômetro, a lista da abertura termina no cartão anterior, completo.

## O que ficou diferente da proposta

- A proposta colocava o cronômetro acima do botão de concluir. O pedido desta entrega pede o botão principal acima do cronômetro. O botão ficou no fim da folha, e o cronômetro continua fixo na base, abaixo dele quando a folha está rolada até o fim.
- Durante o descanso, a lista continua mostrando os exercícios. A proposta escondia tudo menos o próximo. Manter a lista deixa abrir outro exercício sem parar o tempo.
- “0s entre” aparece como texto, sem iniciar contagem, porque descanso zero não tem o que contar.
- Os cartões mantêm o menu de pular e apagar, que a proposta visual omitia, porque essas ações já existiam.
- O ícone do PWA não foi redesenhado; só a marca da interface.
- A lista do dia, durante o descanso, não troca o subtítulo para “Descanso em andamento”. O relógio grande já mostra que o tempo está correndo.

## Como conferir

Com as variáveis do Supabase em `apps/web/.env.local`:

```bash
npm install
npm run build -w @bulklab/core
npm run dev
```

O front sobe em `http://localhost:5173`. Entrar com a conta convidada, abrir Treino e registrar a segunda da planilha em uso, no celular e numa janela larga.

Testes:

```bash
npm test -w @bulklab/core
npm run build -w @bulklab/core
npm run build -w @bulklab/web
npm run test:e2e -w @bulklab/web
```

O teste de ponta a ponta usa o preview em `http://localhost:4173` e um Supabase simulado.
