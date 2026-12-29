-- Modelos pessoal x global (29/12/2026, proposta aprovada por
-- Jonatas): uso pessoal, ele escolhe o que compartilhar. Modelo
-- pessoal só o dono vê; modelo global todo usuário convidado vê e
-- clona, assinado "por <nome da conta de quem criou>". O dono cria
-- modelo do zero, publica uma planilha própria como modelo (só a
-- prescrição, registro nenhum vai junto), edita o próprio modelo e
-- liga/desliga o global quando quiser — desligar ou excluir não
-- toca em cópia já clonada. Quem clona recebe planilha própria e
-- nunca edita o original. Modelos de seed viram globais do dono que
-- os importou (o admin), editáveis por ele.
--
-- Produção nova: antes do primeiro login do dono não há modelo de
-- seed nenhum; no login dele, import_seed_plans cria os modelos já
-- globais e dele. Admin (app_admins) continua sendo só para
-- convites — dono do modelo é quem o criou.
-- Idempotente: reaplicar não desfaz um global desligado na mão
-- (o backfill do seed só pega modelo ainda sem autor gravado).

alter table public.plans
  add column if not exists visibility text not null default 'personal';
alter table public.plans
  add column if not exists author_name text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'plans_visibility_check'
                    and conrelid = 'public.plans'::regclass) then
    alter table public.plans
      add constraint plans_visibility_check
      check (visibility in ('personal', 'global'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'plans_own_personal_check'
                    and conrelid = 'public.plans'::regclass) then
    alter table public.plans
      add constraint plans_own_personal_check
      check (kind = 'model' or visibility = 'personal');
  end if;
end $$;

-- Modelo deixou de ser somente leitura para o dono: readonly vira
-- coluna legada sempre falsa; quem pode ler/editar é a RLS abaixo.
alter table public.plans
  drop constraint if exists plans_kind_readonly_check;
update public.plans set readonly = false where readonly;

-- Nome da conta de quem está na sessão, para a assinatura "por X":
-- metadados do login Google, depois o perfil. Sem nome utilizável,
-- null (a tela não inventa assinatura).
create or replace function public.current_author_name()
returns text language sql stable security definer
set search_path = public as $$
  select nullif(trim(coalesce(
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''),
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'name'), ''),
    nullif(trim(concat_ws(' ',
      nullif(trim(auth.jwt() -> 'user_metadata' ->> 'given_name'), ''),
      nullif(trim(auth.jwt() -> 'user_metadata' ->> 'family_name'), ''))), ''),
    (select nullif(trim(display_name), '') from public.profiles
      where id = auth.uid())
  )), '');
$$;
revoke all on function public.current_author_name() from public, anon;
grant execute on function public.current_author_name() to authenticated;

-- Seed vira global do dono, com autor da conta dele.
update public.plans p
   set visibility = 'global',
       author_name = coalesce(
         p.author_name,
         (select nullif(trim(coalesce(
                    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
                    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
                    nullif(trim(concat_ws(' ',
                      nullif(trim(u.raw_user_meta_data ->> 'given_name'), ''),
                      nullif(trim(u.raw_user_meta_data ->> 'family_name'), ''))), '')
                  )), '')
            from auth.users u where u.id = p.owner_id),
         (select nullif(trim(display_name), '') from public.profiles
           where id = p.owner_id)),
       updated_at = now()
 where p.kind = 'model'
   and p.seed_key is not null
   and p.visibility = 'personal'
   and p.author_name is null
   and p.deleted_at is null;

-- Visível para quem pergunta: a própria, ou modelo global vivo de
-- outra pessoa. Editável: só o dono, própria ou modelo dele, fora
-- arquivada/excluída.
create or replace function public.plan_visible(p_plan_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from public.plans
                  where id = p_plan_id
                    and (owner_id = auth.uid()
                         or (kind = 'model' and visibility = 'global'
                             and archived_at is null
                             and deleted_at is null)));
$$;

create or replace function public.plan_editable(p_plan_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from public.plans
                  where id = p_plan_id and owner_id = auth.uid()
                    and archived_at is null and deleted_at is null);
$$;

grant execute on function public.plan_visible(uuid),
  public.plan_editable(uuid) to authenticated;

-- Políticas de plans: ler as próprias e os modelos globais vivos;
-- criar própria ou modelo (pessoal/global) só para si; atualizar e
-- apagar direto só o dono. Publicar/alternar/excluir pela gestão
-- passa pelas RPCs abaixo.
drop policy if exists "plans: ler as próprias" on public.plans;
create policy "plans: ler próprias e modelos globais" on public.plans
  for select
  using (owner_id = auth.uid()
         or (kind = 'model' and visibility = 'global'
             and archived_at is null and deleted_at is null));
drop policy if exists "plans: criar própria editável" on public.plans;
create policy "plans: criar própria ou modelo" on public.plans
  for insert
  with check (owner_id = auth.uid() and not readonly
              and seed_key is null
              and (kind = 'model' or visibility = 'personal'));
drop policy if exists "plans: atualizar própria editável" on public.plans;
create policy "plans: atualizar do dono" on public.plans for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and not readonly);
drop policy if exists "plans: excluir própria editável" on public.plans;
create policy "plans: excluir do dono sem execução" on public.plans
  for delete
  using (owner_id = auth.uid()
         and not public.plan_has_executions(id));

-- Tabelas filhas: leitura de planilha visível (própria ou modelo
-- global); escrita só em planilha editável do dono. É isso que
-- torna o modelo de outra pessoa somente leitura no banco.
do $$
declare t text;
begin
  foreach t in array array['plan_weeks','plan_days','plan_items',
                           'plan_item_techniques','plan_day_own_items']
  loop
    execute format('drop policy if exists "%s: ler do dono" on public.%I', t, t);
    execute format(
      'create policy "%s: ler de planilha visível" on public.%I '
      'for select using (public.plan_visible(plan_id))', t, t);
    execute format('drop policy if exists "%s: inserir em editável" on public.%I', t, t);
    execute format(
      'create policy "%s: inserir em editável" on public.%I '
      'for insert with check (public.plan_editable(plan_id))', t, t);
    execute format('drop policy if exists "%s: atualizar em editável" on public.%I', t, t);
    execute format(
      'create policy "%s: atualizar em editável" on public.%I '
      'for update using (public.plan_editable(plan_id)) '
      'with check (public.plan_editable(plan_id))', t, t);
    execute format('drop policy if exists "%s: excluir em editável" on public.%I', t, t);
    execute format(
      'create policy "%s: excluir em editável" on public.%I '
      'for delete using (public.plan_editable(plan_id))', t, t);
  end loop;
end $$;

-- Travas da tabela: dono/tipo/origem imutáveis; arquivar com
-- execução ativa bloqueado; nome único entre as planilhas do mesmo
-- dono (modelo global de outra pessoa pode ter o mesmo nome — a
-- assinatura diferencia); autor é sempre o nome da conta da
-- sessão, nunca texto livre de quem chama; própria é pessoal e
-- readonly é legado falso.
create or replace function public.plans_guard()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_name_changed boolean := tg_op = 'INSERT';
  v_author text;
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
  -- Importação de seed não colide com própria existente de mesmo
  -- nome, para a importação não falhar inteira.
  if v_name_changed
     and not (tg_op = 'INSERT' and new.kind = 'model'
              and new.seed_key is not null)
     and exists (select 1 from public.plans
                  where owner_id = new.owner_id and id <> new.id
                    and public.normalize_plan_name(name)
                        = public.normalize_plan_name(new.name)) then
    raise exception 'já existe uma planilha com esse nome';
  end if;
  if new.kind = 'own' then
    new.visibility := 'personal';
  end if;
  new.readonly := false;
  if auth.uid() is not null and new.owner_id = auth.uid() then
    v_author := public.current_author_name();
    if v_author is not null then
      new.author_name := v_author;
    elsif tg_op = 'INSERT' then
      new.author_name := null;
    else
      new.author_name := old.author_name;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.plans_guard() from public;

-- Cópia da prescrição (semanas, dias, itens, técnicas, itens
-- próprios e configuração de exibição) para uma planilha nova já
-- criada. Registro nenhum mora nessas tabelas: publicar/clonar
-- nunca leva histórico junto. Uso interno das RPCs.
create or replace function public.copy_plan_structure(
  p_source_id uuid, p_new_id uuid)
returns void language plpgsql security definer
set search_path = public as $$
declare
  v_week record; v_day record; v_item record;
  v_new_week uuid; v_new_day uuid; v_new_item uuid;
begin
  for v_week in select * from public.plan_weeks
                 where plan_id = p_source_id order by week_number loop
    insert into public.plan_weeks (plan_id, week_number)
    values (p_new_id, v_week.week_number) returning id into v_new_week;
    for v_day in select * from public.plan_days
                  where week_id = v_week.id order by position loop
      insert into public.plan_days (plan_id, week_id, day_key, focus, position)
      values (p_new_id, v_new_week, v_day.day_key, v_day.focus, v_day.position)
      returning id into v_new_day;
      for v_item in select * from public.plan_items
                     where day_id = v_day.id order by position loop
        insert into public.plan_items (plan_id, day_id, exercise_id,
          display_name, position, sets, reps_label, rest_min, rest_max,
          variation, note, group_key, group_kind, group_rest_sec,
          record_display)
        values (p_new_id, v_new_day, v_item.exercise_id, v_item.display_name,
          v_item.position, v_item.sets, v_item.reps_label, v_item.rest_min,
          v_item.rest_max, v_item.variation, v_item.note, v_item.group_key,
          v_item.group_kind, v_item.group_rest_sec, v_item.record_display)
        returning id into v_new_item;
        insert into public.plan_item_techniques (plan_id, item_id,
          technique_id, scope, set_index, params, position)
        select p_new_id, v_new_item, technique_id, scope, set_index, params,
               position
          from public.plan_item_techniques where item_id = v_item.id;
      end loop;
      insert into public.plan_day_own_items (plan_id, day_id, kind, name,
        minutes, note, position)
      select p_new_id, v_new_day, kind, name, minutes, note, position
        from public.plan_day_own_items where day_id = v_day.id;
    end loop;
  end loop;
end $$;
revoke all on function public.copy_plan_structure(uuid, uuid) from public;

-- Clone: nasce planilha própria pessoal de quem chama, a partir de
-- planilha dele ou de modelo global de outra pessoa. Nome validado
-- único entre as planilhas de quem clona.
create or replace function public.clone_plan(p_plan_id uuid, p_name text)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_source public.plans%rowtype;
  v_name text;
  v_new uuid;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  select * into v_source from public.plans
   where id = p_plan_id
     and (owner_id = auth.uid()
          or (kind = 'model' and visibility = 'global'
              and archived_at is null and deleted_at is null));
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
    availability, seed_key, archived_at, record_display, visibility)
  values (auth.uid(), v_name, 'own', false, true, 'available',
          null, null, v_source.record_display, 'personal')
  returning id into v_new;
  perform public.copy_plan_structure(p_plan_id, v_new);
  return v_new;
end $$;

-- Publicar como modelo: cópia só da prescrição de uma planilha
-- própria do dono, como modelo dele, pessoal ou global.
create or replace function public.publish_plan_as_model(
  p_plan_id uuid, p_name text, p_global boolean)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_source public.plans%rowtype;
  v_name text;
  v_new uuid;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  select * into v_source from public.plans
   where id = p_plan_id and owner_id = auth.uid()
   for update;
  if not found then
    raise exception 'planilha não encontrada';
  end if;
  if v_source.kind <> 'own' or v_source.deleted_at is not null then
    raise exception 'só planilha própria pode ser publicada como modelo';
  end if;
  v_name := public.clean_plan_name(p_name);
  if v_name = '' then
    v_name := public.suggest_unique_plan_name(
      auth.uid(), public.clean_plan_name(v_source.name) || ' (modelo)');
  elsif exists (select 1 from public.plans
                 where owner_id = auth.uid()
                   and public.normalize_plan_name(name)
                       = public.normalize_plan_name(v_name)) then
    raise exception 'já existe uma planilha com esse nome: %', v_name;
  end if;
  insert into public.plans (owner_id, name, kind, readonly, draft,
    availability, seed_key, archived_at, record_display, visibility)
  values (auth.uid(), v_name, 'model', false, false, 'available',
          null, null, v_source.record_display,
          case when coalesce(p_global, false)
               then 'global' else 'personal' end)
  returning id into v_new;
  perform public.copy_plan_structure(p_plan_id, v_new);
  return v_new;
end $$;

-- Ligar/desligar o global: só o dono do modelo. Desligar some com
-- ele para os outros; cópia já clonada não é tocada.
create or replace function public.set_model_visibility(
  p_plan_id uuid, p_global boolean)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_plan public.plans%rowtype;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  select * into v_plan from public.plans
   where id = p_plan_id and owner_id = auth.uid()
   for update;
  if not found then
    raise exception 'modelo não encontrado';
  end if;
  if v_plan.kind <> 'model' or v_plan.deleted_at is not null then
    raise exception 'só modelo do dono muda de visibilidade';
  end if;
  update public.plans
     set visibility = case when coalesce(p_global, false)
                           then 'global' else 'personal' end,
         updated_at = now()
   where id = p_plan_id;
  return p_plan_id;
end $$;

-- Excluir: própria ou modelo do dono, nunca em uso. Exclusão
-- invisível (deleted_at) preserva prescrição/registros ligados
-- para o Histórico; modelo global excluído some para todo mundo,
-- sem tocar em cópia clonada.
create or replace function public.delete_plan(p_plan_id uuid)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_plan public.plans%rowtype;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  select * into v_plan from public.plans
   where id = p_plan_id and owner_id = auth.uid()
   for update;
  if not found then
    raise exception 'planilha não encontrada';
  end if;
  if v_plan.deleted_at is not null then
    return p_plan_id;
  end if;
  if exists (select 1 from public.executions
              where plan_id = p_plan_id and status = 'active') then
    raise exception
      'planilha em uso não pode ser excluída: pause a execução antes';
  end if;
  update public.executions
     set status = 'archived', updated_at = now()
   where plan_id = p_plan_id and status <> 'archived';
  update public.plans
     set deleted_at = now(),
         archived_at = coalesce(archived_at, now()),
         updated_at = now()
   where id = p_plan_id;
  return p_plan_id;
end $$;

-- Importação dos modelos de seed: nascem globais do dono que os
-- importou, editáveis por ele e clonáveis por qualquer convidado.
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
      availability, seed_key, visibility)
    values (auth.uid(), v_plan ->> 'n', 'model', false, false,
            coalesce(v_plan ->> 'a', 'available'), v_plan ->> 'k', 'global')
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

revoke all on function public.clone_plan(uuid, text),
  public.publish_plan_as_model(uuid, text, boolean),
  public.set_model_visibility(uuid, boolean),
  public.delete_plan(uuid),
  public.import_seed_plans() from public, anon;
grant execute on function public.clone_plan(uuid, text),
  public.publish_plan_as_model(uuid, text, boolean),
  public.set_model_visibility(uuid, boolean),
  public.delete_plan(uuid),
  public.import_seed_plans() to authenticated;

-- Conferência: própria nunca global, visibilidade válida e nenhum
-- modelo de seed vivo preso em pessoal sem autor (backfill acima).
do $$
begin
  if exists (select 1 from public.plans
              where kind = 'own' and visibility <> 'personal') then
    raise exception 'planilha própria marcada como global';
  end if;
  if exists (select 1 from public.plans
              where visibility not in ('personal', 'global')) then
    raise exception 'visibilidade de modelo inválida';
  end if;
  if exists (select 1 from public.plans
              where kind = 'model' and seed_key is not null
                and deleted_at is null and visibility = 'personal'
                and author_name is null) then
    raise exception 'modelo de seed não virou global';
  end if;
end $$;
