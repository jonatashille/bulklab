-- Auditoria (29/12/2026, desenho aprovado por Jonatas): responder
-- "quem apagou/mudou isso" e acompanhar o uso dos amigos. Só o
-- dono/admin lê (inclusive o que os outros fizeram); usuário comum
-- não vê nem a entrada na tela e, chamando a API, não enxerga
-- linha alguma. Série salva NÃO entra (já está no Histórico): só
-- ações importantes, gravadas pelo banco (trigger nas tabelas e
-- RPC de primeiro acesso), nunca só pela tela — não dá para burlar
-- nem esquecer. Retenção longa: nada apaga evento.
--
-- Criticidade: normal = clonar, iniciar/pausar/retomar execução,
-- criar planilha/modelo, publicar e editar modelo; atenção =
-- convidar, revogar, primeiro acesso e ligar/desligar modelo
-- global; crítico = excluir planilha/modelo, apagar registro e
-- reset de máxima. Evento passado não é inventado: a auditoria
-- começa nesta migração (quem já tinha entrado é marcado como já
-- visto, sem evento de primeiro acesso retroativo).
-- Idempotente e no-op seguro em produção nova (sem usuário/convite,
-- nada é gravado; a conferência no fim valida a estrutura).

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  -- Sem FK de propósito: excluir a conta não apaga nem trava o
  -- evento; nome/e-mail são fotografia de quem fez.
  actor_id uuid,
  actor_email text,
  actor_name text,
  action text not null check (action in (
    'invite_created', 'invite_revoked', 'first_access',
    'model_global_on', 'model_global_off',
    'plan_cloned', 'execution_started', 'execution_paused',
    'execution_resumed', 'plan_created', 'model_created',
    'model_published', 'model_edited',
    'plan_deleted', 'model_deleted', 'record_deleted',
    'maximum_reset')),
  feature text not null
    check (feature in ('acessos', 'modelos', 'planilhas', 'exclusoes')),
  severity text not null
    check (severity in ('normal', 'atencao', 'critico')),
  item_type text,
  item_id text,
  item_name text,
  -- Antes/depois resumido quando faz sentido (origem do clone,
  -- nome antigo, combinação da máxima, data do registro apagado).
  details jsonb not null default '{}'::jsonb,
  -- clock_timestamp: ordem real dentro da mesma transação (pausar a
  -- atual e iniciar a nova não trocam de lugar na lista).
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists audit_events_created_idx
  on public.audit_events (created_at desc, id desc);
create index if not exists audit_events_feature_idx
  on public.audit_events (feature, created_at desc);
create index if not exists audit_events_severity_idx
  on public.audit_events (severity, created_at desc);
create index if not exists audit_events_actor_idx
  on public.audit_events (actor_email, created_at desc);
create index if not exists audit_events_item_idx
  on public.audit_events (item_id, created_at desc);

alter table public.audit_events enable row level security;
revoke all on public.audit_events from public, anon, authenticated;
-- Leitura só do dono, garantida na RLS; escrita de cliente nenhuma
-- (sem grant de insert/update/delete e sem política de escrita).
grant select on public.audit_events to authenticated;
drop policy if exists "audit_events: ler só o dono" on public.audit_events;
create policy "audit_events: ler só o dono" on public.audit_events
  for select using (public.is_app_admin());

-- Primeiro acesso: uma linha por usuário aprovado que já entrou.
create table if not exists public.user_first_access (
  user_id uuid primary key,
  email text not null,
  first_seen_at timestamptz not null default now()
);
alter table public.user_first_access enable row level security;
revoke all on public.user_first_access from public, anon, authenticated;

-- Quem já tinha conta e convite aprovado antes da auditoria já
-- entrou: marca como visto SEM inventar evento passado.
insert into public.user_first_access (user_id, email)
select u.id, lower(u.email)
  from auth.users u
  join public.invites i
    on i.email = lower(u.email) and i.status = 'approved'
 where u.email is not null
on conflict (user_id) do nothing;

-- ------------------------------------------------------------------
-- Gravação central: funcionalidade/criticidade por ação, ator da
-- sessão (nome da conta + e-mail). Sem sessão (migração, painel,
-- service role) ou com supressão explícita (seed), não grava —
-- ação de sistema não vira ação de pessoa.
-- ------------------------------------------------------------------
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
      ('plan_deleted', 'exclusoes', 'critico'),
      ('model_deleted', 'exclusoes', 'critico'),
      ('record_deleted', 'exclusoes', 'critico'),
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

-- Editar modelo salva a cada alteração no montador: sem agrupar,
-- uma sessão de edição viraria dezenas de eventos. Edições do
-- mesmo dono no mesmo modelo dentro de 10 minutos viram um evento
-- só (contagem e última alteração nos detalhes; o nome antigo mais
-- cedo é preservado). A montagem logo após criar/publicar o modelo
-- é absorvida pelo evento de criação/publicação.
create or replace function public.audit_model_edited(
  p_plan_id uuid, p_plan_name text, p_change text,
  p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer
set search_path = public as $$
declare
  v_id uuid;
  v_details jsonb;
begin
  if auth.uid() is null
     or coalesce(current_setting('bulklab.audit_suppress', true), '') = '1'
     or coalesce(current_setting('bulklab.audit_action', true), '')
        in ('plan_cloned', 'model_published')
  then
    return;
  end if;
  perform pg_advisory_xact_lock(
    hashtext('audit-model-edit:' || auth.uid()::text || ':' || p_plan_id::text));
  if exists (
    select 1 from public.audit_events
     where actor_id = auth.uid() and item_id = p_plan_id::text
       and action in ('model_created', 'model_published')
       and created_at > now() - interval '10 minutes'
  ) then
    return;
  end if;
  select id, details into v_id, v_details
    from public.audit_events
   where actor_id = auth.uid() and item_id = p_plan_id::text
     and action = 'model_edited'
     and created_at > now() - interval '10 minutes'
   order by created_at desc
   limit 1
   for update;
  if found then
    v_details := v_details || coalesce(p_details, '{}'::jsonb);
    if (select details ? 'name_before' from public.audit_events
         where id = v_id) then
      v_details := jsonb_set(v_details, '{name_before}',
        (select details -> 'name_before' from public.audit_events
          where id = v_id));
    end if;
    v_details := v_details || jsonb_build_object(
      'changes', coalesce((v_details ->> 'changes')::int, 1) + 1,
      'last_change', p_change);
    update public.audit_events
       set details = v_details, item_name = p_plan_name
     where id = v_id;
    return;
  end if;
  perform public.audit_log('model_edited', 'model', p_plan_id::text,
    p_plan_name,
    coalesce(p_details, '{}'::jsonb)
      || jsonb_build_object('changes', 1, 'last_change', p_change));
end $$;
revoke all on function public.audit_model_edited(uuid, text, text, jsonb)
  from public, anon, authenticated;

-- ------------------------------------------------------------------
-- Planilhas/modelos: criar, clonar, publicar, renomear modelo,
-- ligar/desligar global e excluir (invisível ou de verdade).
-- Clone/publicar/seed marcam o contexto na transação (RPCs
-- redefinidas no fim) para o insert nascer com a ação certa.
-- ------------------------------------------------------------------
create or replace function public.audit_plans_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_context text := coalesce(
    current_setting('bulklab.audit_action', true), '');
begin
  if tg_op = 'INSERT' then
    if v_context = 'plan_cloned' then
      perform public.audit_log('plan_cloned', 'plan', new.id::text,
        new.name, jsonb_build_object(
          'source_name', nullif(current_setting(
            'bulklab.audit_source_name', true), ''),
          'source_kind', nullif(current_setting(
            'bulklab.audit_source_kind', true), '')));
    elsif v_context = 'model_published' then
      perform public.audit_log('model_published', 'model', new.id::text,
        new.name, jsonb_build_object(
          'source_name', nullif(current_setting(
            'bulklab.audit_source_name', true), ''),
          'visibility', new.visibility));
    elsif new.kind = 'model' then
      perform public.audit_log('model_created', 'model', new.id::text,
        new.name, jsonb_build_object('visibility', new.visibility));
    else
      perform public.audit_log('plan_created', 'plan', new.id::text,
        new.name, '{}'::jsonb);
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    -- Exclusão invisível já auditou; apagar a linha depois não
    -- duplica o evento.
    if old.deleted_at is null then
      perform public.audit_log(
        case when old.kind = 'model'
             then 'model_deleted' else 'plan_deleted' end,
        case when old.kind = 'model' then 'model' else 'plan' end,
        old.id::text, old.name,
        jsonb_build_object('visibility', old.visibility,
                           'hard_delete', true));
    end if;
    return old;
  end if;

  -- UPDATE: uma ação principal por vez, na ordem de importância.
  if old.deleted_at is null and new.deleted_at is not null then
    perform public.audit_log(
      case when new.kind = 'model'
           then 'model_deleted' else 'plan_deleted' end,
      case when new.kind = 'model' then 'model' else 'plan' end,
      new.id::text, new.name,
      jsonb_build_object('visibility', new.visibility));
  elsif new.kind = 'model'
        and new.visibility is distinct from old.visibility then
    perform public.audit_log(
      case when new.visibility = 'global'
           then 'model_global_on' else 'model_global_off' end,
      'model', new.id::text, new.name,
      jsonb_build_object('before', old.visibility,
                         'after', new.visibility));
  elsif new.kind = 'model' and new.name is distinct from old.name then
    perform public.audit_model_edited(new.id, new.name, 'nome alterado',
      jsonb_build_object('name_before', old.name,
                         'name_after', new.name));
  end if;
  return new;
end $$;
revoke all on function public.audit_plans_trigger() from public;

drop trigger if exists audit_plans on public.plans;
create trigger audit_plans
  after insert or update or delete on public.plans
  for each row execute function public.audit_plans_trigger();

-- Estrutura do modelo (semanas, dias, exercícios, técnicas, itens
-- próprios): qualquer escrita do dono vira "editou o modelo",
-- agrupada pela janela de 10 minutos. Planilha própria não entra.
create or replace function public.audit_plan_child_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_plan_id uuid;
  v_plan public.plans%rowtype;
  v_what text;
  v_verb text;
begin
  v_plan_id := (case when tg_op = 'DELETE'
                     then to_jsonb(old) else to_jsonb(new) end
                ->> 'plan_id')::uuid;
  select * into v_plan from public.plans where id = v_plan_id;
  if not found or v_plan.kind <> 'model'
     or v_plan.owner_id <> auth.uid() then
    return coalesce(new, old);
  end if;
  v_what := case tg_table_name
    when 'plan_weeks' then 'semana'
    when 'plan_days' then 'dia'
    when 'plan_items' then 'exercício'
    when 'plan_item_techniques' then 'técnica'
    else 'item próprio' end;
  v_verb := case tg_op
    when 'INSERT' then 'adicionado'
    when 'DELETE' then 'removido'
    else 'alterado' end;
  perform public.audit_model_edited(v_plan.id, v_plan.name,
    v_what || ' ' || v_verb, '{}'::jsonb);
  return coalesce(new, old);
end $$;
revoke all on function public.audit_plan_child_trigger() from public;

do $$
declare t text;
begin
  foreach t in array array['plan_weeks', 'plan_days', 'plan_items',
                           'plan_item_techniques', 'plan_day_own_items']
  loop
    execute format('drop trigger if exists audit_plan_child on public.%I', t);
    execute format(
      'create trigger audit_plan_child '
      'after insert or update or delete on public.%I '
      'for each row execute function public.audit_plan_child_trigger()', t);
  end loop;
end $$;

-- ------------------------------------------------------------------
-- Execução: iniciar (nasce ativa), pausar e retomar. Concluir e
-- arquivar não entram. Vale para RPC da gestão e para a fila
-- offline sincronizando a troca de estado.
-- ------------------------------------------------------------------
create or replace function public.audit_executions_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_plan_name text;
  v_action text;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'active' then return new; end if;
    v_action := 'execution_started';
  else
    if old.status = 'active' and new.status = 'paused' then
      v_action := 'execution_paused';
    elsif old.status <> 'active' and new.status = 'active' then
      v_action := 'execution_resumed';
    else
      return new;
    end if;
  end if;
  select name into v_plan_name from public.plans where id = new.plan_id;
  perform public.audit_log(v_action, 'execution', new.id::text,
    coalesce(v_plan_name, 'Planilha'),
    jsonb_build_object(
      'plan_id', new.plan_id, 'started_on', new.started_on,
      'before', case when tg_op = 'UPDATE' then old.status end,
      'after', new.status));
  return new;
end $$;
revoke all on function public.audit_executions_trigger() from public;

drop trigger if exists audit_executions on public.executions;
create trigger audit_executions
  after insert or update of status on public.executions
  for each row execute function public.audit_executions_trigger();

-- ------------------------------------------------------------------
-- Apagar registro: crítico, com exercício, data e planilha de
-- origem quando ainda dá para resolver (exclusão em cascata pode
-- ter levado o dia/execução antes).
-- ------------------------------------------------------------------
create or replace function public.audit_records_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_exercise text;
  v_plan text;
  v_week int;
begin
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

drop trigger if exists audit_records on public.execution_records;
create trigger audit_records
  after delete on public.execution_records
  for each row execute function public.audit_records_trigger();

-- Reset de máxima: insert e cada reset novo (upsert com instante
-- novo). Reenvio da fila com o mesmo instante não duplica.
create or replace function public.audit_resets_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_exercise text;
  v_combo text;
begin
  if tg_op = 'UPDATE' and new.reset_at is not distinct from old.reset_at
  then
    return new;
  end if;
  select name into v_exercise from public.exercises
   where id = new.exercise_id;
  if new.technique_combo = '' then
    v_combo := 'Sem técnica';
  else
    select string_agg(name, ' + ' order by id) into v_combo
      from public.techniques
     where id = any (string_to_array(new.technique_combo, '+')::bigint[]);
    v_combo := coalesce(v_combo, new.technique_combo);
  end if;
  perform public.audit_log('maximum_reset', 'exercise',
    new.exercise_id::text, coalesce(v_exercise, 'Exercício'),
    jsonb_build_object(
      'combo', new.technique_combo, 'combo_label', v_combo,
      'reset_at', new.reset_at,
      'before', case when tg_op = 'UPDATE' then old.reset_at end));
  return new;
end $$;
revoke all on function public.audit_resets_trigger() from public;

drop trigger if exists audit_resets on public.personal_record_resets;
create trigger audit_resets
  after insert or update on public.personal_record_resets
  for each row execute function public.audit_resets_trigger();

-- Convites: convidar (inclusive reativar revogado) e revogar.
create or replace function public.audit_invites_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit_log('invite_created', 'invite', new.email,
      new.email, jsonb_build_object('status', new.status));
  elsif new.status is distinct from old.status then
    if new.status = 'revoked' then
      perform public.audit_log('invite_revoked', 'invite', new.email,
        new.email, jsonb_build_object('before', old.status));
    elsif new.status = 'approved' then
      perform public.audit_log('invite_created', 'invite', new.email,
        new.email, jsonb_build_object(
          'reactivated', old.status = 'revoked',
          'before', old.status));
    end if;
  end if;
  return new;
end $$;
revoke all on function public.audit_invites_trigger() from public;

drop trigger if exists audit_invites on public.invites;
create trigger audit_invites
  after insert or update on public.invites
  for each row execute function public.audit_invites_trigger();

-- ------------------------------------------------------------------
-- Primeiro acesso: o app chama após confirmar o convite aprovado;
-- grava uma vez só, mesmo com chamadas simultâneas. Quem não tem
-- convite aprovado não marca nada (retorna false).
-- ------------------------------------------------------------------
create or replace function public.register_first_access()
returns boolean language plpgsql security definer
set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_inserted uuid;
begin
  if auth.uid() is null or v_email = ''
     or not exists (select 1 from public.invites
                     where email = v_email and status = 'approved')
  then
    return false;
  end if;
  insert into public.user_first_access (user_id, email)
  values (auth.uid(), v_email)
  on conflict (user_id) do nothing
  returning user_id into v_inserted;
  if v_inserted is null then
    return false;
  end if;
  perform public.audit_log('first_access', 'user', auth.uid()::text,
    v_email, '{}'::jsonb);
  return true;
end $$;
revoke all on function public.register_first_access() from public, anon;
grant execute on function public.register_first_access() to authenticated;

-- ------------------------------------------------------------------
-- Leitura da tela: só o dono, filtros combinados no banco e
-- paginação (a lista não trava com o histórico crescendo). Busca
-- sem acento nem caixa sobre quem fez, item e detalhes.
-- ------------------------------------------------------------------
create or replace function public.audit_normalize(p_text text)
returns text language sql immutable as $$
  select translate(lower(coalesce(p_text, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn');
$$;
revoke all on function public.audit_normalize(text) from public;

create or replace function public.list_audit_events(
  p_feature text default null,
  p_severity text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_actor_email text default null,
  p_search text default null,
  p_limit int default 50,
  p_offset int default 0)
returns table (
  id uuid, actor_id uuid, actor_email text, actor_name text,
  action text, feature text, severity text,
  item_type text, item_id text, item_name text,
  details jsonb, created_at timestamptz, total_count bigint)
language plpgsql stable security definer
set search_path = public as $$
declare
  v_search text := public.audit_normalize(trim(coalesce(p_search, '')));
  v_actor text := lower(trim(coalesce(p_actor_email, '')));
begin
  if not public.is_app_admin() then
    raise exception 'Só o dono do app vê a auditoria.';
  end if;
  if p_feature is not null
     and p_feature not in ('acessos', 'modelos', 'planilhas', 'exclusoes')
  then
    raise exception 'funcionalidade de auditoria inválida: %', p_feature;
  end if;
  if p_severity is not null
     and p_severity not in ('attention_critical', 'critical') then
    raise exception 'criticidade de auditoria inválida: %', p_severity;
  end if;
  return query
    select e.id, e.actor_id, e.actor_email, e.actor_name, e.action,
           e.feature, e.severity, e.item_type, e.item_id, e.item_name,
           e.details, e.created_at, count(*) over () as total_count
      from public.audit_events e
     where (p_feature is null or e.feature = p_feature)
       and (p_severity is null
            or (p_severity = 'critical' and e.severity = 'critico')
            or (p_severity = 'attention_critical'
                and e.severity <> 'normal'))
       and (p_from is null or e.created_at >= p_from)
       and (p_to is null or e.created_at < p_to)
       and (v_actor = '' or lower(coalesce(e.actor_email, '')) = v_actor)
       and (v_search = '' or public.audit_normalize(
              coalesce(e.actor_name, '') || ' '
              || coalesce(e.actor_email, '') || ' '
              || coalesce(e.item_name, '') || ' '
              || e.action || ' ' || e.details::text)
            like '%' || v_search || '%')
     order by e.created_at desc, e.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
     offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function public.list_audit_events(
  text, text, timestamptz, timestamptz, text, text, int, int)
  from public, anon;
grant execute on function public.list_audit_events(
  text, text, timestamptz, timestamptz, text, text, int, int)
  to authenticated;

-- Pessoas para o filtro: quem já fez alguma ação auditada, com o
-- nome mais recente da conta.
create or replace function public.audit_actors()
returns table (actor_email text, actor_name text, event_count bigint)
language plpgsql stable security definer
set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'Só o dono do app vê a auditoria.';
  end if;
  return query
    select a.actor_email, a.actor_name, a.event_count
      from (
        select distinct on (lower(e.actor_email))
               lower(e.actor_email) as actor_email,
               e.actor_name,
               count(*) over (partition by lower(e.actor_email))
                 as event_count,
               e.created_at
          from public.audit_events e
         where e.actor_email is not null and e.actor_email <> ''
         order by lower(e.actor_email), e.created_at desc
      ) a
     order by coalesce(a.actor_name, a.actor_email), a.actor_email;
end $$;
revoke all on function public.audit_actors() from public, anon;
grant execute on function public.audit_actors() to authenticated;

-- ------------------------------------------------------------------
-- Contexto de clone/publicar/seed: mesmas RPCs de
-- 20251229000002_modelos_globais.sql, só marcando a ação para a
-- auditoria nascer certa (e o seed não virar ação da pessoa).
-- ------------------------------------------------------------------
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
  perform set_config('bulklab.audit_action', 'plan_cloned', true);
  perform set_config('bulklab.audit_source_name', v_source.name, true);
  perform set_config('bulklab.audit_source_kind', v_source.kind, true);
  insert into public.plans (owner_id, name, kind, readonly, draft,
    availability, seed_key, archived_at, record_display, visibility)
  values (auth.uid(), v_name, 'own', false, true, 'available',
          null, null, v_source.record_display, 'personal')
  returning id into v_new;
  perform public.copy_plan_structure(p_plan_id, v_new);
  perform set_config('bulklab.audit_action', '', true);
  return v_new;
end $$;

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
  perform set_config('bulklab.audit_action', 'model_published', true);
  perform set_config('bulklab.audit_source_name', v_source.name, true);
  insert into public.plans (owner_id, name, kind, readonly, draft,
    availability, seed_key, archived_at, record_display, visibility)
  values (auth.uid(), v_name, 'model', false, false, 'available',
          null, null, v_source.record_display,
          case when coalesce(p_global, false)
               then 'global' else 'personal' end)
  returning id into v_new;
  perform public.copy_plan_structure(p_plan_id, v_new);
  perform set_config('bulklab.audit_action', '', true);
  return v_new;
end $$;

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
  -- Seed é sistema, não ação da pessoa: fora da auditoria.
  perform set_config('bulklab.audit_suppress', '1', true);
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
  perform set_config('bulklab.audit_suppress', '', true);
  return v_count;
end $$;

revoke all on function public.clone_plan(uuid, text),
  public.publish_plan_as_model(uuid, text, boolean),
  public.import_seed_plans() from public, anon;
grant execute on function public.clone_plan(uuid, text),
  public.publish_plan_as_model(uuid, text, boolean),
  public.import_seed_plans() to authenticated;

-- Conferência embutida: RLS ligada, cliente sem escrita direta,
-- triggers no lugar e nenhum evento fora do desenho.
do $$
declare
  v_triggers int;
begin
  if not (select relrowsecurity from pg_class
           where oid = 'public.audit_events'::regclass)
     or not (select relrowsecurity from pg_class
              where oid = 'public.user_first_access'::regclass) then
    raise exception 'auditoria sem RLS';
  end if;
  if has_table_privilege('authenticated', 'public.audit_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.audit_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.audit_events', 'DELETE')
     or has_table_privilege('anon', 'public.audit_events', 'SELECT') then
    raise exception 'cliente com escrita/leitura indevida na auditoria';
  end if;
  select count(*) into v_triggers
    from pg_trigger
   where not tgisinternal
     and tgname in ('audit_plans', 'audit_plan_child',
                    'audit_executions', 'audit_records',
                    'audit_resets', 'audit_invites');
  -- plans + 5 filhas + executions + records + resets + invites.
  if v_triggers <> 10 then
    raise exception 'triggers de auditoria incompletos: %', v_triggers;
  end if;
  if exists (select 1 from public.audit_events
              where feature not in
                      ('acessos', 'modelos', 'planilhas', 'exclusoes')
                 or severity not in ('normal', 'atencao', 'critico')) then
    raise exception 'evento de auditoria fora do desenho';
  end if;
end $$;
