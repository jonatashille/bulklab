-- Incidente 29/12/2026: exercício extra não gravava no servidor.
--
-- A migração do exercício extra (20251229000005) ensinou a função
-- audit_log e o trigger a registrar 'extra_exercise_added' e
-- 'extra_exercise_deleted', mas a CHECK constraint da coluna
-- audit_events.action, criada na migração da auditoria
-- (20251229000003), nunca ganhou essas duas ações. Resultado: o
-- trigger de auditoria violava a constraint e derrubava a transação
-- inteira do insert do extra. No app, a operação ficava travada na
-- fila offline e tudo o que veio depois dela (técnica do extra,
-- registro do extra, exercícios seguintes e a conclusão do dia)
-- também não sincronizava — na tela estava tudo feito, no servidor
-- faltavam exercícios. As simulações em Postgres não pegaram porque
-- rodam sem auth.uid(), e aí o audit_log retorna sem gravar.
--
-- Correção: a constraint passa a aceitar todas as ações que o
-- audit_log conhece. Nada é apagado nem reescrito; a fila do
-- aparelho drena sozinha na próxima abertura do app.
-- Idempotente e no-op seguro em produção nova.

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
    'plan_deleted', 'model_deleted', 'record_deleted',
    'maximum_reset'));

-- Conferência: a constraint precisa conhecer as ações do extra.
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(oid) into v_def
    from pg_constraint
   where conname = 'audit_events_action_check'
     and conrelid = 'public.audit_events'::regclass;
  if v_def is null
     or v_def not like '%extra_exercise_added%'
     or v_def not like '%extra_exercise_deleted%' then
    raise exception 'constraint de ação da auditoria sem as ações do extra';
  end if;
end $$;
