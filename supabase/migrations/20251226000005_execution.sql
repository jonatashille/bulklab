-- Bloco 3: execução e registro, privados por usuário.
-- A planilha modelo não tem datas; a execução tem datas planejadas
-- recalculáveis e a data real de cada registro separada. IDs gerados
-- pelo cliente (uuid) para o registro offline sincronizar depois com
-- upsert idempotente, sem duplicar.

create table public.executions (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed')),
  started_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Só uma execução ativa por usuário, garantido no banco.
create unique index executions_one_active_idx
  on public.executions (owner_id) where status = 'active';

create table public.execution_days (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  execution_id uuid not null references public.executions (id) on delete cascade,
  plan_day_id uuid not null references public.plan_days (id) on delete cascade,
  week_number int not null check (week_number >= 1),
  day_key text not null check (day_key in ('dom','seg','ter','qua','qui','sex','sab')),
  planned_date date not null,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'incomplete', 'skipped')),
  comment text not null default '',
  closed_at timestamptz,
  unique (execution_id, plan_day_id)
);

create table public.execution_records (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  execution_day_id uuid not null references public.execution_days (id) on delete cascade,
  plan_item_id uuid not null references public.plan_items (id) on delete cascade,
  exercise_id bigint not null references public.exercises (id),
  status text not null default 'done' check (status in ('done', 'skipped')),
  -- Técnicas realmente feitas: [{id, name, kind, params}], máx. 3 e só
  -- 1 estrutural (regra validada no cliente/core; o banco limita o tamanho).
  techniques jsonb not null default '[]'::jsonb
    check (jsonb_typeof(techniques) = 'array' and jsonb_array_length(techniques) <= 3),
  -- Séries: [{kind, reps, loadKg, drops: [{reps, loadKg, pauseSec}]}]
  sets jsonb not null default '[]'::jsonb check (jsonb_typeof(sets) = 'array'),
  comment text not null default '',
  recorded_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (execution_day_id, plan_item_id)
);

create table public.execution_own_items (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  execution_day_id uuid not null references public.execution_days (id) on delete cascade,
  plan_own_item_id uuid references public.plan_day_own_items (id) on delete cascade,
  kind text not null check (kind in ('aerobico', 'alongamento')),
  name text not null,
  minutes int check (minutes is null or minutes >= 0),
  done boolean not null default false,
  position int not null default 0
);

create index executions_owner_idx on public.executions (owner_id, status);
create index execution_days_execution_idx
  on public.execution_days (execution_id, week_number, planned_date);
create index execution_records_day_idx on public.execution_records (execution_day_id);
create index execution_records_exercise_idx
  on public.execution_records (owner_id, exercise_id, recorded_on desc);
create index execution_own_items_day_idx on public.execution_own_items (execution_day_id);

alter table public.executions enable row level security;
alter table public.execution_days enable row level security;
alter table public.execution_records enable row level security;
alter table public.execution_own_items enable row level security;

-- Dono lê e escreve só o que é dele, mesmo chamando a API diretamente.
do $$
declare t text;
begin
  foreach t in array array['executions','execution_days','execution_records','execution_own_items']
  loop
    execute format('create policy "%s: ler do dono" on public.%I for select using (owner_id = auth.uid())', t, t);
    execute format('create policy "%s: inserir do dono" on public.%I for insert with check (owner_id = auth.uid())', t, t);
    execute format('create policy "%s: atualizar do dono" on public.%I for update using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t, t);
    execute format('create policy "%s: excluir do dono" on public.%I for delete using (owner_id = auth.uid())', t, t);
  end loop;
end $$;

grant select, insert, update, delete on public.executions,
  public.execution_days, public.execution_records,
  public.execution_own_items to authenticated;
