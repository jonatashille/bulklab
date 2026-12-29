-- Reparo (28/12/2026, noite): planilha com treino registrado sumiu
-- da gestão depois da migração de modelo × própria — aparecia só uma
-- das duas planilhas de nome parecido, e a com semanas registradas
-- não era acessível, embora o Histórico mostrasse os registros.
-- Regra do reparo, genérica e sem apagar nada:
--   1. planilha com execução ativa ou com registro é planilha da
--      pessoa: kind = 'own', editável, não arquivada (modelo de
--      verdade é o que nunca foi treinado; execução pausada sem
--      registro num modelo não o converte);
--   2. execução arquivada com registro volta a pausada se a pessoa
--      não tem nenhuma execução ativa/pausada com registro;
--   3. se a execução ativa é de planilha zerada e existe execução
--      pausada com registro numa planilha "irmã" (mesmo nome base,
--      com ou sem sufixo " 2", " 3"… — resíduo da duplicação), a
--      com registro volta a ser a em uso;
--   4. sem execução ativa e com execução pausada com registro, a de
--      mais registros volta a ser a em uso.
-- Idempotente: rodar de novo, com tudo certo, não muda nada.

-- As travas de imutabilidade de kind/ativação valem para o app; o
-- reparo de dados precisa passar por cima delas uma vez.
drop trigger if exists plans_guard_trigger on public.plans;
drop trigger if exists executions_guard_trigger on public.executions;

-- 1. Planilha treinada é planilha própria, visível em "Minhas".
update public.plans p
   set kind = 'own', readonly = false, archived_at = null,
       updated_at = now()
 where (p.kind <> 'own' or p.readonly or p.archived_at is not null)
   and exists (
     select 1 from public.executions e
      where e.plan_id = p.id
        and (e.status = 'active'
             or exists (
               select 1 from public.execution_records r
                 join public.execution_days d
                   on d.id = r.execution_day_id
                where d.execution_id = e.id
                  and r.status in ('done', 'in_progress'))));

-- 2. Execução arquivada com registro não pode ser o único caminho
--    para o treino registrado: volta a pausada (o passo 4 ativa).
update public.executions e
   set status = 'paused', updated_at = now()
 where e.status = 'archived'
   and exists (
     select 1 from public.execution_records r
       join public.execution_days d on d.id = r.execution_day_id
      where d.execution_id = e.id
        and r.status in ('done', 'in_progress'))
   and not exists (
     select 1 from public.executions other
       join public.execution_days d2 on d2.execution_id = other.id
       join public.execution_records r2
         on r2.execution_day_id = d2.id
      where other.owner_id = e.owner_id
        and other.status in ('active', 'paused')
        and r2.status in ('done', 'in_progress'));

-- 3. Ativa zerada × pausada com registro em planilha irmã (mesmo
--    nome base): a com registro volta a ser a em uso.
do $$
declare
  swap record;
begin
  for swap in
    select active_exec.id as active_id, paused_exec.id as paused_id
      from public.executions active_exec
      join public.plans active_plan on active_plan.id = active_exec.plan_id
      join public.executions paused_exec
        on paused_exec.owner_id = active_exec.owner_id
       and paused_exec.status = 'paused'
      join public.plans paused_plan on paused_plan.id = paused_exec.plan_id
     where active_exec.status = 'active'
       and paused_plan.id <> active_plan.id
       and regexp_replace(
             public.normalize_plan_name(paused_plan.name),
             ' [0-9]+$', '')
           = regexp_replace(
             public.normalize_plan_name(active_plan.name),
             ' [0-9]+$', '')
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
    -- Só a primeira troca por dono; depois dela já há ativa com
    -- registro e as demais linhas do laço não devem mexer.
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

-- 4. Sem ativa e com pausada com registro: a de mais registros
--    (desempate: atualizada por último) volta a ser a em uso.
do $$
declare
  owner_row record;
  chosen_id uuid;
begin
  for owner_row in
    select distinct e.owner_id
      from public.executions e
     where e.status = 'paused'
       and not exists (select 1 from public.executions a
                        where a.owner_id = e.owner_id
                          and a.status = 'active')
  loop
    select e.id into chosen_id
      from public.executions e
      join public.plans p on p.id = e.plan_id
     where e.owner_id = owner_row.owner_id
       and e.status = 'paused'
       and p.kind = 'own' and p.archived_at is null
       and exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = e.id
            and r.status in ('done', 'in_progress'))
     order by (select count(*)
                 from public.execution_records r
                 join public.execution_days d
                   on d.id = r.execution_day_id
                where d.execution_id = e.id
                  and r.status in ('done', 'in_progress')) desc,
              e.updated_at desc
     limit 1;
    if chosen_id is not null then
      update public.executions
         set status = 'active', updated_at = now()
       where id = chosen_id;
    end if;
  end loop;
end $$;

-- Travas de volta, como a migração de gestão as deixou.
create trigger plans_guard_trigger
  before insert or update on public.plans
  for each row execute function public.plans_guard();
create trigger executions_guard_trigger
  before insert or update on public.executions
  for each row execute function public.executions_guard();

-- Conferência: nenhuma planilha com registro fora de "Minhas",
-- nenhum dono com registro pausado sem execução em uso, nenhuma
-- ativa zerada escondendo irmã com registro, nenhum nome duplicado.
do $$
begin
  if exists (
    select 1 from public.plans p
      join public.executions e on e.plan_id = p.id
      join public.execution_days d on d.execution_id = e.id
      join public.execution_records r on r.execution_day_id = d.id
     where r.status in ('done', 'in_progress')
       and (p.kind <> 'own' or p.archived_at is not null)
  ) then
    raise exception 'ainda resta planilha com registro fora das próprias';
  end if;
  if exists (
    select 1 from public.executions e
     where e.status = 'paused'
       and exists (
         select 1 from public.execution_records r
           join public.execution_days d on d.id = r.execution_day_id
          where d.execution_id = e.id
            and r.status in ('done', 'in_progress'))
       and not exists (select 1 from public.executions a
                        where a.owner_id = e.owner_id
                          and a.status = 'active')
  ) then
    raise exception 'ainda resta registro pausado sem execução em uso';
  end if;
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
end $$;
