-- Limpeza da homologação + ensaio de migração (29/12/2026, pedido do
-- dono): apaga TODOS os dados de treino dele na homologação (massa de
-- teste, planilhas clonadas/próprias e registros), deixando só os
-- modelos de seed e o catálogo; clona o modelo Protocol Black como
-- "Protocol Black - Jonatas" e copia os dados reais do painel pessoal
-- (execução desde 20/12/2026, semanas 1-2 com troca de dias, dias
-- pulados com motivo, comentários, aeróbico e exercícios extras).
-- Ambiente real ainda em homologação para validar nos treinos; o
-- painel pessoal continua oficial até a virada definitiva.
--
-- Segurança/escopo:
-- - Só age para o dono admin (app_admins) e só se a massa de teste
--   ainda existir OU se a planilha do ensaio ainda não existir com
--   registros. Num banco novo (produção) não há admin com massa:
--   no-op. Reaplicar depois do ensaio não apaga nada de novo.
-- - Apaga só dados do dono admin: registros, dias, execuções,
--   planilhas próprias e resets de máxima. Modelos, catálogo,
--   convites, admins e dados de outro usuário ficam intactos.
-- - Conferências no fim abortam a migração se as contagens não
--   baterem com o painel (67 registros, 72 dias, 7 concluídos,
--   2 pulados, 2 itens de aeróbico).
do $$
declare
  v_owner uuid;
  v_model uuid;
  v_plan uuid;
  v_exec uuid;
  v_payload jsonb := $payload${"days":[[1,"dom","2026-12-20","completed",""],[1,"ter","2026-12-21","completed",""],[1,"seg","2026-12-22","completed",""],[1,"qua","2026-12-23","completed",""],[1,"sex","2026-12-24","completed",""],[1,"qui","2026-12-25","skipped","Academia fechada no Natal"],[2,"dom","2026-12-27","completed","Treino bom hoje. Se sentindo bem."],[2,"ter","2026-12-28","completed",""],[2,"seg","2026-12-29","pending",""],[2,"qua","2026-12-30","pending",""],[2,"sex","2026-12-31","pending",""],[2,"qui","2027-01-01","skipped","Academia fechada no Ano Novo"],[3,"dom","2027-01-03","pending",""],[3,"seg","2027-01-04","pending",""],[3,"ter","2027-01-05","pending",""],[3,"qua","2027-01-06","pending",""],[3,"qui","2027-01-07","pending",""],[3,"sex","2027-01-08","pending",""],[4,"dom","2027-01-10","pending",""],[4,"seg","2027-01-11","pending",""],[4,"ter","2027-01-12","pending",""],[4,"qua","2027-01-13","pending",""],[4,"qui","2027-01-14","pending",""],[4,"sex","2027-01-15","pending",""],[5,"dom","2027-01-17","pending",""],[5,"seg","2027-01-18","pending",""],[5,"ter","2027-01-19","pending",""],[5,"qua","2027-01-20","pending",""],[5,"qui","2027-01-21","pending",""],[5,"sex","2027-01-22","pending",""],[6,"dom","2027-01-24","pending",""],[6,"seg","2027-01-25","pending",""],[6,"ter","2027-01-26","pending",""],[6,"qua","2027-01-27","pending",""],[6,"qui","2027-01-28","pending",""],[6,"sex","2027-01-29","pending",""],[7,"dom","2027-01-31","pending",""],[7,"seg","2027-02-01","pending",""],[7,"ter","2027-02-02","pending",""],[7,"qua","2027-02-03","pending",""],[7,"qui","2027-02-04","pending",""],[7,"sex","2027-02-05","pending",""],[8,"dom","2027-02-07","pending",""],[8,"seg","2027-02-08","pending",""],[8,"ter","2027-02-09","pending",""],[8,"qua","2027-02-10","pending",""],[8,"qui","2027-02-11","pending",""],[8,"sex","2027-02-12","pending",""],[9,"dom","2027-02-14","pending",""],[9,"seg","2027-02-15","pending",""],[9,"ter","2027-02-16","pending",""],[9,"qua","2027-02-17","pending",""],[9,"qui","2027-02-18","pending",""],[9,"sex","2027-02-19","pending",""],[10,"dom","2027-02-21","pending",""],[10,"seg","2027-02-22","pending",""],[10,"ter","2027-02-23","pending",""],[10,"qua","2027-02-24","pending",""],[10,"qui","2027-02-25","pending",""],[10,"sex","2027-02-26","pending",""],[11,"dom","2027-02-28","pending",""],[11,"seg","2027-03-01","pending",""],[11,"ter","2027-03-02","pending",""],[11,"qua","2027-03-03","pending",""],[11,"qui","2027-03-04","pending",""],[11,"sex","2027-03-05","pending",""],[12,"dom","2027-03-07","pending",""],[12,"seg","2027-03-08","pending",""],[12,"ter","2027-03-09","pending",""],[12,"qua","2027-03-10","pending",""],[12,"qui","2027-03-11","pending",""],[12,"sex","2027-03-12","pending",""]],"records":[[1,"dom",1,91,"Tríceps Testa","2026-12-20",[],[{"kind":"normal","reps":15,"loadKg":50,"drops":[]},{"kind":"normal","reps":12,"loadKg":55,"drops":[]},{"kind":"normal","reps":12,"loadKg":55,"drops":[]}],""],[1,"dom",2,85,"Tríceps Francês","2026-12-20",[],[{"kind":"normal","reps":15,"loadKg":18,"drops":[]},{"kind":"normal","reps":15,"loadKg":20,"drops":[]},{"kind":"normal","reps":12,"loadKg":22,"drops":[]}],""],[1,"dom",4,54,"Pulley Frente com Triângulo","2026-12-20",[],[{"kind":"normal","reps":11,"loadKg":50,"drops":[]},{"kind":"normal","reps":13,"loadKg":50,"drops":[]},{"kind":"normal","reps":13,"loadKg":50,"drops":[]}],""],[1,"dom",0,88,"Tríceps Pulley","2026-12-20",["Drop-Set"],[{"kind":"normal","reps":15,"loadKg":60,"drops":[]},{"kind":"normal","reps":12,"loadKg":70,"drops":[{"reps":12,"loadKg":40,"pauseSec":0}]},{"kind":"normal","reps":10,"loadKg":70,"drops":[{"reps":12,"loadKg":45,"pauseSec":0}]}],""],[1,"dom",6,63,"Remada Máquina (Aberta/Pronada)","2026-12-20",[],[{"kind":"normal","reps":15,"loadKg":30,"drops":[]},{"kind":"normal","reps":15,"loadKg":40,"drops":[]},{"kind":"normal","reps":15,"loadKg":50,"drops":[]}],"Carga total; 15/20/25 kg por lado."],[1,"dom",7,22,"Deltoide Posterior Máquina","2026-12-20",["Drop-Set"],[{"kind":"normal","reps":14,"loadKg":30,"drops":[]},{"kind":"normal","reps":14,"loadKg":30,"drops":[]},{"kind":"normal","reps":13,"loadKg":30,"drops":[]},{"kind":"extra","reps":13,"loadKg":30,"drops":[]},{"kind":"extra","reps":12,"loadKg":30,"drops":[]}],"Drop-sets esquecidos; séries extras no fim."],[1,"dom",8,35,"Extensão Lombar","2026-12-20",[],[{"kind":"normal","reps":15,"loadKg":10,"drops":[]},{"kind":"normal","reps":12,"loadKg":15,"drops":[]},{"kind":"normal","reps":12,"loadKg":15,"drops":[]}],""],[1,"dom",5,56,"Remada Baixa com Triângulo","2026-12-20",[],[{"kind":"normal","reps":15,"loadKg":50,"drops":[]},{"kind":"normal","reps":15,"loadKg":60,"drops":[]},{"kind":"normal","reps":15,"loadKg":65,"drops":[]}],""],[1,"dom",3,52,"Pulley Frente","2026-12-20",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":55,"drops":[{"reps":12,"loadKg":35,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":50,"drops":[{"reps":12,"loadKg":35,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":50,"drops":[{"reps":12,"loadKg":35,"pauseSec":0}]}],""],[1,"ter",0,67,"Rosca Direta","2026-12-21",["Drop-Set"],[{"kind":"normal","reps":14,"loadKg":26,"drops":[{"reps":14,"loadKg":14,"pauseSec":0}]},{"kind":"normal","reps":14,"loadKg":26,"drops":[{"reps":15,"loadKg":14,"pauseSec":0}]},{"kind":"normal","reps":15,"loadKg":26,"drops":[{"reps":15,"loadKg":14,"pauseSec":0}]}],""],[1,"ter",1,71,"Rosca Scott","2026-12-21",[],[{"kind":"normal","reps":12,"loadKg":25,"drops":[]},{"kind":"normal","reps":12,"loadKg":25,"drops":[]},{"kind":"normal","reps":12,"loadKg":25,"drops":[]}],"Na máquina"],[1,"ter",2,69,"Rosca 45°","2026-12-21",[],[{"kind":"normal","reps":10,"loadKg":14,"drops":[]},{"kind":"normal","reps":11,"loadKg":14,"drops":[]},{"kind":"normal","reps":10,"loadKg":14,"drops":[]}],"Halteres peso de cada um"],[1,"ter",3,81,"Supino Reto","2026-12-21",[],[{"kind":"normal","reps":15,"loadKg":25,"drops":[]},{"kind":"normal","reps":12,"loadKg":27.5,"drops":[]},{"kind":"normal","reps":10,"loadKg":27.5,"drops":[]}],"Articulado, peso de cada lado"],[1,"ter",4,79,"Dumbell Press Inclinado (30°)","2026-12-21",[],[{"kind":"normal","reps":12,"loadKg":20,"drops":[]},{"kind":"normal","reps":15,"loadKg":20,"drops":[]},{"kind":"normal","reps":12,"loadKg":22.5,"drops":[]}],"Articulado, peso de cada lado"],[1,"ter",5,17,"Crossover","2026-12-21",["Contração de Pico"],[{"kind":"normal","reps":10,"loadKg":25,"drops":[]},{"kind":"normal","reps":10,"loadKg":25,"drops":[]},{"kind":"normal","reps":10,"loadKg":25,"drops":[]}],"Peso de cada lado. Polia. Contração de 3s"],[1,"ter",6,24,"Desenvolvimento Frente","2026-12-21",[],[{"kind":"normal","reps":15,"loadKg":28,"drops":[]},{"kind":"normal","reps":15,"loadKg":28,"drops":[]},{"kind":"normal","reps":15,"loadKg":28,"drops":[]}],"Peso total barra + anilhas"],[1,"ter",7,31,"Elevação Lateral","2026-12-21",[],[{"kind":"normal","reps":15,"loadKg":20,"drops":[]},{"kind":"normal","reps":15,"loadKg":25,"drops":[]},{"kind":"normal","reps":15,"loadKg":30,"drops":[]},{"kind":"extra","reps":15,"loadKg":35,"drops":[]},{"kind":"extra","reps":15,"loadKg":40,"drops":[]}],"Máquina da CHL"],[1,"ter",8,4,"Abs Máquina","2026-12-21",["Contração de Pico"],[{"kind":"normal","reps":20,"loadKg":null,"drops":[]},{"kind":"normal","reps":20,"loadKg":null,"drops":[]},{"kind":"normal","reps":25,"loadKg":null,"drops":[]}],"Feito na paralela"],[1,"ter",91,292,"Crucifixo Inverso na Máquina","2026-12-21",[],[{"kind":"normal","reps":12,"loadKg":90,"drops":[]},{"kind":"normal","reps":15,"loadKg":100,"drops":[]},{"kind":"normal","reps":15,"loadKg":100,"drops":[]}],"Exercício extra do treino de segunda, adicionado por Jonatas."],[1,"seg",0,42,"Mesa Flexora","2026-12-22",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":35,"drops":[{"reps":12,"loadKg":20,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":35,"drops":[{"reps":12,"loadKg":20,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":35,"drops":[{"reps":12,"loadKg":20,"pauseSec":0}]}],""],[1,"seg",1,16,"Cadeira Flexora","2026-12-22",[],[{"kind":"normal","reps":15,"loadKg":55,"drops":[]},{"kind":"normal","reps":12,"loadKg":65,"drops":[]},{"kind":"normal","reps":15,"loadKg":65,"drops":[]}],""],[1,"seg",2,36,"Flexora Unilateral em Pé","2026-12-22",[],[{"kind":"normal","reps":12,"loadKg":10,"drops":[]},{"kind":"normal","reps":12,"loadKg":10,"drops":[]},{"kind":"normal","reps":12,"loadKg":10,"drops":[]}],"Peso unilateral."],[1,"seg",3,9,"Agachamento Livre","2026-12-22",[],[{"kind":"normal","reps":12,"loadKg":20,"drops":[]},{"kind":"normal","reps":12,"loadKg":20,"drops":[]},{"kind":"normal","reps":15,"loadKg":20,"drops":[]}],"20kg de cada lado no Smith. Amplitude máxima, agachamento até embaixo."],[1,"seg",4,39,"Leg Press","2026-12-22",[],[{"kind":"normal","reps":15,"loadKg":60,"drops":[]},{"kind":"normal","reps":15,"loadKg":65,"drops":[]},{"kind":"normal","reps":15,"loadKg":70,"drops":[]}],"Peso de cada lado, somar os 2 para total. Contar mais o peso do leg press sem pesos."],[1,"seg",5,14,"Cadeira Extensora","2026-12-22",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":45,"drops":[{"reps":12,"loadKg":25,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":45,"drops":[{"reps":12,"loadKg":25,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":45,"drops":[{"reps":12,"loadKg":25,"pauseSec":0}]}],""],[1,"seg",8,46,"Panturrilha Em Pé","2026-12-22",["Contração de Pico"],[{"kind":"normal","reps":15,"loadKg":10,"drops":[]},{"kind":"normal","reps":15,"loadKg":12.5,"drops":[]},{"kind":"normal","reps":15,"loadKg":15,"drops":[]}],"Peso de cada lado. Fazer x2. Contração de 3s"],[1,"seg",6,12,"Cadeira Abdutora","2026-12-22",[],[{"kind":"normal","reps":15,"loadKg":45,"drops":[]},{"kind":"normal","reps":20,"loadKg":45,"drops":[]},{"kind":"normal","reps":20,"loadKg":45,"drops":[]}],""],[1,"seg",7,44,"Panturrilha Sentado","2026-12-22",["Contração de Pico"],[{"kind":"normal","reps":20,"loadKg":20,"drops":[]},{"kind":"normal","reps":20,"loadKg":40,"drops":[]},{"kind":"normal","reps":15,"loadKg":50,"drops":[]}],"Primeira série muito leve. Peso total marcado."],[1,"qua",0,90,"Tríceps Pulley com Corda","2026-12-23",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":40,"drops":[]},{"kind":"normal","reps":12,"loadKg":40,"drops":[]},{"kind":"normal","reps":10,"loadKg":40,"drops":[]}],"Contração de 3s"],[1,"qua",1,92,"Tríceps Testa Unilateral","2026-12-23",["No-Stop"],[{"kind":"normal","reps":10,"loadKg":20,"drops":[]},{"kind":"other_side","reps":10,"loadKg":20,"drops":[]},{"kind":"normal","reps":8,"loadKg":20,"drops":[]},{"kind":"other_side","reps":8,"loadKg":20,"drops":[]},{"kind":"normal","reps":9,"loadKg":15,"drops":[]},{"kind":"other_side","reps":9,"loadKg":15,"drops":[]}],""],[1,"qua",2,86,"Tríceps Francês Unilateral","2026-12-23",["No-Stop"],[{"kind":"normal","reps":10,"loadKg":8,"drops":[]},{"kind":"other_side","reps":10,"loadKg":8,"drops":[]},{"kind":"normal","reps":10,"loadKg":10,"drops":[]},{"kind":"other_side","reps":10,"loadKg":10,"drops":[]},{"kind":"normal","reps":10,"loadKg":10,"drops":[]},{"kind":"other_side","reps":10,"loadKg":10,"drops":[]},{"kind":"normal","reps":8,"loadKg":10,"drops":[]},{"kind":"other_side","reps":8,"loadKg":10,"drops":[]}],""],[1,"qua",3,60,"Remada Pronada na Polia Baixa","2026-12-23",[],[{"kind":"normal","reps":15,"loadKg":80,"drops":[]},{"kind":"normal","reps":15,"loadKg":90,"drops":[]},{"kind":"normal","reps":15,"loadKg":100,"drops":[]}],""],[1,"qua",4,56,"Remada Baixa com Triângulo","2026-12-23",[],[{"kind":"normal","reps":12,"loadKg":70,"drops":[]},{"kind":"normal","reps":12,"loadKg":70,"drops":[]},{"kind":"normal","reps":11,"loadKg":70,"drops":[]}],"Não fiz a contração de pico. Não percebi que tinha que fazer. Vou alterar o painel pra ficar visível."],[1,"qua",6,52,"Pulley Frente","2026-12-23",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":60,"drops":[{"reps":12,"loadKg":40,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":60,"drops":[{"reps":12,"loadKg":40,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":60,"drops":[{"reps":12,"loadKg":40,"pauseSec":0}]}],"Barra aberta Puxador Anatômico"],[1,"qua",5,63,"Remada Máquina (Aberta/Pronada)","2026-12-23",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":40,"drops":[]},{"kind":"normal","reps":12,"loadKg":40,"drops":[]},{"kind":"normal","reps":12,"loadKg":40,"drops":[]}],"20 de cada lado na articulada."],[1,"qua",7,18,"Crucifixo Inverso","2026-12-23",["Contração de Pico"],[{"kind":"normal","reps":10,"loadKg":10,"drops":[]},{"kind":"normal","reps":15,"loadKg":5,"drops":[]},{"kind":"normal","reps":12,"loadKg":5,"drops":[]}],"Feito na polia. Peso de cada lado."],[1,"qua",8,35,"Extensão Lombar","2026-12-23",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":5,"drops":[]},{"kind":"normal","reps":12,"loadKg":5,"drops":[]},{"kind":"normal","reps":12,"loadKg":5,"drops":[]}],""],[1,"qua",91,663,"Tríceps Pulley com Barra V","2026-12-23",[],[{"kind":"normal","reps":15,"loadKg":60,"drops":[]},{"kind":"normal","reps":14,"loadKg":65,"drops":[]},{"kind":"normal","reps":9,"loadKg":70,"drops":[]}],"Exercício extra do treino de quarta, sem técnica, informado por Jonatas no chat."],[1,"sex",0,64,"Rosca Alternada","2026-12-24",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":18,"drops":[]},{"kind":"normal","reps":12,"loadKg":18,"drops":[]},{"kind":"normal","reps":10,"loadKg":18,"drops":[]}],"Contando cada lado.esqueci de fazer o drop"],[1,"sex",1,73,"Rosca Spider","2026-12-24",["Contração de Pico"],[{"kind":"normal","reps":15,"loadKg":7.5,"drops":[]},{"kind":"normal","reps":12,"loadKg":7.5,"drops":[]},{"kind":"normal","reps":10,"loadKg":7.5,"drops":[]}],"7.5kg de cada lado + peso barra W. Não fiz contração de pico."],[1,"sex",2,69,"Rosca 45°","2026-12-24",["1 Rest"],[{"kind":"normal","reps":12,"loadKg":14,"drops":[{"reps":12,"loadKg":8,"pauseSec":15}]},{"kind":"normal","reps":12,"loadKg":14,"drops":[{"reps":12,"loadKg":8,"pauseSec":15}]},{"kind":"normal","reps":10,"loadKg":14,"drops":[{"reps":12,"loadKg":8,"pauseSec":15}]}],""],[1,"sex",3,79,"Dumbell Press Inclinado (30°)","2026-12-24",["1 Rest"],[{"kind":"normal","reps":12,"loadKg":26,"drops":[{"reps":12,"loadKg":16,"pauseSec":15}]},{"kind":"normal","reps":10,"loadKg":26,"drops":[{"reps":10,"loadKg":16,"pauseSec":15}]},{"kind":"normal","reps":9,"loadKg":26,"drops":[{"reps":9,"loadKg":16,"pauseSec":15}]}],"Peso por Halter."],[1,"sex",4,82,"Dumbell Press","2026-12-24",["1 Rest"],[{"kind":"normal","reps":10,"loadKg":28,"drops":[{"reps":10,"loadKg":18,"pauseSec":15}]},{"kind":"normal","reps":9,"loadKg":28,"drops":[{"reps":9,"loadKg":18,"pauseSec":15}]},{"kind":"normal","reps":9,"loadKg":28,"drops":[{"reps":9,"loadKg":18,"pauseSec":15}]}],""],[1,"sex",5,20,"Crucifixo Máquina","2026-12-24",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":73,"drops":[]},{"kind":"normal","reps":10,"loadKg":79,"drops":[]},{"kind":"normal","reps":10,"loadKg":79,"drops":[]}],"Máquina Voador - Fly"],[1,"sex",6,25,"Desenvolvimento com Dumbells","2026-12-24",["1 Rest"],[{"kind":"normal","reps":12,"loadKg":18,"drops":[{"reps":10,"loadKg":12,"pauseSec":15}]},{"kind":"normal","reps":11,"loadKg":18,"drops":[{"reps":8,"loadKg":12,"pauseSec":15}]},{"kind":"normal","reps":9,"loadKg":18,"drops":[{"reps":7,"loadKg":12,"pauseSec":15}]}],""],[1,"sex",7,34,"Elevação Lateral Unilateral no Cabo","2026-12-24",["Contração de Pico"],[{"kind":"normal","reps":10,"loadKg":4.5,"drops":[]},{"kind":"normal","reps":8,"loadKg":4.5,"drops":[]},{"kind":"normal","reps":8,"loadKg":2.3,"drops":[]}],""],[1,"sex",8,49,"Prancha Ventral","2026-12-24",[],[{"kind":"normal","reps":80,"loadKg":0,"drops":[]},{"kind":"normal","reps":80,"loadKg":0,"drops":[]},{"kind":"normal","reps":60,"loadKg":null,"drops":[]}],"Valor em segundos."],[2,"dom",0,88,"Tríceps Pulley","2026-12-27",["Cluster"],[{"kind":"normal","reps":21,"loadKg":36,"drops":[]}],""],[2,"dom",1,94,"Tríceps Testa com Corda","2026-12-27",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":22.5,"drops":[]},{"kind":"normal","reps":11,"loadKg":22.5,"drops":[]},{"kind":"normal","reps":10,"loadKg":22.5,"drops":[]}],""],[2,"dom",2,86,"Tríceps Francês Unilateral","2026-12-27",["No-Stop"],[{"kind":"normal","reps":8,"loadKg":12,"drops":[]},{"kind":"other_side","reps":8,"loadKg":12,"drops":[]},{"kind":"normal","reps":8,"loadKg":10,"drops":[]},{"kind":"other_side","reps":8,"loadKg":10,"drops":[]},{"kind":"normal","reps":7,"loadKg":10,"drops":[]},{"kind":"other_side","reps":7,"loadKg":10,"drops":[]}],"12 foi muito. Manter 10kg"],[2,"dom",3,52,"Pulley Frente","2026-12-27",["Cluster"],[{"kind":"normal","reps":21,"loadKg":79,"drops":[]}],""],[2,"dom",4,56,"Remada Baixa com Triângulo","2026-12-27",["Contração de Pico"],[{"kind":"normal","reps":10,"loadKg":59,"drops":[]},{"kind":"normal","reps":10,"loadKg":59,"drops":[]},{"kind":"normal","reps":10,"loadKg":59,"drops":[]}],""],[2,"dom",5,60,"Remada Pronada na Polia Baixa","2026-12-27",[],[{"kind":"normal","reps":15,"loadKg":45,"drops":[]},{"kind":"normal","reps":15,"loadKg":47.3,"drops":[]},{"kind":"normal","reps":15,"loadKg":49.8,"drops":[]}],""],[2,"dom",6,63,"Remada Máquina (Aberta/Pronada)","2026-12-27",["Tensão Progressiva"],[{"kind":"normal","reps":4,"loadKg":30,"drops":[],"ladder":{"step":4,"partial":0}},{"kind":"normal","reps":5,"loadKg":20,"drops":[],"ladder":{"step":5,"partial":0}},{"kind":"normal","reps":5,"loadKg":20,"drops":[],"ladder":{"step":5,"partial":0}}],"Peso de cada lado.\nMarcado a ultima rep conseguindo segurar o tempo da rep. "],[2,"dom",7,22,"Deltoide Posterior Máquina","2026-12-27",["Contração de Pico"],[{"kind":"normal","reps":10,"loadKg":59,"drops":[]},{"kind":"normal","reps":10,"loadKg":52,"drops":[]},{"kind":"normal","reps":9,"loadKg":52,"drops":[]}],"Levar 52 como consideração. 59 foi muito "],[2,"dom",8,35,"Extensão Lombar","2026-12-27",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":10,"drops":[]},{"kind":"normal","reps":12,"loadKg":10,"drops":[]},{"kind":"normal","reps":12,"loadKg":10,"drops":[]}],""],[2,"dom",91,50,"Pulldown","2026-12-27",[],[{"kind":"normal","reps":15,"loadKg":24.8,"drops":[]},{"kind":"normal","reps":12,"loadKg":29.3,"drops":[]},{"kind":"normal","reps":13,"loadKg":29.3,"drops":[]}],""],[2,"ter",0,68,"Rosca Direta na Polia","2026-12-28",["Cluster"],[{"kind":"normal","reps":24,"loadKg":22.5,"drops":[]}],"Próximo aumentar "],[2,"ter",1,65,"Rosca Concentrada na Perna","2026-12-28",["Contração de Pico"],[{"kind":"normal","reps":12,"loadKg":7,"drops":[]},{"kind":"other_side","reps":12,"loadKg":7,"drops":[]},{"kind":"normal","reps":12,"loadKg":8,"drops":[]},{"kind":"other_side","reps":12,"loadKg":8,"drops":[]},{"kind":"normal","reps":12,"loadKg":8,"drops":[]},{"kind":"other_side","reps":12,"loadKg":8,"drops":[]}],""],[2,"ter",2,69,"Rosca 45°","2026-12-28",["1 Rest"],[{"kind":"normal","reps":12,"loadKg":14,"drops":[{"reps":15,"loadKg":8,"pauseSec":15}]},{"kind":"normal","reps":12,"loadKg":14,"drops":[{"reps":15,"loadKg":8,"pauseSec":15}]},{"kind":"normal","reps":11,"loadKg":14,"drops":[{"reps":15,"loadKg":8,"pauseSec":15}]}],""],[2,"ter",3,80,"Supino Máquina","2026-12-28",["Cluster"],[{"kind":"normal","reps":21,"loadKg":63,"drops":[]}],""],[2,"ter",4,20,"Crucifixo Máquina","2026-12-28",["Tensão Progressiva"],[{"kind":"normal","reps":6,"loadKg":73,"drops":[],"ladder":{"step":6,"partial":0}},{"kind":"normal","reps":5,"loadKg":73,"drops":[],"ladder":{"step":5,"partial":0}},{"kind":"normal","reps":5,"loadKg":73,"drops":[],"ladder":{"step":5,"partial":0}}],"1-fiz ate 7 sem contração \n2-fiz ate 6 sem contração \n3-fiz ate 6 sem contração "],[2,"ter",5,17,"Crossover","2026-12-28",["Contração de Pico"],[{"kind":"normal","reps":7,"loadKg":27,"drops":[]},{"kind":"normal","reps":9,"loadKg":null,"drops":[]},{"kind":"normal","reps":10,"loadKg":null,"drops":[]}],""],[2,"ter",6,26,"Desenvolvimento Máquina","2026-12-28",["Cluster"],[{"kind":"normal","reps":21,"loadKg":43,"drops":[]}],"Pegada neutra - Máquina 14A"],[2,"ter",7,28,"Elevação Frontal (com Halteres)","2026-12-28",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":9,"drops":[{"reps":12,"loadKg":6,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":10,"drops":[{"reps":12,"loadKg":6,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":10,"drops":[{"reps":12,"loadKg":6,"pauseSec":0}]}],""],[2,"ter",8,31,"Elevação Lateral","2026-12-28",["Drop-Set"],[{"kind":"normal","reps":12,"loadKg":10,"drops":[{"reps":8,"loadKg":6,"pauseSec":0}]},{"kind":"normal","reps":12,"loadKg":10,"drops":[{"reps":9,"loadKg":6,"pauseSec":0}]},{"kind":"normal","reps":10,"loadKg":10,"drops":[{"reps":10,"loadKg":6,"pauseSec":0}]}],""],[2,"ter",91,104,"Abdominal Supra Máquina","2026-12-28",[],[{"kind":"normal","reps":20,"loadKg":63,"drops":[]},{"kind":"normal","reps":14,"loadKg":70,"drops":[]},{"kind":"normal","reps":10,"loadKg":70,"drops":[]}],""]],"own":[[1,"seg","aerobico","Bike",15,true],[2,"ter","aerobico","Esteira — 4.5 kmh com 6 de elevação",15,true]]}$payload$::jsonb;
  v_day jsonb;
  v_rec jsonb;
  v_own jsonb;
  v_week record;
  v_pday record;
  v_item record;
  v_new_week uuid;
  v_new_day uuid;
  v_new_item uuid;
  v_exec_day uuid;
  v_item_id uuid;
  v_count int;
begin
  select pr.id into v_owner
    from public.app_admins a
    join public.profiles pr on lower(pr.email) = a.email
   order by a.created_at
   limit 1;
  if v_owner is null then
    select u.id into v_owner
      from public.app_admins a
      join auth.users u on lower(u.email) = a.email
     order by a.created_at
     limit 1;
  end if;
  if v_owner is null then
    return;
  end if;

  -- Idempotência: ensaio já feito (planilha com registros) não repete.
  if exists (
    select 1 from public.plans p
      join public.executions e on e.plan_id = p.id
      join public.execution_days d on d.execution_id = e.id
      join public.execution_records r on r.execution_day_id = d.id
     where p.owner_id = v_owner
       and p.name = 'Protocol Black - Jonatas'
       and e.started_on = date '2026-12-20'
  ) then
    return;
  end if;

  -- Só limpa se houver massa de teste ou planilha própria do dono;
  -- banco sem nada disso (produção nova) é no-op.
  if not exists (select 1 from public.plans
                  where owner_id = v_owner and kind = 'own') then
    return;
  end if;

  select p.id into v_model
    from public.plans p
   where p.owner_id = v_owner
     and p.kind = 'model'
     and p.name = 'Protocol Black'
     and p.seed_key is not null
   limit 1;
  if v_model is null then
    raise exception 'modelo Protocol Black não encontrado para o dono';
  end if;

  -- 1) Limpeza: tudo de treino do dono, de verdade.
  delete from public.personal_record_resets where owner_id = v_owner;
  delete from public.execution_own_items where owner_id = v_owner;
  delete from public.execution_records where owner_id = v_owner;
  delete from public.execution_days where owner_id = v_owner;
  delete from public.executions where owner_id = v_owner;
  delete from public.plans where owner_id = v_owner and kind = 'own';

  select count(*) into v_count from public.plans
   where owner_id = v_owner and kind = 'model';
  if v_count < 1 then
    raise exception 'limpeza removeu modelos: restaram %', v_count;
  end if;
  if exists (select 1 from public.execution_records where owner_id = v_owner)
     or exists (select 1 from public.plans
                 where owner_id = v_owner and kind = 'own') then
    raise exception 'limpeza incompleta';
  end if;

  -- 2) Clone do modelo como planilha própria dele.
  insert into public.plans (owner_id, name, kind, readonly, draft,
                            availability, seed_key, archived_at, record_display)
  select owner_id, 'Protocol Black - Jonatas', 'own', false, false,
         'available', null, null, record_display
    from public.plans where id = v_model
  returning id into v_plan;

  for v_week in
    select * from public.plan_weeks where plan_id = v_model
     order by week_number
  loop
    insert into public.plan_weeks (plan_id, week_number)
    values (v_plan, v_week.week_number) returning id into v_new_week;
    for v_pday in
      select * from public.plan_days where week_id = v_week.id
       order by position
    loop
      insert into public.plan_days (plan_id, week_id, day_key, focus, position)
      values (v_plan, v_new_week, v_pday.day_key, v_pday.focus, v_pday.position)
      returning id into v_new_day;
      for v_item in
        select * from public.plan_items where day_id = v_pday.id
         order by position
      loop
        insert into public.plan_items (plan_id, day_id, exercise_id,
          display_name, position, sets, reps_label, rest_min, rest_max,
          variation, note, group_key, group_kind, group_rest_sec,
          record_display)
        values (v_plan, v_new_day, v_item.exercise_id, v_item.display_name,
          v_item.position, v_item.sets, v_item.reps_label, v_item.rest_min,
          v_item.rest_max, v_item.variation, v_item.note, v_item.group_key,
          v_item.group_kind, v_item.group_rest_sec, v_item.record_display)
        returning id into v_new_item;
        insert into public.plan_item_techniques (plan_id, item_id,
          technique_id, scope, set_index, params, position)
        select v_plan, v_new_item, technique_id, scope, set_index, params,
               position
          from public.plan_item_techniques where item_id = v_item.id;
      end loop;
      insert into public.plan_day_own_items (plan_id, day_id, kind, name,
        minutes, note, position)
      select v_plan, v_new_day, kind, name, minutes, note, position
        from public.plan_day_own_items where day_id = v_pday.id;
    end loop;
  end loop;

  -- 3) Execução ativa desde 20/12/2026 e dias fiéis ao painel
  -- (troca de dias das semanas 1 e 2 = datas planejadas trocadas,
  -- como o app representa a troca).
  insert into public.executions (id, owner_id, plan_id, status, started_on)
  values (gen_random_uuid(), v_owner, v_plan, 'active', date '2026-12-20')
  returning id into v_exec;

  for v_day in select * from jsonb_array_elements(v_payload -> 'days') loop
    insert into public.execution_days (id, owner_id, execution_id,
      plan_day_id, week_number, day_key, planned_date, status, comment,
      closed_at)
    select gen_random_uuid(), v_owner, v_exec, pd.id,
           (v_day ->> 0)::int, v_day ->> 1, (v_day ->> 2)::date,
           v_day ->> 3, v_day ->> 4,
           case when v_day ->> 3 in ('completed', 'skipped')
                then (v_day ->> 2)::timestamptz else null end
      from public.plan_days pd
      join public.plan_weeks pw on pw.id = pd.week_id
     where pd.plan_id = v_plan
       and pw.week_number = (v_day ->> 0)::int
       and pd.day_key = v_day ->> 1;
    if not found then
      raise exception 'dia não encontrado: semana % %',
        v_day ->> 0, v_day ->> 1;
    end if;
  end loop;

  -- 4) Registros fiéis ao painel. Exercício extra (posição >= 90)
  -- vira item do dia na planilha clonada, no fim do dia.
  for v_rec in select * from jsonb_array_elements(v_payload -> 'records') loop
    select ed.id into v_exec_day
      from public.execution_days ed
     where ed.execution_id = v_exec
       and ed.week_number = (v_rec ->> 0)::int
       and ed.day_key = v_rec ->> 1;
    if v_exec_day is null then
      raise exception 'dia de execução não encontrado: % %',
        v_rec ->> 0, v_rec ->> 1;
    end if;

    if (v_rec ->> 2)::int >= 90 then
      insert into public.plan_items (plan_id, day_id, exercise_id,
        display_name, position, sets, reps_label, rest_min, rest_max)
      select v_plan, ed.plan_day_id, (v_rec ->> 3)::bigint, v_rec ->> 4,
             (v_rec ->> 2)::int, 3, '', 60, 90
        from public.execution_days ed where ed.id = v_exec_day
      returning id into v_item_id;
    else
      select pi.id into v_item_id
        from public.plan_items pi
        join public.execution_days ed on ed.plan_day_id = pi.day_id
       where ed.id = v_exec_day
         and pi.position = (v_rec ->> 2)::int
         and pi.exercise_id = (v_rec ->> 3)::bigint;
      if v_item_id is null then
        raise exception 'item não encontrado: semana % % posição % exercício %',
          v_rec ->> 0, v_rec ->> 1, v_rec ->> 2, v_rec ->> 3;
      end if;
    end if;

    insert into public.execution_records (id, owner_id, execution_day_id,
      plan_item_id, exercise_id, status, techniques, sets, comment,
      recorded_on)
    select gen_random_uuid(), v_owner, v_exec_day, v_item_id,
           (v_rec ->> 3)::bigint, 'done',
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', t.id, 'name', t.name, 'kind', t.kind,
                      'params', case t.name
                        when 'Drop-Set' then '{"drops":1,"pauseSec":0}'::jsonb
                        when '1 Rest' then '{"drops":1,"pauseSec":15}'::jsonb
                        when 'Cluster' then '{"blockReps":3,"blockRestSec":10}'::jsonb
                        when 'Tensão Progressiva' then '{"ladderStepSec":1}'::jsonb
                        when 'Contração de Pico' then '{"holdSec":3}'::jsonb
                        else '{}'::jsonb end)
                    order by ord)
               from jsonb_array_elements_text(v_rec -> 6)
                    with ordinality as tn(name, ord)
               join public.techniques t on t.name = tn.name
           ), '[]'::jsonb),
           v_rec -> 7, v_rec ->> 8, (v_rec ->> 5)::date;
  end loop;

  -- Aeróbico feito no painel.
  for v_own in select * from jsonb_array_elements(v_payload -> 'own') loop
    insert into public.execution_own_items (id, owner_id,
      execution_day_id, plan_own_item_id, kind, name, minutes, done,
      position)
    select gen_random_uuid(), v_owner, ed.id, null, v_own ->> 2,
           v_own ->> 3, (v_own ->> 4)::int, (v_own ->> 5)::boolean, 0
      from public.execution_days ed
     where ed.execution_id = v_exec
       and ed.week_number = (v_own ->> 0)::int
       and ed.day_key = v_own ->> 1;
  end loop;

  -- Conferência lado a lado com o painel.
  select count(*) into v_count from public.execution_records r
    join public.execution_days d on d.id = r.execution_day_id
   where d.execution_id = v_exec;
  if v_count <> 67 then
    raise exception 'registros copiados: % (esperado 67)', v_count;
  end if;
  select count(*) into v_count from public.execution_days
   where execution_id = v_exec;
  if v_count <> 72 then
    raise exception 'dias copiados: % (esperado 72)', v_count;
  end if;
  select count(*) into v_count from public.execution_days
   where execution_id = v_exec and status = 'completed';
  if v_count <> 7 then
    raise exception 'dias concluídos: % (esperado 7)', v_count;
  end if;
  select count(*) into v_count from public.execution_days
   where execution_id = v_exec and status = 'skipped';
  if v_count <> 2 then
    raise exception 'dias pulados: % (esperado 2)', v_count;
  end if;
  select count(*) into v_count from public.execution_own_items
   where execution_day_id in (select id from public.execution_days
                               where execution_id = v_exec);
  if v_count <> 2 then
    raise exception 'itens de aeróbico: % (esperado 2)', v_count;
  end if;
  raise notice 'ensaio de migração: limpeza feita e 67 registros copiados';
end $$;
