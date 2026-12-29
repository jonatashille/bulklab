-- Exercício extra ao fim do dia (29/12/2026): fora da prescrição,
-- adicionado no treino quando a flag "Adicionar exercício ao dia"
-- da planilha está ligada (record_display.extraExercise, nasce
-- ligado). O extra mora na execução/dia, não na planilha: clonar,
-- publicar modelo e outras execuções não enxergam o extra, e a
-- prescrição não muda. O registro dele é um execution_records como
-- qualquer outro (histórico, máxima e volume contam igual), só que
-- apontando para o extra em vez de um item prescrito.

create table if not exists public.execution_extra_exercises (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  execution_day_id uuid not null
    references public.execution_days (id) on delete cascade,
  exercise_id bigint not null references public.exercises (id),
  position int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists execution_extra_exercises_day_idx
  on public.execution_extra_exercises (execution_day_id, position);

alter table public.execution_extra_exercises enable row level security;

drop policy if exists "execution_extra_exercises: ler do dono"
  on public.execution_extra_exercises;
create policy "execution_extra_exercises: ler do dono"
  on public.execution_extra_exercises for select
  using (owner_id = auth.uid());
drop policy if exists "execution_extra_exercises: inserir do dono"
  on public.execution_extra_exercises;
create policy "execution_extra_exercises: inserir do dono"
  on public.execution_extra_exercises for insert
  with check (owner_id = auth.uid());
drop policy if exists "execution_extra_exercises: atualizar do dono"
  on public.execution_extra_exercises;
create policy "execution_extra_exercises: atualizar do dono"
  on public.execution_extra_exercises for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "execution_extra_exercises: excluir do dono"
  on public.execution_extra_exercises;
create policy "execution_extra_exercises: excluir do dono"
  on public.execution_extra_exercises for delete
  using (owner_id = auth.uid());

grant select, insert, update, delete
  on public.execution_extra_exercises to authenticated;

-- Registro aponta para o item prescrito OU para o extra, nunca os
-- dois e nunca nenhum. Apagar o extra leva o registro junto.
alter table public.execution_records
  alter column plan_item_id drop not null;
alter table public.execution_records
  add column if not exists extra_exercise_id uuid
    references public.execution_extra_exercises (id) on delete cascade;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'execution_records_item_ou_extra'
       and conrelid = 'public.execution_records'::regclass
  ) then
    alter table public.execution_records
      add constraint execution_records_item_ou_extra
      check ((plan_item_id is null) <> (extra_exercise_id is null));
  end if;
end $$;

create unique index if not exists execution_records_extra_idx
  on public.execution_records (execution_day_id, extra_exercise_id)
  where extra_exercise_id is not null;

-- Auditoria: adicionar extra é normal (planilhas), remover é
-- crítico (exclusões). A função central ganha as duas ações.
create or replace function public.audit_log(
  p_action text, p_item_type text, p_item_id text,
  p_item_name text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer
set search_path = public as $$
declare
  v_feature text;
  v_severity text;
begin
  if auth.uid() is null
     or coalesce(current_setting('bulklab.audit_suppress', true), '') = '1'
  then
    return;
  end if;
  select feature, severity into v_feature, v_severity
    from (values
      ('invite_created', 'acessos', 'atencao'),
      ('invite_revoked', 'acessos', 'atencao'),
      ('first_access', 'acessos', 'atencao'),
      ('model_global_on', 'modelos', 'atencao'),
      ('model_global_off', 'modelos', 'atencao'),
      ('plan_cloned', 'planilhas', 'normal'),
      ('execution_started', 'planilhas', 'normal'),
      ('execution_paused', 'planilhas', 'normal'),
      ('execution_resumed', 'planilhas', 'normal'),
      ('plan_created', 'planilhas', 'normal'),
      ('model_created', 'modelos', 'normal'),
      ('model_published', 'modelos', 'normal'),
      ('model_edited', 'modelos', 'normal'),
      ('extra_exercise_added', 'planilhas', 'normal'),
      ('plan_deleted', 'exclusoes', 'critico'),
      ('model_deleted', 'exclusoes', 'critico'),
      ('record_deleted', 'exclusoes', 'critico'),
      ('extra_exercise_deleted', 'exclusoes', 'critico'),
      ('maximum_reset', 'exclusoes', 'critico')
    ) as meta(action, feature, severity)
   where meta.action = p_action;
  if not found then
    raise exception 'ação de auditoria desconhecida: %', p_action;
  end if;
  insert into public.audit_events (
    actor_id, actor_email, actor_name, action, feature, severity,
    item_type, item_id, item_name, details)
  values (
    auth.uid(),
    nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''),
    public.current_author_name(),
    p_action, v_feature, v_severity,
    p_item_type, p_item_id, p_item_name,
    coalesce(p_details, '{}'::jsonb));
end $$;
revoke all on function public.audit_log(text, text, text, text, jsonb)
  from public, anon, authenticated;

create or replace function public.audit_extra_exercise_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_exercise text;
  v_plan text;
  v_week int;
  v_row public.execution_extra_exercises%rowtype;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  select name into v_exercise from public.exercises
   where id = v_row.exercise_id;
  select p.name, d.week_number into v_plan, v_week
    from public.execution_days d
    join public.executions e on e.id = d.execution_id
    join public.plans p on p.id = e.plan_id
   where d.id = v_row.execution_day_id;
  perform public.audit_log(
    case when tg_op = 'DELETE'
      then 'extra_exercise_deleted' else 'extra_exercise_added' end,
    'extra_exercise', v_row.id::text,
    coalesce(v_exercise, 'Exercício'),
    jsonb_build_object(
      'exercise_id', v_row.exercise_id,
      'plan_name', v_plan, 'week_number', v_week));
  return v_row;
end $$;
revoke all on function public.audit_extra_exercise_trigger() from public;

drop trigger if exists audit_extra_exercise
  on public.execution_extra_exercises;
create trigger audit_extra_exercise
  after insert or delete on public.execution_extra_exercises
  for each row execute function public.audit_extra_exercise_trigger();

-- Apagar o extra apaga o registro em cascata: esse delete não vira
-- um segundo evento "apagou o registro" — o evento do extra já
-- conta a história. Apagar só o registro (extra continua no dia)
-- segue auditado como antes.
create or replace function public.audit_records_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_exercise text;
  v_plan text;
  v_week int;
begin
  if old.extra_exercise_id is not null and not exists (
    select 1 from public.execution_extra_exercises
     where id = old.extra_exercise_id
  ) then
    return old;
  end if;
  select name into v_exercise from public.exercises
   where id = old.exercise_id;
  select p.name, d.week_number into v_plan, v_week
    from public.execution_days d
    join public.executions e on e.id = d.execution_id
    join public.plans p on p.id = e.plan_id
   where d.id = old.execution_day_id;
  perform public.audit_log('record_deleted', 'record', old.id::text,
    coalesce(v_exercise, 'Exercício'),
    jsonb_build_object(
      'recorded_on', old.recorded_on, 'status', old.status,
      'sets', jsonb_array_length(old.sets),
      'plan_name', v_plan, 'week_number', v_week));
  return old;
end $$;
revoke all on function public.audit_records_trigger() from public;

-- Conferência: nenhum registro pode ficar sem item nem extra, e
-- nenhum dado existente muda de dono ou some nesta migração.
do $$
begin
  if exists (
    select 1 from public.execution_records
     where plan_item_id is null and extra_exercise_id is null
  ) then
    raise exception 'registro sem item prescrito nem extra';
  end if;
end $$;
