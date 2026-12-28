-- Gestão de planilhas (28/12/2026): modelo é só para ver e servir de
-- base; quem inicia execução é a planilha própria, criada a partir do
-- modelo com nome próprio e único entre as planilhas da pessoa. Uma
-- execução ativa por vez; iniciar/pausar/retomar/trocar/arquivar é
-- gestão da área Planilhas (RPCs transacionais abaixo). Histórico de
-- cargas é do exercício, para sempre: nada aqui apaga registro, e
-- planilha/execução com histórico não se apaga — arquiva-se.
-- Idempotente e genérica, sem dado pessoal: reaplicar não duplica
-- nem renomeia de novo o que já está certo.

-- ------------------------------------------------------------------
-- Nome normalizado: pontas aparadas, espaços colapsados, caixa
-- ignorada. O cliente (core) ignora acento também; aqui a trava é
-- esta, e a fina é a do cliente.
-- ------------------------------------------------------------------
create or replace function public.clean_plan_name(p_name text)
returns text language sql immutable as $$
  select regexp_replace(
           regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'),
           '^ | $', '', 'g');
$$;

create or replace function public.normalize_plan_name(p_name text)
returns text language sql immutable as $$
  select lower(public.clean_plan_name(p_name));
$$;

grant execute on function public.clean_plan_name(text),
  public.normalize_plan_name(text) to authenticated;

-- Nome livre para o dono a partir do desejado: o desejado limpo, ou
-- com sufixo " 2", " 3"… Compara contra TODAS as planilhas do dono
-- (modelo e própria), para a lista nunca ter dois nomes iguais.
-- Uso interno (clone e reparo de duplicados): sem grant para
-- authenticated, para não virar oráculo de nomes de outra pessoa.
create or replace function public.suggest_unique_plan_name(
  p_owner_id uuid, p_desired text, p_exclude_plan_id uuid default null)
returns text language plpgsql stable security definer
set search_path = public as $$
declare
  v_base text := public.clean_plan_name(p_desired);
  v_candidate text;
  v_n int := 2;
begin
  if v_base = '' then v_base := 'Planilha'; end if;
  v_candidate := v_base;
  while exists (
    select 1 from public.plans
     where owner_id = p_owner_id
       and (p_exclude_plan_id is null or id <> p_exclude_plan_id)
       and public.normalize_plan_name(name)
           = public.normalize_plan_name(v_candidate)
  ) loop
    v_candidate := v_base || ' ' || v_n;
    v_n := v_n + 1;
  end loop;
  return v_candidate;
end $$;
revoke all on function public.suggest_unique_plan_name(uuid, text, uuid)
  from public;

-- ------------------------------------------------------------------
-- plans.kind ('model' | 'own') e plans.archived_at.
-- Backfill: somente leitura ou vinda de seed é modelo; o resto é
-- própria. Modelo é somente leitura; própria é editável.
-- ------------------------------------------------------------------
alter table public.plans add column if not exists kind text;
alter table public.plans add column if not exists archived_at timestamptz;

update public.plans
   set kind = case when readonly or seed_key is not null
                   then 'model' else 'own' end
 where kind is null or kind not in ('model', 'own');

update public.plans
   set readonly = (kind = 'model')
 where readonly is distinct from (kind = 'model');

alter table public.plans alter column kind set default 'own';
alter table public.plans alter column kind set not null;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'plans_kind_check'
                    and conrelid = 'public.plans'::regclass) then
    alter table public.plans
      add constraint plans_kind_check check (kind in ('model', 'own'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'plans_kind_readonly_check'
                    and conrelid = 'public.plans'::regclass) then
    alter table public.plans
      add constraint plans_kind_readonly_check
      check ((kind = 'model' and readonly)
             or (kind = 'own' and not readonly));
  end if;
end $$;

-- Execução arquivada: sai da gestão sem apagar registro nenhum.
alter table public.executions
  drop constraint if exists executions_status_check;
alter table public.executions
  add constraint executions_status_check
  check (status in ('active', 'paused', 'completed', 'archived'));

-- ------------------------------------------------------------------
-- Reparos seguros de execução, sem apagar nada e sem autoativar
-- pausada (sem certeza, não se inventa execução ativa):
-- 1. ativa cujo dono difere do dono da planilha vira arquivada
--    (registros preservados, etiqueta de origem intacta);
-- 2. planilha arquivada com execução ativa é desarquivada
--    (em uso vence o arquivamento).
-- ------------------------------------------------------------------
update public.executions e
   set status = 'archived', updated_at = now()
  from public.plans p
 where p.id = e.plan_id
   and e.status = 'active'
   and p.owner_id <> e.owner_id;

update public.plans p
   set archived_at = null, updated_at = now()
 where p.archived_at is not null
   and exists (select 1 from public.executions e
                where e.plan_id = p.id and e.status = 'active');

-- ------------------------------------------------------------------
-- Nomes duplicados (normalizados) do mesmo dono, entre modelo e
-- própria: quem mantém o nome é, nesta ordem, o modelo, a planilha
-- com mais registros, a de semana fechada mais avançada e a mais
-- antiga. As demais ganham sufixo livre " 2", " 3"… sem apagar
-- nada. Nome em branco também ganha nome utilizável. Depois disto
-- os índices únicos abaixo podem nascer.
-- ------------------------------------------------------------------
do $$
declare
  grp record;
  keeper record;
  dup record;
  base_name text;
  new_name text;
begin
  for grp in
    select owner_id, norm
      from (select owner_id,
                   public.normalize_plan_name(name) as norm
              from public.plans) s
     group by owner_id, norm
    having count(*) > 1 or norm = ''
  loop
    select p.id, p.name
      into keeper
      from public.plans p
     where p.owner_id = grp.owner_id
       and public.normalize_plan_name(p.name) = grp.norm
     order by (p.kind = 'model') desc,
              (select count(*)
                 from public.execution_records r
                 join public.execution_days d
                   on d.id = r.execution_day_id
                 join public.executions e on e.id = d.execution_id
                where e.plan_id = p.id
                  and r.status in ('done', 'in_progress')) desc,
              coalesce((select max(d.week_number)
                          from public.execution_days d
                          join public.executions e
                            on e.id = d.execution_id
                         where e.plan_id = p.id
                           and d.status <> 'pending'), 0) desc,
              p.created_at asc, p.id asc
     limit 1;

    base_name := public.clean_plan_name(keeper.name);
    if base_name = '' then
      base_name := 'Planilha';
      new_name := public.suggest_unique_plan_name(
        grp.owner_id, base_name, keeper.id);
      update public.plans
         set name = new_name, updated_at = now()
       where id = keeper.id;
      raise notice 'gestao: planilha % sem nome renomeada', keeper.id;
    end if;

    for dup in
      select id from public.plans
       where owner_id = grp.owner_id
         and public.normalize_plan_name(name) = grp.norm
         and id <> keeper.id
       order by created_at asc, id asc
    loop
      new_name := public.suggest_unique_plan_name(
        grp.owner_id, base_name, dup.id);
      update public.plans
         set name = new_name, updated_at = now()
       where id = dup.id;
      raise notice 'gestao: planilha duplicada % renomeada', dup.id;
    end loop;
  end loop;
end $$;

-- Nome em branco não entra mais; nome único normalizado por dono
-- dentro de cada tipo, arquivadas incluídas. (Entre tipos, a trava
-- da própria é o trigger abaixo; modelo de seed não colide com
-- própria existente para a importação não falhar inteira.)
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'plans_name_not_blank_check'
                    and conrelid = 'public.plans'::regclass) then
    alter table public.plans
      add constraint plans_name_not_blank_check check (name ~ '\S');
  end if;
end $$;

create unique index if not exists plans_owner_own_name_norm_idx
  on public.plans (owner_id, public.normalize_plan_name(name))
  where kind = 'own';
create unique index if not exists plans_owner_model_name_norm_idx
  on public.plans (owner_id, public.normalize_plan_name(name))
  where kind = 'model';
create index if not exists executions_plan_idx
  on public.executions (plan_id);

-- ------------------------------------------------------------------
-- Editável é só planilha própria não arquivada do dono. As políticas
-- das tabelas filhas já chamam plan_editable; a definição nova
-- aperta todas de uma vez (modelo e arquivada congelam a estrutura).
-- ------------------------------------------------------------------
create or replace function public.plan_editable(p_plan_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from public.plans
                  where id = p_plan_id and owner_id = auth.uid()
                    and kind = 'own' and archived_at is null);
$$;

-- Existência de execução/registro enxergando além da RLS de quem
-- pergunta, para apagar planilha/execução não apagar histórico de
-- ninguém por cascata.
create or replace function public.plan_has_executions(p_plan_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from public.executions where plan_id = p_plan_id);
$$;

create or replace function public.execution_has_records(p_execution_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from public.execution_records r
      join public.execution_days d on d.id = r.execution_day_id
     where d.execution_id = p_execution_id);
$$;

grant execute on function public.owns_plan(uuid),
  public.plan_editable(uuid), public.plan_has_executions(uuid),
  public.execution_has_records(uuid) to authenticated;

-- ------------------------------------------------------------------
-- Políticas de plans: ler as próprias; criar/atualizar/apagar só
-- própria. Apagar, só sem nenhuma execução (com histórico, arquiva).
-- Atualizar própria arquivada é permitido (renomear/desarquivar);
-- a estrutura dela segue congelada por plan_editable.
-- ------------------------------------------------------------------
drop policy if exists "plans: ler as próprias" on public.plans;
create policy "plans: ler as próprias" on public.plans for select
  using (owner_id = auth.uid());
drop policy if exists "plans: criar própria editável" on public.plans;
create policy "plans: criar própria editável" on public.plans for insert
  with check (owner_id = auth.uid() and kind = 'own'
              and not readonly and seed_key is null);
drop policy if exists "plans: atualizar própria editável" on public.plans;
create policy "plans: atualizar própria editável" on public.plans for update
  using (owner_id = auth.uid() and kind = 'own')
  with check (owner_id = auth.uid() and kind = 'own'
              and not readonly and seed_key is null);
drop policy if exists "plans: excluir própria editável" on public.plans;
create policy "plans: excluir própria editável" on public.plans for delete
  using (owner_id = auth.uid() and kind = 'own'
         and not public.plan_has_executions(id));

-- ------------------------------------------------------------------
-- Políticas de executions: criar só para planilha própria,
-- disponível e não arquivada do mesmo dono; apagar só não-ativa e
-- sem registro. Ativar é trava do trigger abaixo (a policy de
-- update não enxerga o status antigo, e sincronizar uma execução
-- já ativa antiga não pode travar). Pausar/concluir/arquivar é
-- livre para o dono, inclusive execução antiga de modelo.
-- ------------------------------------------------------------------
drop policy if exists "executions: inserir do dono" on public.executions;
create policy "executions: inserir do dono" on public.executions for insert
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.plans p
                 where p.id = plan_id and p.owner_id = auth.uid()
                   and p.kind = 'own' and p.availability = 'available'
                   and p.archived_at is null));
drop policy if exists "executions: atualizar do dono" on public.executions;
create policy "executions: atualizar do dono" on public.executions for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
drop policy if exists "executions: excluir do dono" on public.executions;
create policy "executions: excluir do dono" on public.executions for delete
  using (owner_id = auth.uid() and status <> 'active'
         and not public.execution_has_records(id));

-- ------------------------------------------------------------------
-- Travas que a RLS sozinha não expressa (valem também para RPC e
-- para qualquer caminho que passe pela tabela):
-- plans: dono/tipo/origem imutáveis; arquivar com execução ativa
-- bloqueado; nome de própria único contra todas as do dono.
-- executions: dono e planilha imutáveis; ativar só própria não
-- arquivada do mesmo dono (atualizar a já ativa não revalida, para
-- pausar/sincronizar nunca travar).
-- ------------------------------------------------------------------
create or replace function public.plans_guard()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_name_changed boolean := tg_op = 'INSERT';
begin
  if tg_op = 'UPDATE' then
    if new.owner_id <> old.owner_id
       or (old.kind is not null and new.kind <> old.kind)
       or new.seed_key is distinct from old.seed_key then
      raise exception 'dono, tipo e origem da planilha não podem mudar';
    end if;
    v_name_changed := new.name is distinct from old.name;
    if old.archived_at is null and new.archived_at is not null
       and exists (select 1 from public.executions
                    where plan_id = new.id and status = 'active') then
      raise exception
        'planilha com execução ativa não pode ser arquivada: pause ou conclua a execução antes';
    end if;
  end if;
  if new.kind = 'own' and v_name_changed
     and exists (select 1 from public.plans
                  where owner_id = new.owner_id and id <> new.id
                    and public.normalize_plan_name(name)
                        = public.normalize_plan_name(new.name)) then
    raise exception 'já existe uma planilha com esse nome';
  end if;
  return new;
end $$;
revoke all on function public.plans_guard() from public;

drop trigger if exists plans_guard_trigger on public.plans;
create trigger plans_guard_trigger
  before insert or update on public.plans
  for each row execute function public.plans_guard();

create or replace function public.executions_guard()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_plan_owner uuid;
  v_plan_kind text;
  v_plan_archived_at timestamptz;
  v_activating boolean := tg_op = 'INSERT';
begin
  if tg_op = 'UPDATE' then
    if new.owner_id <> old.owner_id or new.plan_id <> old.plan_id then
      raise exception 'dono e planilha da execução não podem mudar';
    end if;
    v_activating := old.status <> 'active';
  end if;
  if new.status = 'active' and v_activating then
    select owner_id, kind, archived_at
      into v_plan_owner, v_plan_kind, v_plan_archived_at
      from public.plans where id = new.plan_id;
    if not found or v_plan_owner <> new.owner_id then
      raise exception 'execução ativa precisa ser de planilha do mesmo dono';
    end if;
    if v_plan_kind <> 'own' then
      raise exception
        'planilha modelo não inicia direto: crie uma planilha própria a partir dela';
    end if;
    if v_plan_archived_at is not null then
      raise exception 'planilha arquivada não pode ter execução ativa';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.executions_guard() from public;

drop trigger if exists executions_guard_trigger on public.executions;
create trigger executions_guard_trigger
  before insert or update on public.executions
  for each row execute function public.executions_guard();

-- ------------------------------------------------------------------
-- Clone: nasce planilha própria editável, com a configuração de
-- exibição da planilha e de cada exercício. Nome passado é
-- validado único contra todas as do dono; nome vazio sugere
-- "<modelo> (minha)" a partir de modelo e "<própria> (cópia)" a
-- partir de própria, com sufixo se preciso. Só o dono clona.
-- ------------------------------------------------------------------
create or replace function public.clone_plan(p_plan_id uuid, p_name text)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_source public.plans%rowtype;
  v_name text;
  v_new uuid; v_week record; v_day record; v_item record;
  v_new_week uuid; v_new_day uuid; v_new_item uuid;
begin
  select * into v_source from public.plans
   where id = p_plan_id and owner_id = auth.uid();
  if not found then
    raise exception 'planilha não encontrada';
  end if;
  v_name := public.clean_plan_name(p_name);
  if v_name = '' then
    v_name := public.suggest_unique_plan_name(
      auth.uid(),
      public.clean_plan_name(v_source.name)
        || case when v_source.kind = 'model'
                then ' (minha)' else ' (cópia)' end);
  elsif exists (select 1 from public.plans
                 where owner_id = auth.uid()
                   and public.normalize_plan_name(name)
                       = public.normalize_plan_name(v_name)) then
    raise exception 'já existe uma planilha com esse nome: %', v_name;
  end if;
  insert into public.plans (owner_id, name, kind, readonly, draft,
    availability, seed_key, archived_at, record_display)
  values (auth.uid(), v_name, 'own', false, true, 'available',
          null, null, v_source.record_display)
  returning id into v_new;
  for v_week in select * from public.plan_weeks
                 where plan_id = p_plan_id order by week_number loop
    insert into public.plan_weeks (plan_id, week_number)
    values (v_new, v_week.week_number) returning id into v_new_week;
    for v_day in select * from public.plan_days
                  where week_id = v_week.id order by position loop
      insert into public.plan_days (plan_id, week_id, day_key, focus, position)
      values (v_new, v_new_week, v_day.day_key, v_day.focus, v_day.position)
      returning id into v_new_day;
      for v_item in select * from public.plan_items
                     where day_id = v_day.id order by position loop
        insert into public.plan_items (plan_id, day_id, exercise_id,
          display_name, position, sets, reps_label, rest_min, rest_max,
          variation, note, group_key, group_kind, group_rest_sec,
          record_display)
        values (v_new, v_new_day, v_item.exercise_id, v_item.display_name,
          v_item.position, v_item.sets, v_item.reps_label, v_item.rest_min,
          v_item.rest_max, v_item.variation, v_item.note, v_item.group_key,
          v_item.group_kind, v_item.group_rest_sec, v_item.record_display)
        returning id into v_new_item;
        insert into public.plan_item_techniques (plan_id, item_id,
          technique_id, scope, set_index, params, position)
        select v_new, v_new_item, technique_id, scope, set_index, params,
               position
          from public.plan_item_techniques where item_id = v_item.id;
      end loop;
      insert into public.plan_day_own_items (plan_id, day_id, kind, name,
        minutes, note, position)
      select v_new, v_new_day, kind, name, minutes, note, position
        from public.plan_day_own_items where day_id = v_day.id;
    end loop;
  end loop;
  return v_new;
end $$;

-- Importação das planilhas migradas: mesmo comportamento de antes,
-- agora nascendo kind = 'model' (somente leitura, só para ver e
-- servir de base para planilha própria).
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
    insert into public.plans (owner_id, name, kind, readonly, draft,
      availability, seed_key)
    values (auth.uid(), v_plan ->> 'n', 'model', true, false,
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

-- ------------------------------------------------------------------
-- Iniciar execução (área Planilhas), transacional: valida dono,
-- modelo/arquivada/indisponível, execução ativa na mesma planilha e
-- em outra (pausa a atual só se p_pause_current). Cria a execução
-- ativa, os dias com a mesma regra de data do core (semana 1 a
-- partir da data de início, cada dia no seu dia da semana) e os
-- itens próprios copiados. Retorna o id da execução.
-- ------------------------------------------------------------------
create or replace function public.start_execution(
  p_plan_id uuid, p_started_on date, p_pause_current boolean)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_plan public.plans%rowtype;
  v_execution_id uuid := gen_random_uuid();
  v_day record;
  v_execution_day_id uuid;
  v_day_index int;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  if p_started_on is null then
    raise exception 'informe a data de início';
  end if;
  select * into v_plan from public.plans
   where id = p_plan_id and owner_id = auth.uid()
   for update;
  if not found then
    raise exception 'planilha não encontrada';
  end if;
  if v_plan.kind <> 'own' then
    raise exception
      'planilha modelo não inicia direto: crie uma planilha própria a partir dela';
  end if;
  if v_plan.archived_at is not null then
    raise exception 'planilha arquivada não pode iniciar execução';
  end if;
  if v_plan.availability <> 'available' then
    raise exception 'planilha indisponível não pode iniciar execução';
  end if;

  perform 1 from public.executions
   where owner_id = auth.uid() and status = 'active'
   for update;
  if exists (select 1 from public.executions
              where owner_id = auth.uid() and status = 'active'
                and plan_id = p_plan_id) then
    raise exception 'esta planilha já tem uma execução ativa';
  end if;
  if exists (select 1 from public.executions
              where owner_id = auth.uid() and status = 'active')
     and not coalesce(p_pause_current, false) then
    raise exception
      'já existe uma execução ativa em outra planilha: pause a atual para trocar';
  end if;

  update public.executions
     set status = 'paused', updated_at = now()
   where owner_id = auth.uid() and status = 'active';

  insert into public.executions (id, owner_id, plan_id, status, started_on)
  values (v_execution_id, auth.uid(), p_plan_id, 'active', p_started_on);

  for v_day in
    select d.id as plan_day_id, w.week_number, d.day_key
      from public.plan_days d
      join public.plan_weeks w on w.id = d.week_id
     where d.plan_id = p_plan_id
     order by w.week_number, d.position
  loop
    v_day_index := case v_day.day_key
      when 'dom' then 0 when 'seg' then 1 when 'ter' then 2
      when 'qua' then 3 when 'qui' then 4 when 'sex' then 5
      else 6 end;
    v_execution_day_id := gen_random_uuid();
    insert into public.execution_days (id, owner_id, execution_id,
      plan_day_id, week_number, day_key, planned_date, status)
    values (v_execution_day_id, auth.uid(), v_execution_id,
      v_day.plan_day_id, v_day.week_number, v_day.day_key,
      p_started_on
        + ((v_day.week_number - 1) * 7
           + ((v_day_index - extract(dow from p_started_on)::int + 7) % 7)),
      'pending');
    insert into public.execution_own_items (id, owner_id,
      execution_day_id, plan_own_item_id, kind, name, minutes, done,
      position)
    select gen_random_uuid(), auth.uid(), v_execution_day_id, id, kind,
           name, minutes, false, position
      from public.plan_day_own_items
     where day_id = v_day.plan_day_id;
  end loop;

  return v_execution_id;
end $$;

-- ------------------------------------------------------------------
-- Mudar o estado da execução (área Planilhas), transacional:
-- ativar pausa as outras antes, na mesma transação, e só vale para
-- planilha própria não arquivada do dono; pausar, concluir e
-- arquivar é livre para o dono. Retorna o id da execução.
-- ------------------------------------------------------------------
create or replace function public.set_execution_status(
  p_execution_id uuid, p_status text)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_execution public.executions%rowtype;
  v_plan_owner uuid;
  v_plan_kind text;
  v_plan_archived_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  if p_status is null
     or p_status not in ('active', 'paused', 'completed', 'archived') then
    raise exception 'status de execução inválido: %', coalesce(p_status, '');
  end if;
  select * into v_execution from public.executions
   where id = p_execution_id and owner_id = auth.uid()
   for update;
  if not found then
    raise exception 'execução não encontrada';
  end if;

  if p_status = 'active' then
    select owner_id, kind, archived_at
      into v_plan_owner, v_plan_kind, v_plan_archived_at
      from public.plans where id = v_execution.plan_id;
    if not found or v_plan_owner <> auth.uid() then
      raise exception 'execução ativa precisa ser de planilha do mesmo dono';
    end if;
    if v_plan_kind <> 'own' then
      raise exception
        'planilha modelo não inicia direto: crie uma planilha própria a partir dela';
    end if;
    if v_plan_archived_at is not null then
      raise exception 'planilha arquivada não pode ter execução ativa';
    end if;
    perform 1 from public.executions
     where owner_id = auth.uid() and status = 'active'
       and id <> p_execution_id
     for update;
    update public.executions
       set status = 'paused', updated_at = now()
     where owner_id = auth.uid() and status = 'active'
       and id <> p_execution_id;
  end if;

  update public.executions
     set status = p_status, updated_at = now()
   where id = p_execution_id;
  return p_execution_id;
end $$;

revoke all on function public.clone_plan(uuid, text),
  public.import_seed_plans(),
  public.start_execution(uuid, date, boolean),
  public.set_execution_status(uuid, text) from public;
grant execute on function public.clone_plan(uuid, text),
  public.import_seed_plans(),
  public.start_execution(uuid, date, boolean),
  public.set_execution_status(uuid, text) to authenticated;

-- ------------------------------------------------------------------
-- Conferência final: nenhum nome duplicado normalizado do mesmo
-- dono (entre tipos inclusive), nenhum nome em branco, nenhuma
-- execução ativa de dono divergente ou em planilha arquivada.
-- Execução ativa antiga em modelo não é mexida: em uso vence, e a
-- trava vale para iniciar/retomar daqui em diante.
-- ------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
      from (select owner_id,
                   public.normalize_plan_name(name) as norm
              from public.plans) s
     group by owner_id, norm
    having count(*) > 1 or norm = ''
  ) then
    raise exception 'ainda restam planilhas com nome duplicado ou em branco';
  end if;
  if exists (
    select 1 from public.executions e
      join public.plans p on p.id = e.plan_id
     where e.status = 'active'
       and (p.owner_id <> e.owner_id or p.archived_at is not null)
  ) then
    raise exception
      'ainda resta execução ativa de dono divergente ou em planilha arquivada';
  end if;
end $$;
