-- Reparo complementar (28/12/2026, noite), depois do diagnóstico
-- agregado da homologação: havia UMA planilha própria com DUAS
-- execuções — a pausada com os registros (semana 8) e uma ativa
-- zerada, que é a que o Treino abria. Não era planilha sumida: era
-- a execução errada em uso, e a registrada escondida atrás dela.
-- Também havia modelo de seed com execução pausada sem registro
-- convertido em própria pelo reparo anterior; modelo sem registro
-- e sem execução ativa volta a ser modelo.
-- Idempotente e sem apagar nada.

drop trigger if exists plans_guard_trigger on public.plans;
drop trigger if exists executions_guard_trigger on public.executions;

-- Modelo de seed sem registro e sem execução ativa é modelo.
update public.plans p
   set kind = 'model', readonly = true, updated_at = now()
 where p.seed_key is not null
   and p.kind = 'own'
   and not exists (
     select 1 from public.executions e
      where e.plan_id = p.id and e.status = 'active')
   and not exists (
     select 1 from public.execution_records r
       join public.execution_days d on d.id = r.execution_day_id
       join public.executions e on e.id = d.execution_id
      where e.plan_id = p.id
        and r.status in ('done', 'in_progress'));

-- Ativa zerada × pausada com registro na MESMA planilha: a com
-- registro volta a ser a em uso (a zerada fica pausada, sem apagar).
do $$
declare
  swap record;
begin
  for swap in
    select active_exec.id as active_id, paused_exec.id as paused_id
      from public.executions active_exec
      join public.executions paused_exec
        on paused_exec.plan_id = active_exec.plan_id
       and paused_exec.owner_id = active_exec.owner_id
       and paused_exec.status = 'paused'
     where active_exec.status = 'active'
       and not exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = active_exec.id
            and r.status in ('done', 'in_progress'))
       and exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = paused_exec.id
            and r.status in ('done', 'in_progress'))
     order by (select count(*)
                 from public.execution_records r
                 join public.execution_days d
                   on d.id = r.execution_day_id
                where d.execution_id = paused_exec.id
                  and r.status in ('done', 'in_progress')) desc,
              paused_exec.updated_at desc
  loop
    if exists (select 1 from public.executions
                where id = swap.active_id and status = 'active') then
      update public.executions
         set status = 'paused', updated_at = now()
       where id = swap.active_id;
      update public.executions
         set status = 'active', updated_at = now()
       where id = swap.paused_id;
    end if;
  end loop;
end $$;

create trigger plans_guard_trigger
  before insert or update on public.plans
  for each row execute function public.plans_guard();
create trigger executions_guard_trigger
  before insert or update on public.executions
  for each row execute function public.executions_guard();

-- Conferência: nenhuma ativa zerada escondendo pausada com registro
-- na mesma planilha; nenhum modelo de seed sem registro como própria.
do $$
begin
  if exists (
    select 1
      from public.executions active_exec
      join public.executions paused_exec
        on paused_exec.plan_id = active_exec.plan_id
       and paused_exec.status = 'paused'
     where active_exec.status = 'active'
       and not exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = active_exec.id
            and r.status in ('done', 'in_progress'))
       and exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = paused_exec.id
            and r.status in ('done', 'in_progress'))
  ) then
    raise exception 'ainda resta execução ativa zerada escondendo registro';
  end if;
  if exists (
    select 1 from public.plans p
     where p.seed_key is not null and p.kind = 'own'
       and not exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
           join public.executions e on e.id = d.execution_id
          where e.plan_id = p.id
            and r.status in ('done', 'in_progress'))
       and not exists (
         select 1 from public.executions e
          where e.plan_id = p.id and e.status = 'active')
  ) then
    raise exception 'ainda resta modelo de seed sem registro como própria';
  end if;
end $$;
