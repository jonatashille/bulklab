-- Notificações push (30/12/2026, desenho aprovado por Jonatas):
-- primeira notificação é o treino do dia, no horário que cada
-- usuário escolher (padrão 6h), com frase de motivação e o foco do
-- dia. Sem planilha em uso, não manda nada; dia de descanso manda
-- frase de descanso; dia concluído ou pulado fica em silêncio.
--
-- Base pronta para o push do gestor depois: assinatura por
-- usuário/aparelho guardada aqui, com RLS do dono. O envio é do
-- Worker agendado (cron na Cloudflare), que chama as RPCs
-- push_* com um segredo próprio do servidor — só o hash do
-- segredo mora no banco (push_server_config, sem grant para
-- cliente nenhum) e o segredo em si é secret do Worker, gravado
-- pelo pipeline. Chave privada VAPID nunca entra no banco nem no
-- repositório.
--
-- Idempotente e no-op seguro em produção nova: tabelas nascem
-- vazias, ninguém recebe nada até ativar na tela de Notificações.

-- Preferência por usuário: ativar/desativar e horário do aviso.
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  daily_training_enabled boolean not null default false,
  daily_training_time time not null default '06:00',
  timezone text not null default 'America/Sao_Paulo',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Assinatura Web Push por aparelho: o mesmo usuário pode ter
-- vários (celular, computador) e o mesmo aparelho troca de dono
-- se outra conta entrar nele (endpoint é a identidade).
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

-- Fila de frases por usuário e tipo: ids que ainda não foram
-- usados no ciclo atual. Acabou a fila, o servidor embaralha um
-- ciclo novo (regra pura no core, nextPhrase).
create table if not exists public.notification_phrase_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('training', 'rest')),
  remaining_ids jsonb not null default '[]'::jsonb
    check (jsonb_typeof(remaining_ids) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

-- Uma entrega por usuário/dia: é o que impede duplicar a
-- notificação se o cron repetir ou dois envios disputarem.
create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  occurrence_date date not null,
  kind text not null check (kind in ('training', 'rest')),
  phrase_id text,
  status text not null default 'claimed'
    check (status in ('claimed', 'sent', 'failed')),
  attempts int not null default 1 check (attempts >= 1),
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  details jsonb not null default '{}'::jsonb,
  unique (user_id, occurrence_date)
);

-- Configuração do servidor de push (hash do segredo do cron).
-- Sem grant e sem política: só as funções security definer leem.
create table if not exists public.push_server_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_phrase_state enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.push_server_config enable row level security;

revoke all on public.notification_preferences from public, anon;
revoke all on public.push_subscriptions from public, anon;
revoke all on public.notification_phrase_state
  from public, anon, authenticated;
revoke all on public.notification_deliveries
  from public, anon, authenticated;
revoke all on public.push_server_config from public, anon, authenticated;

grant select, insert, update, delete
  on public.notification_preferences to authenticated;
grant select, insert, update, delete
  on public.push_subscriptions to authenticated;

-- Dono lê e escreve só o que é dele, mesmo chamando a API direto.
drop policy if exists "notification_preferences: ler do dono"
  on public.notification_preferences;
create policy "notification_preferences: ler do dono"
  on public.notification_preferences for select
  using (user_id = auth.uid());
drop policy if exists "notification_preferences: inserir do dono"
  on public.notification_preferences;
create policy "notification_preferences: inserir do dono"
  on public.notification_preferences for insert
  with check (user_id = auth.uid());
drop policy if exists "notification_preferences: atualizar do dono"
  on public.notification_preferences;
create policy "notification_preferences: atualizar do dono"
  on public.notification_preferences for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "notification_preferences: excluir do dono"
  on public.notification_preferences;
create policy "notification_preferences: excluir do dono"
  on public.notification_preferences for delete
  using (user_id = auth.uid());

drop policy if exists "push_subscriptions: ler do dono"
  on public.push_subscriptions;
create policy "push_subscriptions: ler do dono"
  on public.push_subscriptions for select
  using (user_id = auth.uid());
drop policy if exists "push_subscriptions: inserir do dono"
  on public.push_subscriptions;
create policy "push_subscriptions: inserir do dono"
  on public.push_subscriptions for insert
  with check (user_id = auth.uid());
drop policy if exists "push_subscriptions: atualizar do dono"
  on public.push_subscriptions;
create policy "push_subscriptions: atualizar do dono"
  on public.push_subscriptions for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "push_subscriptions: excluir do dono"
  on public.push_subscriptions;
create policy "push_subscriptions: excluir do dono"
  on public.push_subscriptions for delete
  using (user_id = auth.uid());

-- ------------------------------------------------------------------
-- Auditoria: ativar/desativar notificação é evento normal em
-- Acessos. A constraint e o audit_log ganham as ações novas —
-- as duas coisas juntas, para não repetir o incidente do
-- exercício extra (trigger gravando ação que a constraint recusa
-- derruba a transação inteira).
-- ------------------------------------------------------------------
alter table public.audit_events
  drop constraint if exists audit_events_action_check;
alter table public.audit_events
  add constraint audit_events_action_check check (action in (
    'invite_created', 'invite_revoked', 'first_access',
    'model_global_on', 'model_global_off',
    'plan_cloned', 'execution_started', 'execution_paused',
    'execution_resumed', 'plan_created', 'model_created',
    'model_published', 'model_edited',
    'extra_exercise_added', 'extra_exercise_deleted',
    'notifications_enabled', 'notifications_disabled',
    'plan_deleted', 'model_deleted', 'record_deleted',
    'maximum_reset'));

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
      ('extra_exercise_deleted', 'exclusoes', 'critico'),
      ('notifications_enabled', 'acessos', 'normal'),
      ('notifications_disabled', 'acessos', 'normal'),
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

create or replace function public.audit_notification_preferences_trigger()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.daily_training_enabled then
      perform public.audit_log('notifications_enabled', 'notification',
        new.user_id::text, 'Treino do dia',
        jsonb_build_object('time', to_char(new.daily_training_time, 'HH24:MI'),
                           'timezone', new.timezone));
    end if;
    return new;
  end if;
  if new.daily_training_enabled and not old.daily_training_enabled then
    perform public.audit_log('notifications_enabled', 'notification',
      new.user_id::text, 'Treino do dia',
      jsonb_build_object('time', to_char(new.daily_training_time, 'HH24:MI'),
                         'timezone', new.timezone));
  elsif old.daily_training_enabled and not new.daily_training_enabled then
    perform public.audit_log('notifications_disabled', 'notification',
      new.user_id::text, 'Treino do dia', '{}'::jsonb);
  end if;
  return new;
end $$;
revoke all on function public.audit_notification_preferences_trigger()
  from public, anon, authenticated;

drop trigger if exists audit_notification_preferences
  on public.notification_preferences;
create trigger audit_notification_preferences
  after insert or update on public.notification_preferences
  for each row
  execute function public.audit_notification_preferences_trigger();

-- ------------------------------------------------------------------
-- RPCs do usuário: salvar preferência e registrar/remover a
-- assinatura do aparelho. Só convidado aprovado, sempre na
-- própria conta (auth.uid), nunca em nome de outra pessoa.
-- ------------------------------------------------------------------
create or replace function public.save_notification_preferences(
  p_enabled boolean, p_time time, p_timezone text)
returns public.notification_preferences
language plpgsql security definer set search_path = public as $$
declare
  v_row public.notification_preferences;
begin
  if auth.uid() is null or not public.is_approved_user() then
    raise exception 'sem acesso';
  end if;
  if p_time is null then
    raise exception 'horário inválido';
  end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception 'fuso horário inválido';
  end if;
  insert into public.notification_preferences (
    user_id, daily_training_enabled, daily_training_time, timezone)
  values (auth.uid(), coalesce(p_enabled, false), p_time, p_timezone)
  on conflict (user_id) do update set
    daily_training_enabled = excluded.daily_training_enabled,
    daily_training_time = excluded.daily_training_time,
    timezone = excluded.timezone,
    updated_at = now()
  returning * into v_row;
  return v_row;
end $$;
revoke all on function
  public.save_notification_preferences(boolean, time, text)
  from public, anon;
grant execute on function
  public.save_notification_preferences(boolean, time, text)
  to authenticated;

create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.is_approved_user() then
    raise exception 'sem acesso';
  end if;
  if p_endpoint is null or p_endpoint not like 'https://%'
     or length(p_endpoint) > 2048
     or coalesce(length(p_p256dh), 0) < 20
     or coalesce(length(p_auth), 0) < 10 then
    raise exception 'assinatura de push inválida';
  end if;
  insert into public.push_subscriptions (
    user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth,
          left(coalesce(p_user_agent, ''), 512))
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    updated_at = now(),
    last_seen_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke all on function
  public.register_push_subscription(text, text, text, text)
  from public, anon;
grant execute on function
  public.register_push_subscription(text, text, text, text)
  to authenticated;

create or replace function public.delete_push_subscription(p_endpoint text)
returns boolean language plpgsql security definer
set search_path = public as $$
declare
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'sem acesso';
  end if;
  delete from public.push_subscriptions
   where endpoint = p_endpoint and user_id = auth.uid();
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;
revoke all on function public.delete_push_subscription(text)
  from public, anon;
grant execute on function public.delete_push_subscription(text)
  to authenticated;

-- ------------------------------------------------------------------
-- RPCs do servidor de envio (Worker agendado). Todas exigem o
-- segredo do cron: o banco guarda só o SHA-256 dele, gravado pelo
-- pipeline junto com o secret do Worker. Sem segredo configurado
-- ou com segredo errado, nada é lido nem gravado.
-- ------------------------------------------------------------------
create or replace function public.push_server_secret_ok(p_secret text)
returns boolean language sql stable security definer
set search_path = public as $$
  select coalesce(p_secret, '') <> ''
     and exists (
       select 1 from public.push_server_config
        where key = 'cron_secret_sha256'
          and value = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex'));
$$;
revoke all on function public.push_server_secret_ok(text)
  from public, anon, authenticated;

-- Quem recebe agora: ativou, está na janela do horário no fuso
-- dele, tem assinatura, tem planilha em uso e o dia pede aviso
-- (treino pendente/incompleto ou descanso dentro do período da
-- execução). Dia concluído/pulado e sem planilha em uso ficam de
-- fora. Entrega já enviada, em andamento recente ou que falhou
-- 3 vezes também fica de fora (sem duplicar).
create or replace function public.push_due_notifications(
  p_secret text, p_now timestamptz default now())
returns table (
  user_id uuid,
  occurrence_date date,
  kind text,
  focus text,
  muscle_groups text[],
  plan_name text,
  remaining_ids jsonb,
  subscriptions jsonb
) language plpgsql security definer set search_path = public as $$
begin
  if not public.push_server_secret_ok(p_secret) then
    raise exception 'segredo do servidor de push inválido';
  end if;
  return query
  with prefs as (
    select p.user_id, p.daily_training_time, p.timezone,
           (p_now at time zone p.timezone) as local_now
      from public.notification_preferences p
     where p.daily_training_enabled
  ),
  due as (
    select pr.user_id,
           case
             when pr.local_now::time < pr.daily_training_time
               then (pr.local_now::date - 1)
             else pr.local_now::date
           end as occurrence_date,
           pr.local_now
      from prefs pr
     where extract(epoch from (
             pr.local_now
             - ((case
                   when pr.local_now::time < pr.daily_training_time
                     then (pr.local_now::date - 1)
                   else pr.local_now::date
                 end + pr.daily_training_time)::timestamp)
           )) between 0 and 30 * 60 - 1
  ),
  active as (
    select d.user_id, d.occurrence_date,
           e.id as execution_id, pl.name as plan_name
      from due d
      join public.executions e
        on e.owner_id = d.user_id and e.status = 'active'
      join public.plans pl on pl.id = e.plan_id
     where exists (
       select 1 from public.execution_days ed
        where ed.execution_id = e.id
          and ed.planned_date <= d.occurrence_date)
       and exists (
         select 1 from public.execution_days ed
          where ed.execution_id = e.id
            and ed.planned_date >= d.occurrence_date)
  ),
  today as (
    select a.user_id, a.occurrence_date, a.plan_name,
           ed.id as execution_day_id, ed.status as day_status,
           pd.focus as day_focus
      from active a
      left join public.execution_days ed
        on ed.execution_id = a.execution_id
       and ed.planned_date = a.occurrence_date
      left join public.plan_days pd on pd.id = ed.plan_day_id
  ),
  decided as (
    select t.user_id, t.occurrence_date, t.plan_name, t.day_focus,
           t.execution_day_id,
           case
             when t.execution_day_id is null then 'rest'
             when t.day_status in ('pending', 'incomplete')
               then 'training'
           end as kind
      from today t
  )
  select d.user_id, d.occurrence_date, d.kind, d.day_focus,
         coalesce((
           select array_agg(g.muscle_group order by g.first_position)
             from (
               select ex.muscle_group, min(pi.position) as first_position
                 from public.execution_days ed2
                 join public.plan_items pi on pi.day_id = ed2.plan_day_id
                 join public.exercises ex on ex.id = pi.exercise_id
                where ed2.id = d.execution_day_id
                group by ex.muscle_group
             ) g
         ), '{}'::text[]),
         d.plan_name,
         coalesce((
           select ps.remaining_ids
             from public.notification_phrase_state ps
            where ps.user_id = d.user_id and ps.kind = d.kind
         ), '[]'::jsonb),
         (
           select jsonb_agg(jsonb_build_object(
                    'endpoint', s.endpoint,
                    'p256dh', s.p256dh,
                    'auth', s.auth))
             from public.push_subscriptions s
            where s.user_id = d.user_id
         )
    from decided d
   where d.kind is not null
     and exists (select 1 from public.push_subscriptions s
                  where s.user_id = d.user_id)
     and not exists (
       select 1 from public.notification_deliveries nd
        where nd.user_id = d.user_id
          and nd.occurrence_date = d.occurrence_date
          and (nd.status = 'sent'
               or (nd.status = 'claimed'
                   and nd.claimed_at > p_now - interval '10 minutes')
               or (nd.status = 'failed' and nd.attempts >= 3)));
end $$;
revoke all on function public.push_due_notifications(text, timestamptz)
  from public;
grant execute on function public.push_due_notifications(text, timestamptz)
  to anon, authenticated;

-- Reivindica a entrega do dia e avança a fila de frases na mesma
-- transação. Devolve o id da entrega, ou null se outro envio já
-- reivindicou/enviou (aí o Worker não manda de novo).
create or replace function public.push_claim_delivery(
  p_secret text, p_user_id uuid, p_occurrence_date date,
  p_kind text, p_phrase_id text, p_remaining_ids jsonb)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.push_server_secret_ok(p_secret) then
    raise exception 'segredo do servidor de push inválido';
  end if;
  if p_kind not in ('training', 'rest') then
    raise exception 'tipo de notificação inválido';
  end if;
  insert into public.notification_deliveries (
    user_id, occurrence_date, kind, phrase_id)
  values (p_user_id, p_occurrence_date, p_kind, p_phrase_id)
  on conflict (user_id, occurrence_date) do update set
    status = 'claimed',
    kind = excluded.kind,
    phrase_id = excluded.phrase_id,
    attempts = public.notification_deliveries.attempts + 1,
    claimed_at = now(),
    sent_at = null
   where public.notification_deliveries.status = 'failed'
      or (public.notification_deliveries.status = 'claimed'
          and public.notification_deliveries.claimed_at
              < now() - interval '10 minutes')
  returning id into v_id;
  if v_id is null then
    return null;
  end if;
  insert into public.notification_phrase_state (
    user_id, kind, remaining_ids)
  values (p_user_id, p_kind, coalesce(p_remaining_ids, '[]'::jsonb))
  on conflict (user_id, kind) do update set
    remaining_ids = excluded.remaining_ids,
    updated_at = now();
  return v_id;
end $$;
revoke all on function public.push_claim_delivery(
  text, uuid, date, text, text, jsonb) from public;
grant execute on function public.push_claim_delivery(
  text, uuid, date, text, text, jsonb) to anon, authenticated;

-- Fecha a entrega com o resultado por aparelho: assinatura
-- expirada/inválida (404/410 do serviço de push) é apagada;
-- qualquer sucesso marca enviada, senão fica falha para tentar
-- de novo dentro da janela (até 3 tentativas).
create or replace function public.push_finish_delivery(
  p_secret text, p_delivery_id uuid, p_results jsonb)
returns text language plpgsql security definer
set search_path = public as $$
declare
  v_status text;
begin
  if not public.push_server_secret_ok(p_secret) then
    raise exception 'segredo do servidor de push inválido';
  end if;
  delete from public.push_subscriptions s
   using jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) r
   where s.endpoint = r ->> 'endpoint'
     and (r ->> 'status')::int in (404, 410);
  v_status := case
    when exists (
      select 1
        from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) r
       where (r ->> 'status')::int between 200 and 299)
    then 'sent' else 'failed' end;
  update public.notification_deliveries
     set status = v_status,
         sent_at = case when v_status = 'sent' then now() end,
         details = jsonb_build_object('results',
           coalesce(p_results, '[]'::jsonb))
   where id = p_delivery_id;
  return v_status;
end $$;
revoke all on function public.push_finish_delivery(text, uuid, jsonb)
  from public;
grant execute on function public.push_finish_delivery(text, uuid, jsonb)
  to anon, authenticated;

-- Alvo do botão "Enviar teste" da tela: assinaturas da própria
-- pessoa e o conteúdo de hoje, se houver. Sem planilha em uso ou
-- dia já resolvido, o Worker manda um teste genérico — o teste é
-- para conferir o aparelho, não consome a entrega do dia.
create or replace function public.push_test_target(
  p_secret text, p_user_id uuid)
returns table (
  kind text,
  day_status text,
  focus text,
  muscle_groups text[],
  plan_name text,
  remaining_ids jsonb,
  subscriptions jsonb
) language plpgsql security definer set search_path = public as $$
declare
  v_timezone text;
  v_today date;
begin
  if not public.push_server_secret_ok(p_secret) then
    raise exception 'segredo do servidor de push inválido';
  end if;
  select coalesce(p.timezone, 'America/Sao_Paulo') into v_timezone
    from public.notification_preferences p
   where p.user_id = p_user_id;
  v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
  v_today := (now() at time zone v_timezone)::date;
  return query
  with active as (
    select e.id as execution_id, pl.name as plan_name
      from public.executions e
      join public.plans pl on pl.id = e.plan_id
     where e.owner_id = p_user_id and e.status = 'active'
     limit 1
  ),
  today as (
    select a.plan_name, ed.id as execution_day_id,
           ed.status as day_status, pd.focus as day_focus,
           exists (
             select 1 from public.execution_days x
              where x.execution_id = a.execution_id
                and x.planned_date <= v_today)
           and exists (
             select 1 from public.execution_days x
              where x.execution_id = a.execution_id
                and x.planned_date >= v_today) as in_range
      from active a
      left join public.execution_days ed
        on ed.execution_id = a.execution_id
       and ed.planned_date = v_today
      left join public.plan_days pd on pd.id = ed.plan_day_id
  )
  select case
           when t.execution_day_id is null and t.in_range then 'rest'
           when t.day_status in ('pending', 'incomplete') then 'training'
           else 'test'
         end,
         t.day_status,
         t.day_focus,
         coalesce((
           select array_agg(g.muscle_group order by g.first_position)
             from (
               select ex.muscle_group, min(pi.position) as first_position
                 from public.execution_days ed2
                 join public.plan_items pi on pi.day_id = ed2.plan_day_id
                 join public.exercises ex on ex.id = pi.exercise_id
                where ed2.id = t.execution_day_id
                group by ex.muscle_group
             ) g
         ), '{}'::text[]),
         t.plan_name,
         coalesce((
           select ps.remaining_ids
             from public.notification_phrase_state ps
            where ps.user_id = p_user_id
              and ps.kind = case
                when t.execution_day_id is null and t.in_range
                  then 'rest' else 'training' end
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'endpoint', s.endpoint,
                    'p256dh', s.p256dh,
                    'auth', s.auth))
             from public.push_subscriptions s
            where s.user_id = p_user_id
         ), '[]'::jsonb)
    from (select 1) one
    left join today t on true;
end $$;
revoke all on function public.push_test_target(text, uuid) from public;
grant execute on function public.push_test_target(text, uuid)
  to anon, authenticated;

-- Avança a fila de frases sem entrega do dia (botão de teste).
create or replace function public.push_advance_phrase(
  p_secret text, p_user_id uuid, p_kind text, p_remaining_ids jsonb)
returns void language plpgsql security definer
set search_path = public as $$
begin
  if not public.push_server_secret_ok(p_secret) then
    raise exception 'segredo do servidor de push inválido';
  end if;
  if p_kind not in ('training', 'rest') then
    raise exception 'tipo de notificação inválido';
  end if;
  insert into public.notification_phrase_state (
    user_id, kind, remaining_ids)
  values (p_user_id, p_kind, coalesce(p_remaining_ids, '[]'::jsonb))
  on conflict (user_id, kind) do update set
    remaining_ids = excluded.remaining_ids,
    updated_at = now();
  return;
end $$;
revoke all on function public.push_advance_phrase(text, uuid, text, jsonb)
  from public;
grant execute on function public.push_advance_phrase(text, uuid, text, jsonb)
  to anon, authenticated;

-- Limpa assinaturas expiradas detectadas fora de uma entrega
-- (botão de teste): recebe os endpoints que responderam 404/410.
create or replace function public.push_prune_subscriptions(
  p_secret text, p_endpoints jsonb)
returns int language plpgsql security definer
set search_path = public as $$
declare
  v_count int;
begin
  if not public.push_server_secret_ok(p_secret) then
    raise exception 'segredo do servidor de push inválido';
  end if;
  delete from public.push_subscriptions s
   using jsonb_array_elements_text(coalesce(p_endpoints, '[]'::jsonb)) e
   where s.endpoint = e;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.push_prune_subscriptions(text, jsonb)
  from public;
grant execute on function public.push_prune_subscriptions(text, jsonb)
  to anon, authenticated;

-- Conferência: estrutura presente e constraint da auditoria
-- conhecendo as ações novas.
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(oid) into v_def
    from pg_constraint
   where conname = 'audit_events_action_check'
     and conrelid = 'public.audit_events'::regclass;
  if v_def is null
     or v_def not like '%notifications_enabled%'
     or v_def not like '%notifications_disabled%' then
    raise exception 'constraint de ação da auditoria sem notificações';
  end if;
  if to_regclass('public.notification_preferences') is null
     or to_regclass('public.push_subscriptions') is null
     or to_regclass('public.notification_phrase_state') is null
     or to_regclass('public.notification_deliveries') is null
     or to_regclass('public.push_server_config') is null then
    raise exception 'tabelas de notificação não criadas';
  end if;
end $$;
