-- Modelo em branco em "Minhas planilhas" (28/12/2026, noite):
-- depois do reparo anterior apareceu uma "Protocol Black" em
-- branco que não apagava. Era o modelo de seed com uma execução
-- pausada SEM registro: a lista promovia qualquer execução
-- pausada a "planilha com treino" e ela caía em Minhas, mas
-- modelo não exclui — clicava e ela ficava lá. A regra da lista
-- foi corrigida no app (pausada zerada não é treino); aqui o dado
-- é limpo: execução não ativa e sem registro em planilha modelo
-- é arquivada (não apagada) e modelo de seed sem registro volta
-- a ser modelo. Planilha própria vazia não é tocada: ela pode
-- ser excluída pela pessoa. Idempotente, sem apagar registro.

drop trigger if exists plans_guard_trigger on public.plans;
drop trigger if exists executions_guard_trigger on public.executions;

update public.executions e
   set status = 'archived', updated_at = now()
  from public.plans p
 where p.id = e.plan_id
   and p.kind = 'model'
   and e.status in ('paused', 'completed')
   and not exists (
     select 1 from public.execution_records r
       join public.execution_days d on d.id = r.execution_day_id
      where d.execution_id = e.id
        and r.status in ('done', 'in_progress'));

update public.plans p
   set kind = 'model', readonly = true, updated_at = now()
 where p.seed_key is not null
   and p.kind = 'own'
   and p.deleted_at is null
   and not exists (
     select 1 from public.executions e
      where e.plan_id = p.id and e.status = 'active')
   and not exists (
     select 1 from public.execution_records r
       join public.execution_days d on d.id = r.execution_day_id
       join public.executions e on e.id = d.execution_id
      where e.plan_id = p.id
        and r.status in ('done', 'in_progress'));

create trigger plans_guard_trigger
  before insert or update on public.plans
  for each row execute function public.plans_guard();
create trigger executions_guard_trigger
  before insert or update on public.executions
  for each row execute function public.executions_guard();

-- Conferência: nenhum modelo com execução pausada/concluída zerada
-- (era o que promovia o modelo para "Minhas planilhas").
do $$
begin
  if exists (
    select 1
      from public.executions e
      join public.plans p on p.id = e.plan_id
     where p.kind = 'model'
       and e.status in ('paused', 'completed')
       and not exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = e.id
            and r.status in ('done', 'in_progress'))
  ) then
    raise exception 'ainda resta modelo com execução zerada pausada/concluída';
  end if;
end $$;
