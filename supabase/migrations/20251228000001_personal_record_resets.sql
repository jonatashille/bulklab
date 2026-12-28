-- Bloco 4: reset da carga máxima por combinação exata de técnicas.
-- Resetar não apaga histórico: grava o instante do reset e a máxima
-- passa a contar só registros depois dele. Uma linha por
-- dono+exercício+combinação; resetar de novo atualiza o instante
-- (upsert idempotente, como o resto da fila offline).

create table public.personal_record_resets (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  exercise_id bigint not null references public.exercises (id),
  -- Chave da combinação exata: ids das técnicas ordenados, ex. "2+5";
  -- "" é sem técnica.
  technique_combo text not null default '',
  reset_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, exercise_id, technique_combo)
);

create index personal_record_resets_owner_idx
  on public.personal_record_resets (owner_id, exercise_id);

alter table public.personal_record_resets enable row level security;

-- Dono lê e escreve só o que é dele, mesmo chamando a API diretamente.
create policy "personal_record_resets: ler do dono"
  on public.personal_record_resets for select
  using (owner_id = auth.uid());
create policy "personal_record_resets: inserir do dono"
  on public.personal_record_resets for insert
  with check (owner_id = auth.uid());
create policy "personal_record_resets: atualizar do dono"
  on public.personal_record_resets for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "personal_record_resets: excluir do dono"
  on public.personal_record_resets for delete
  using (owner_id = auth.uid());

grant select, insert, update, delete
  on public.personal_record_resets to authenticated;
