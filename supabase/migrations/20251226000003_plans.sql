-- Bloco 2: planilhas modelo (sem datas), privadas por usuário.
-- Catálogo é do sistema; planilha é do dono. Planilha migrada nasce
-- somente leitura (readonly) e só vira editável por clone. Execução com
-- datas e registro são do Bloco 3; aqui só a prescrição.

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  readonly boolean not null default false,
  draft boolean not null default true,
  availability text not null default 'available'
    check (availability in ('available', 'unavailable')),
  seed_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, seed_key)
);

create table public.plan_weeks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  week_number int not null check (week_number >= 1),
  unique (plan_id, week_number)
);

create table public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  week_id uuid not null references public.plan_weeks (id) on delete cascade,
  day_key text not null check (day_key in ('dom','seg','ter','qua','qui','sex','sab')),
  focus text not null default '',
  position int not null default 0,
  unique (week_id, day_key)
);

create table public.plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  day_id uuid not null references public.plan_days (id) on delete cascade,
  exercise_id bigint not null references public.exercises (id),
  display_name text not null default '',
  position int not null default 0,
  sets int check (sets is null or sets >= 1),
  reps_label text not null default '',
  rest_min int check (rest_min is null or rest_min >= 0),
  rest_max int check (rest_max is null or rest_max >= 0),
  variation text not null default '',
  note text not null default '',
  group_key text,
  group_kind text check (group_kind is null or group_kind in ('bi-set','tri-set')),
  group_rest_sec int check (group_rest_sec is null or group_rest_sec >= 0)
);

create table public.plan_item_techniques (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  item_id uuid not null references public.plan_items (id) on delete cascade,
  technique_id bigint not null references public.techniques (id),
  scope text not null default 'exercise'
    check (scope in ('exercise','set','last_set')),
  set_index int check (set_index is null or set_index >= 1),
  params jsonb not null default '{}'::jsonb,
  position int not null default 0,
  unique (item_id, technique_id)
);

create table public.plan_day_own_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  day_id uuid not null references public.plan_days (id) on delete cascade,
  kind text not null check (kind in ('aerobico','alongamento')),
  name text not null,
  minutes int check (minutes is null or minutes >= 0),
  note text not null default '',
  position int not null default 0
);

create index plan_weeks_plan_idx on public.plan_weeks (plan_id);
create index plan_days_plan_idx on public.plan_days (plan_id);
create index plan_items_plan_idx on public.plan_items (plan_id);
create index plan_items_day_idx on public.plan_items (day_id, position);
create index plan_item_techniques_item_idx on public.plan_item_techniques (item_id);
create index plan_day_own_items_day_idx on public.plan_day_own_items (day_id);

-- Payload das planilhas migradas do dono inicial. Sem grant e sem política:
-- só a função de importação (security definer) lê.
create table public.plan_seed_payload (
  id int primary key,
  payload jsonb not null
);
alter table public.plan_seed_payload enable row level security;

create or replace function public.owns_plan(p_plan_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plans where id = p_plan_id and owner_id = auth.uid());
$$;

create or replace function public.plan_editable(p_plan_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plans
                 where id = p_plan_id and owner_id = auth.uid() and not readonly);
$$;

alter table public.plans enable row level security;
alter table public.plan_weeks enable row level security;
alter table public.plan_days enable row level security;
alter table public.plan_items enable row level security;
alter table public.plan_item_techniques enable row level security;
alter table public.plan_day_own_items enable row level security;

create policy "plans: ler as próprias" on public.plans for select
  using (owner_id = auth.uid());
create policy "plans: criar própria editável" on public.plans for insert
  with check (owner_id = auth.uid() and not readonly and seed_key is null);
create policy "plans: atualizar própria editável" on public.plans for update
  using (owner_id = auth.uid() and not readonly)
  with check (owner_id = auth.uid() and not readonly);
create policy "plans: excluir própria editável" on public.plans for delete
  using (owner_id = auth.uid() and not readonly);

-- Tabelas filhas: leitura do dono; escrita só em planilha editável.
-- É isso que torna a migrada somente leitura no banco, não só na tela.
do $$
declare t text;
begin
  foreach t in array array['plan_weeks','plan_days','plan_items','plan_item_techniques','plan_day_own_items']
  loop
    execute format('create policy "%s: ler do dono" on public.%I for select using (public.owns_plan(plan_id))', t, t);
    execute format('create policy "%s: inserir em editável" on public.%I for insert with check (public.plan_editable(plan_id))', t, t);
    execute format('create policy "%s: atualizar em editável" on public.%I for update using (public.plan_editable(plan_id)) with check (public.plan_editable(plan_id))', t, t);
    execute format('create policy "%s: excluir em editável" on public.%I for delete using (public.plan_editable(plan_id))', t, t);
  end loop;
end $$;

grant select, insert, update, delete on public.plans, public.plan_weeks,
  public.plan_days, public.plan_items, public.plan_item_techniques,
  public.plan_day_own_items to authenticated;
grant execute on function public.owns_plan(uuid), public.plan_editable(uuid) to authenticated;

-- Clone: cópia editável completa (semanas, dias, itens, técnicas, itens
-- próprios). Só o dono clona a própria planilha, inclusive a somente leitura.
create or replace function public.clone_plan(p_plan_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_new uuid; v_week record; v_day record; v_item record;
  v_new_week uuid; v_new_day uuid; v_new_item uuid;
begin
  if not public.owns_plan(p_plan_id) then
    raise exception 'planilha não encontrada';
  end if;
  insert into public.plans (owner_id, name, readonly, draft, availability)
  select owner_id, coalesce(nullif(trim(p_name), ''), name || ' (cópia)'),
         false, true, 'available'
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
          group_key, group_kind, group_rest_sec)
        values (v_new, v_new_day, v_item.exercise_id, v_item.display_name,
          v_item.position, v_item.sets, v_item.reps_label, v_item.rest_min,
          v_item.rest_max, v_item.variation, v_item.note, v_item.group_key,
          v_item.group_kind, v_item.group_rest_sec)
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
grant execute on function public.clone_plan(uuid, text) to authenticated;

-- Importação das planilhas migradas do dono inicial, no primeiro acesso
-- dele (a migração não presume o UUID). Idempotente por seed_key: rodar
-- de novo não duplica. Para qualquer outro usuário, não faz nada.
create or replace function public.import_seed_plans()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_payload jsonb; v_plan jsonb; v_week jsonb; v_day jsonb; v_item jsonb;
  v_own jsonb; v_tech jsonb;
  v_plan_id uuid; v_week_id uuid; v_day_id uuid; v_item_id uuid;
  v_count int := 0; v_pos int;
begin
  if v_email <> 'jonatashille@gmail.com' then return 0; end if;
  if not exists (select 1 from public.invites
                 where email = v_email and status = 'approved') then return 0; end if;
  select payload into v_payload from public.plan_seed_payload where id = 1;
  if v_payload is null then return 0; end if;
  for v_plan in select * from jsonb_array_elements(v_payload) loop
    if exists (select 1 from public.plans
               where owner_id = auth.uid() and seed_key = v_plan ->> 'k') then
      continue;
    end if;
    insert into public.plans (owner_id, name, readonly, draft, availability, seed_key)
    values (auth.uid(), v_plan ->> 'n', true, false,
            coalesce(v_plan ->> 'a', 'available'), v_plan ->> 'k')
    returning id into v_plan_id;
    v_count := v_count + 1;
    for v_week in select * from jsonb_array_elements(coalesce(v_plan -> 'w', '[]'::jsonb)) loop
      insert into public.plan_weeks (plan_id, week_number)
      values (v_plan_id, (v_week ->> 'n')::int) returning id into v_week_id;
      v_pos := 0;
      for v_day in select * from jsonb_array_elements(coalesce(v_week -> 'd', '[]'::jsonb)) loop
        insert into public.plan_days (plan_id, week_id, day_key, focus, position)
        values (v_plan_id, v_week_id, v_day ->> 'k', coalesce(v_day ->> 'f', ''), v_pos)
        returning id into v_day_id;
        v_pos := v_pos + 1;
        for v_item in select * from jsonb_array_elements(coalesce(v_day -> 'i', '[]'::jsonb)) loop
          insert into public.plan_items (plan_id, day_id, exercise_id, display_name,
            position, sets, reps_label, rest_min, rest_max, variation, note,
            group_key, group_kind, group_rest_sec)
          values (v_plan_id, v_day_id, (v_item ->> 'e')::bigint,
            coalesce(v_item ->> 'd', ''), coalesce((v_item ->> 'p')::int, 0),
            (v_item ->> 's')::int, coalesce(v_item ->> 'r', ''),
            (v_item ->> 'rn')::int, (v_item ->> 'rx')::int,
            coalesce(v_item ->> 'v', ''), coalesce(v_item ->> 'note', ''),
            v_item ->> 'g', v_item ->> 'gk', (v_item ->> 'gr')::int)
          returning id into v_item_id;
          for v_tech in select * from jsonb_array_elements(coalesce(v_item -> 't', '[]'::jsonb)) loop
            insert into public.plan_item_techniques (plan_id, item_id, technique_id,
              scope, set_index, params, position)
            values (v_plan_id, v_item_id, (v_tech ->> 0)::bigint,
              coalesce(v_tech ->> 1, 'exercise'), (v_tech ->> 2)::int,
              coalesce(v_tech -> 3, '{}'::jsonb),
              coalesce((v_tech ->> 4)::int, 0));
          end loop;
        end loop;
        for v_own in select * from jsonb_array_elements(coalesce(v_day -> 'o', '[]'::jsonb)) loop
          insert into public.plan_day_own_items (plan_id, day_id, kind, name, minutes, note, position)
          values (v_plan_id, v_day_id, v_own ->> 'kind', v_own ->> 'name',
                  (v_own ->> 'minutes')::int, coalesce(v_own ->> 'note', ''),
                  coalesce((v_own ->> 'p')::int, 0));
        end loop;
      end loop;
    end loop;
  end loop;
  return v_count;
end $$;
grant execute on function public.import_seed_plans() to authenticated;
