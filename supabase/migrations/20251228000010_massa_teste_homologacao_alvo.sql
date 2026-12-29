-- Massa de teste realista na homologação (28/12/2026, pedido do dono):
-- a migração 20251228000009 foi no-op porque o nome gravado da
-- planilha na homologação difere do esperado; esta mira a planilha
-- própria do admin pelo padrão do nome + execução com registros, e
-- corrige o nome para "Protocol Black Adaptada".
-- Preenche TODA essa planilha
-- (12 semanas, todos os dias/exercícios) com registros plausíveis,
-- calibrados pelas cargas reais do painel pessoal dele (magnitude, não
-- cópia registro a registro) e progressão leve semana a semana, com
-- platô/queda pontual para histórico e gráfico terem vida.
--
-- Segurança/escopo:
-- - Só age se existir planilha própria com esse nome pertencente a um
--   admin (app_admins). Num banco novo (produção) ela não existe na
--   primeira aplicação: a migração é um no-op lá.
-- - Idempotente: se o comentário-marcador já estiver no primeiro dia,
--   não faz nada. Rodar de novo não duplica nem sobrescreve edição
--   posterior do dono.
-- - Registros de teste que já existiam nessa execução são substituídos
--   pelos gerados (mesmo dia/item), para datas e progressão ficarem
--   coerentes; nada de outro usuário/planilha é tocado.
-- - Na migração final (Bloco 5) esta massa deve ser limpa/ignorada:
--   os dados reais vêm do painel pessoal. Ver docs/decisoes.md.

do $$
declare
  v_plan uuid;
  v_owner uuid;
  v_exec uuid;
  v_start date := date '2026-10-04'; -- domingo; semana 12: 20 a 26/12/2026
  v_dias int;
  v_itens int;
  v_registros int;
  v_vazios int;
begin
  select p.id, p.owner_id into v_plan, v_owner
    from public.plans p
   where p.name ilike 'protocol black %aptada'
     and p.kind = 'own'
     and p.deleted_at is null
     and exists (select 1 from public.app_admins a
                  where a.email = lower(coalesce(
                    (select pr.email from public.profiles pr where pr.id = p.owner_id),
                    (select u.email from auth.users u where u.id = p.owner_id),
                    '')))
   order by (select count(*) from public.executions e
               join public.execution_days d on d.execution_id = e.id
               join public.execution_records r on r.execution_day_id = d.id
              where e.plan_id = p.id) desc, p.created_at
   limit 1;
  if v_plan is null then
    return;
  end if;

  if exists (
    select 1 from public.execution_days d
      join public.executions e on e.id = d.execution_id
     where e.plan_id = v_plan
       and d.comment like 'Massa de teste de homologação%'
  ) then
    return;
  end if;

  update public.plans set name = 'Protocol Black Adaptada', updated_at = now()
   where id = v_plan and name <> 'Protocol Black Adaptada';

  select e.id into v_exec
    from public.executions e
   where e.plan_id = v_plan and e.status <> 'archived'
   order by (e.status = 'active') desc, e.created_at
   limit 1;
  if v_exec is null then
    insert into public.executions (id, owner_id, plan_id, status, started_on)
    values (gen_random_uuid(), v_owner, v_plan, 'paused', v_start)
    returning id into v_exec;
  end if;

  -- Dias: todos os dias da planilha, domingo a sexta (sábado só se a
  -- planilha tiver), concluídos, com comentário em alguns.
  insert into public.execution_days
    (id, owner_id, execution_id, plan_day_id, week_number, day_key,
     planned_date, status, comment, closed_at)
  select gen_random_uuid(), v_owner, v_exec, pd.id, pw.week_number,
         pd.day_key,
         v_start + (pw.week_number - 1) * 7
           + (case pd.day_key when 'dom' then 0 when 'seg' then 1
                when 'ter' then 2 when 'qua' then 3 when 'qui' then 4
                when 'sex' then 5 else 6 end),
         'completed',
         case
           when pw.week_number = 1 and pd.day_key = 'dom'
             then 'Massa de teste de homologação: registros gerados para testar histórico e gráficos (não é treino real).'
           when (hashtext(pd.id::text) & 2147483647) % 9 = 0
             then (array['Treino rendeu bem hoje.','Foi puxado, mas fechei tudo.',
                         'Dormi mal, carga um pouco abaixo.','Boa evolução nas cargas.',
                         'Academia cheia, descansei um pouco mais entre as séries.',
                         'Semana forte.'])[1 + (hashtext(pd.id::text) & 2147483647) % 6]
           else ''
         end,
         (v_start + (pw.week_number - 1) * 7
           + (case pd.day_key when 'dom' then 0 when 'seg' then 1
                when 'ter' then 2 when 'qua' then 3 when 'qui' then 4
                when 'sex' then 5 else 6 end))::timestamp
           + interval '20 hours'
    from public.plan_days pd
    join public.plan_weeks pw on pw.id = pd.week_id
   where pd.plan_id = v_plan
  on conflict (execution_id, plan_day_id) do update
     set planned_date = excluded.planned_date,
         week_number = excluded.week_number,
         day_key = excluded.day_key,
         status = 'completed',
         comment = excluded.comment,
         closed_at = excluded.closed_at;

  -- Registros: um por exercício prescrito, completo conforme a técnica.
  with calib(nome, carga) as (values
      ('Abdominal Supra Máquina', 70),
      ('Agachamento Livre', 20),
      ('Cadeira Abdutora', 45),
      ('Cadeira Extensora', 45),
      ('Cadeira Flexora', 65),
      ('Crossover', 27),
      ('Crucifixo Inverso', 10),
      ('Crucifixo Inverso com Halteres', 10),
      ('Crucifixo Inverso na Máquina', 100),
      ('Crucifixo Máquina', 79),
      ('Crucifixo na Máquina', 79),
      ('Deltoide Posterior Máquina', 59),
      ('Deltoide Posterior na Máquina (Deltoide Posterior Máquina)', 59),
      ('Desenvolvimento Barra Frente', 28),
      ('Desenvolvimento Frente', 28),
      ('Desenvolvimento Máquina', 43),
      ('Desenvolvimento com Dumbells', 18),
      ('Desenvolvimento com Halteres', 18),
      ('Desenvolvimento na Máquina Pegada Pronada', 43),
      ('Dumbell Press', 28),
      ('Dumbell Press Inclinado (30°)', 26),
      ('Elevação Frontal', 10),
      ('Elevação Frontal (com Halteres)', 10),
      ('Elevação Lateral', 40),
      ('Elevação Lateral Unilateral no Cabo', 4.5),
      ('Elevação Lateral no Cabo Unilateral', 4.5),
      ('Extensão Lombar', 15),
      ('Flexora Unilateral em Pé', 10),
      ('Flexora Unilateral em Pé (Flexora Unilateral Máquina)', 10),
      ('Leg Press', 70),
      ('Leg Press 45°', 70),
      ('Mesa Flexora', 35),
      ('Panturrilha Em Pé', 15),
      ('Panturrilha Sentado', 50),
      ('Panturrilha em Pé', 15),
      ('Pulldown', 29.3),
      ('Pulley Frente', 79),
      ('Pulley Frente com Triângulo', 50),
      ('Pulley Triângulo', 50),
      ('Remada Baixa Triângulo', 70),
      ('Remada Baixa com Triângulo', 70),
      ('Remada Máquina (Aberta/Pronada)', 50),
      ('Remada Pronada na Polia', 100),
      ('Remada Pronada na Polia Baixa', 100),
      ('Remada na Máquina', 50),
      ('Rosca 45°', 14),
      ('Rosca Alternada', 18),
      ('Rosca Concentrada', 8),
      ('Rosca Concentrada na Perna', 8),
      ('Rosca Direta', 26),
      ('Rosca Direta na Polia', 22.5),
      ('Rosca Inclinada', 14),
      ('Rosca Scott', 25),
      ('Rosca Spider', 7.5),
      ('Supino Inclinado com Halteres', 26),
      ('Supino Máquina', 63),
      ('Supino Reto', 27.5),
      ('Supino Reto com Halteres', 28),
      ('Tríceps Francês', 22),
      ('Tríceps Francês Unilateral', 12),
      ('Tríceps Pulley', 70),
      ('Tríceps Pulley com Barra V', 70),
      ('Tríceps Pulley com Corda', 40),
      ('Tríceps Testa', 55),
      ('Tríceps Testa Unilateral', 20),
      ('Tríceps Testa com Corda', 22.5)
  ),
  itens as (
    select pi.id as item_id, pi.exercise_id, pi.position,
           coalesce(pi.sets, 3) as n_series,
           nullif(trim(pi.display_name), '') as display_name,
           ex.name as ex_name, ex.muscle_group, ex.modality,
           pw.week_number, ed.id as exec_day_id, ed.planned_date,
           coalesce(cd.carga, ce.carga) as carga_real,
           exists (select 1 from public.plan_item_techniques pit
                     join public.techniques t on t.id = pit.technique_id
                    where pit.item_id = pi.id and t.name = 'No-Stop') as no_stop,
           (select t.name from public.plan_item_techniques pit
              join public.techniques t on t.id = pit.technique_id
             where pit.item_id = pi.id
               and t.name in ('Drop-Set','Rest-Pause','1 Rest')
             limit 1) as tecnica_queda,
           exists (select 1 from public.plan_item_techniques pit
                     join public.techniques t on t.id = pit.technique_id
                    where pit.item_id = pi.id and t.name = 'Cluster') as cluster,
           exists (select 1 from public.plan_item_techniques pit
                     join public.techniques t on t.id = pit.technique_id
                    where pit.item_id = pi.id
                      and t.name = 'Tensão Progressiva') as escada
      from public.plan_items pi
      join public.plan_days pd on pd.id = pi.day_id
      join public.plan_weeks pw on pw.id = pd.week_id
      join public.exercises ex on ex.id = pi.exercise_id
      join public.execution_days ed
        on ed.execution_id = v_exec and ed.plan_day_id = pd.id
      left join calib cd on cd.nome = nullif(trim(pi.display_name), '')
      left join calib ce on ce.nome = ex.name
     where pi.plan_id = v_plan
  ),
  base as (
    select i.*,
      case when i.modality = 'peso corporal' then null
           else greatest(1, round(coalesce(i.carga_real,
             (case
                when i.ex_name ilike '%leg press%' then 90
                when i.ex_name ilike '%agachamento%' then 30
                when i.ex_name ilike '%stiff%' then 40
                when i.ex_name ilike '%supino%' then 30
                when i.ex_name ilike '%remada%' then 50
                when i.ex_name ilike '%pulley%' or i.ex_name ilike '%puxada%' then 55
                when i.ex_name ilike '%desenvolvimento%' then 25
                when i.ex_name ilike '%elevação lateral%' then 12
                when i.ex_name ilike '%elevação frontal%' then 10
                when i.ex_name ilike '%rosca%' then 16
                when i.ex_name ilike '%tríceps%' then 25
                when i.ex_name ilike '%panturrilha%' then 40
                when i.ex_name ilike '%cadeira%' then 50
                when i.ex_name ilike '%flexora%' then 38
                when i.ex_name ilike '%extensora%' then 50
                when i.ex_name ilike '%crossover%' then 25
                when i.ex_name ilike '%crucifixo%' then 20
                when i.ex_name ilike '%abdominal%' or i.ex_name ilike '%abs %' then 40
                when i.ex_name ilike '%lombar%' then 15
                when i.ex_name ilike '%afundo%' or i.ex_name ilike '%avanço%' then 16
                when i.ex_name ilike '%glúteo%' then 40
                else case i.muscle_group
                       when 'Quadríceps' then 45 when 'Posterior' then 40
                       when 'Glúteos' then 40 when 'Panturrilha' then 40
                       when 'Peitoral' then 30 when 'Costas' then 50
                       when 'Ombro' then 18 when 'Bíceps' then 16
                       when 'Tríceps' then 28 when 'Antebraço' then 12
                       when 'Abdômen' then 35 when 'Manguito' then 6
                       else 20 end
              end)
             * case when i.ex_name ilike '%unilateral%' then 0.6 else 1 end)
           -- progressão: sobe pouca coisa, platô na 9, queda leve na 5
           * (0.86 + (i.week_number - 1) * 0.016
              - case i.week_number when 5 then 0.035 when 9 then 0.02 else 0 end
              + (((hashtext(i.exercise_id::text || '-' || i.week_number) & 2147483647) % 5) - 2) * 0.008)
           * 2) / 2)
      end as carga_semana
    from itens i
  ),
  series as (
    select b.*,
      (select jsonb_agg(s.obj order by s.ord)
         from (
           -- aquecimento no primeiro exercício do dia
           select 0 as ord, jsonb_build_object(
                    'kind', 'warmup', 'reps', 12,
                    'loadKg', case when b.carga_semana is null then null
                                   else greatest(1, round(b.carga_semana) / 2) end,
                    'drops', '[]'::jsonb) as obj
            where b.position = 0
           union all
           select g.s * 10, jsonb_build_object(
                    'kind', 'normal',
                    'reps', case
                      when b.ex_name ilike '%prancha%' then 40 + b.week_number * 2 + g.s
                      when b.escada then
                        (5 + (b.week_number + b.exercise_id) % 3)
                        * (6 + (b.week_number + b.exercise_id) % 3) / 2
                        + (hashtext(b.item_id::text || g.s) & 2147483647) % 4
                      when b.cluster then 14 + (hashtext(b.item_id::text || g.s) & 2147483647) % 5
                      else greatest(6, 14 - (g.s - 1) * 2
                             + ((hashtext(b.item_id::text || g.s) & 2147483647) % 3) - 1
                             + case when b.modality = 'peso corporal' then 6 else 0 end
                             - case when b.week_number > 8 then 1 else 0 end)
                    end,
                    'loadKg', case when b.carga_semana is null then null
                                   else greatest(1, round(b.carga_semana
                                          * case g.s when 1 then 0.9 when 2 then 0.97 else 1 end
                                          * 2) / 2) end,
                    'drops', case when b.tecnica_queda is null then '[]'::jsonb
                      else (select jsonb_agg(jsonb_build_object(
                              'reps', case b.tecnica_queda
                                        when 'Drop-Set' then 8 + (hashtext(b.item_id::text || g.s || q) & 2147483647) % 5
                                        when 'Rest-Pause' then 3 + (hashtext(b.item_id::text || g.s || q) & 2147483647) % 4
                                        else 4 + (hashtext(b.item_id::text || g.s || q) & 2147483647) % 4 end,
                              'loadKg', case when b.carga_semana is null then null
                                        when b.tecnica_queda = 'Drop-Set'
                                          then greatest(1, round(b.carga_semana * 0.6 * 2) / 2)
                                        else greatest(1, round(b.carga_semana
                                               * case g.s when 1 then 0.9 when 2 then 0.97 else 1 end
                                               * 2) / 2) end,
                              'pauseSec', case b.tecnica_queda when 'Drop-Set' then 0 else 15 end))
                            from generate_series(1,
                              case b.tecnica_queda when 'Rest-Pause' then 2 else 1 end) q)
                      end)
                    || case when b.escada then jsonb_build_object('ladder',
                         jsonb_build_object(
                           'step', 5 + (b.week_number + b.exercise_id) % 3,
                           'partial', (hashtext(b.item_id::text || g.s) & 2147483647) % 4))
                       else '{}'::jsonb end
             from generate_series(1, b.n_series) g(s)
           union all
           -- outro lado: No-Stop e exercício unilateral
           select g.s * 10 + 1, jsonb_build_object(
                    'kind', 'other_side',
                    'reps', greatest(5, 13 - (g.s - 1) * 2
                             + ((hashtext(b.item_id::text || 'o' || g.s) & 2147483647) % 3) - 1),
                    'loadKg', case when b.carga_semana is null then null
                                   else greatest(1, round(b.carga_semana
                                          * case g.s when 1 then 0.9 when 2 then 0.97 else 1 end
                                          * 2) / 2) end,
                    'drops', case when b.tecnica_queda is null then '[]'::jsonb
                      else jsonb_build_array(jsonb_build_object(
                              'reps', 6 + (hashtext(b.item_id::text || 'od' || g.s) & 2147483647) % 5,
                              'loadKg', case when b.carga_semana is null then null
                                          when b.tecnica_queda = 'Drop-Set'
                                            then greatest(1, round(b.carga_semana * 0.6 * 2) / 2)
                                          else b.carga_semana end,
                              'pauseSec', case b.tecnica_queda when 'Drop-Set' then 0 else 15 end))
                      end)
             from generate_series(1, b.n_series) g(s)
            where b.no_stop or b.ex_name ilike '%unilateral%'
              or coalesce(b.display_name, '') ilike '%unilateral%'
           union all
           -- série extra ocasional
           select 999, jsonb_build_object(
                    'kind', 'extra', 'reps', 8,
                    'loadKg', case when b.carga_semana is null then null
                                   else greatest(1, round(b.carga_semana * 0.85 * 2) / 2) end,
                    'drops', '[]'::jsonb)
            where (hashtext(b.item_id::text) & 2147483647) % 17 = 0
         ) s) as sets_json,
      (select coalesce(jsonb_agg(jsonb_build_object(
                'id', t.id, 'name', t.name, 'kind', t.kind,
                'params', (case t.name
                             when 'Drop-Set' then '{"drops":1,"pauseSec":0}'::jsonb
                             when 'Rest-Pause' then '{"drops":2,"pauseSec":15}'::jsonb
                             when '1 Rest' then '{"drops":1,"pauseSec":15}'::jsonb
                             when 'Cluster' then '{"blockReps":3,"blockRestSec":10}'::jsonb
                             when 'Tensão Progressiva' then '{"ladderStepSec":1}'::jsonb
                             else '{}'::jsonb end)
                          || coalesce(pit.params, '{}'::jsonb))
              order by pit.position), '[]'::jsonb)
         from public.plan_item_techniques pit
         join public.techniques t on t.id = pit.technique_id
        where pit.item_id = b.item_id) as tecnicas_json
    from base b
  )
  insert into public.execution_records
    (id, owner_id, execution_day_id, plan_item_id, exercise_id, status,
     techniques, sets, comment, recorded_on)
  select gen_random_uuid(), v_owner, s.exec_day_id, s.item_id,
         s.exercise_id, 'done', s.tecnicas_json, s.sets_json,
         case when (hashtext(s.item_id::text) & 2147483647) % 23 = 0
              then 'Carga subiu bem hoje.' else '' end,
         s.planned_date
    from series s
  on conflict (execution_day_id, plan_item_id) do update
     set status = 'done',
         techniques = excluded.techniques,
         sets = excluded.sets,
         comment = excluded.comment,
         recorded_on = excluded.recorded_on,
         exercise_id = excluded.exercise_id,
         updated_at = now();

  -- Itens próprios prescritos (aeróbico/alongamento), se houver.
  insert into public.execution_own_items
    (id, owner_id, execution_day_id, plan_own_item_id, kind, name,
     minutes, done, position)
  select gen_random_uuid(), v_owner, ed.id, poi.id, poi.kind, poi.name,
         coalesce(poi.minutes, 15), true, poi.position
    from public.plan_day_own_items poi
    join public.execution_days ed
      on ed.execution_id = v_exec and ed.plan_day_id = poi.day_id
   where poi.plan_id = v_plan
     and not exists (select 1 from public.execution_own_items eoi
                      where eoi.execution_day_id = ed.id
                        and eoi.plan_own_item_id = poi.id);
  update public.execution_own_items eoi
     set done = true, minutes = coalesce(eoi.minutes, 15)
   where eoi.execution_day_id in
         (select id from public.execution_days where execution_id = v_exec);

  update public.executions
     set status = 'completed', started_on = v_start, updated_at = now()
   where id = v_exec;

  -- Conferência: tudo preenchido, nenhum registro vazio.
  select count(*) into v_dias from public.plan_days where plan_id = v_plan;
  select count(*) into v_itens from public.plan_items where plan_id = v_plan;
  select count(*),
         count(*) filter (where jsonb_array_length(r.sets) = 0
                             or r.status <> 'done')
    into v_registros, v_vazios
    from public.execution_records r
    join public.execution_days d on d.id = r.execution_day_id
   where d.execution_id = v_exec;
  if v_registros < v_itens or v_vazios > 0 then
    raise exception 'massa de teste incompleta: % registros para % itens, % vazios',
      v_registros, v_itens, v_vazios;
  end if;
  raise notice 'massa de teste: % dias, % registros', v_dias, v_registros;
end $$;
