-- Tela de exercício clean em dois níveis (decisão de 27/12/2026):
-- campos gerais (vídeos, descrição da técnica, comentário, máxima,
-- sugestão, descanso sugerido, copiar série anterior, série extra)
-- configuram por planilha; editar técnicas, quedas, outro lado e
-- aquecimento continuam por exercício (plan_items.record_display).
-- Guarda só os desvios do padrão (packages/core/src/record-display.ts);
-- '{}' = padrão puro, caso das planilhas migradas somente leitura.
-- Configuração antiga salva no item em campo que virou de planilha
-- continua sendo lida pelo app até a planilha configurar o campo, e o
-- legado "adicionar série" vira série extra: nada se perde.

alter table public.plans
  add column record_display jsonb not null default '{}'::jsonb;

-- Clone preserva a configuração da planilha e a de cada exercício.
create or replace function public.clone_plan(p_plan_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_new uuid; v_week record; v_day record; v_item record;
  v_new_week uuid; v_new_day uuid; v_new_item uuid;
begin
  if not public.owns_plan(p_plan_id) then
    raise exception 'planilha não encontrada';
  end if;
  insert into public.plans (owner_id, name, readonly, draft, availability,
    record_display)
  select owner_id, coalesce(nullif(trim(p_name), ''), name || ' (cópia)'),
         false, true, 'available', record_display
  from public.plans where id = p_plan_id
  returning id into v_new;
  for v_week in select * from public.plan_weeks where plan_id = p_plan_id order by week_number loop
    insert into public.plan_weeks (plan_id, week_number)
    values (v_new, v_week.week_number) returning id into v_new_week;
    for v_day in select * from public.plan_days where week_id = v_week.id order by position loop
      insert into public.plan_days (plan_id, week_id, day_key, focus, position)
      values (v_new, v_new_week, v_day.day_key, v_day.focus, v_day.position)
      returning id into v_new_day;
      for v_item in select * from public.plan_items where day_id = v_day.id order by position loop
        insert into public.plan_items (plan_id, day_id, exercise_id, display_name,
          position, sets, reps_label, rest_min, rest_max, variation, note,
          group_key, group_kind, group_rest_sec, record_display)
        values (v_new, v_new_day, v_item.exercise_id, v_item.display_name,
          v_item.position, v_item.sets, v_item.reps_label, v_item.rest_min,
          v_item.rest_max, v_item.variation, v_item.note, v_item.group_key,
          v_item.group_kind, v_item.group_rest_sec, v_item.record_display)
        returning id into v_new_item;
        insert into public.plan_item_techniques (plan_id, item_id, technique_id,
          scope, set_index, params, position)
        select v_new, v_new_item, technique_id, scope, set_index, params, position
        from public.plan_item_techniques where item_id = v_item.id;
      end loop;
      insert into public.plan_day_own_items (plan_id, day_id, kind, name, minutes, note, position)
      select v_new, v_new_day, kind, name, minutes, note, position
      from public.plan_day_own_items where day_id = v_day.id;
    end loop;
  end loop;
  return v_new;
end $$;
