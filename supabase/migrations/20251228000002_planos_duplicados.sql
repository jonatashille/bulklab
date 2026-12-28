-- Correção de dados (28/12/2026): planilhas do mesmo dono com o mesmo
-- nome confundem a abertura do treino (uma hora abre uma, outra hora
-- abre outra). Para cada grupo de nomes duplicados, a planilha com
-- dados (mais registros, semana mais avançada) mantém o nome; as
-- demais ganham sufixo " 2", " 3"... sem apagar nada. Se a execução
-- ativa for de uma das renomeadas e a planilha com dados tiver
-- execução pausada, a ativa passa a ser a com dados. Idempotente:
-- sem duplicados, não faz nada. Genérica, sem dado pessoal.

do $$
declare
  grp record;
  keeper_id uuid;
  keeper_records int;
  keeper_week int;
  dup record;
  dup_ids uuid[];
  n int;
  new_name text;
  active_plan uuid;
  keeper_exec record;
begin
  for grp in
    select owner_id, name
    from public.plans
    group by owner_id, name
    having count(*) > 1
  loop
    -- A que mantém o nome: mais registros feitos/em andamento, depois
    -- semana fechada mais avançada, depois a mais antiga.
    select p.id,
           (select count(*)
              from public.execution_records r
              join public.execution_days d on d.id = r.execution_day_id
              join public.executions e on e.id = d.execution_id
             where e.plan_id = p.id
               and r.status in ('done', 'in_progress')),
           coalesce((select max(d.week_number)
              from public.execution_days d
              join public.executions e on e.id = d.execution_id
             where e.plan_id = p.id and d.status <> 'pending'), 0)
      into keeper_id, keeper_records, keeper_week
      from public.plans p
     where p.owner_id = grp.owner_id and p.name = grp.name
     order by 2 desc, 3 desc, p.created_at asc
     limit 1;

    raise notice 'duplicadas "%": mantem % (% registros, semana %)',
      grp.name, keeper_id, keeper_records, keeper_week;

    dup_ids := array[]::uuid[];
    n := 2;
    for dup in
      select id from public.plans
       where owner_id = grp.owner_id and name = grp.name and id <> keeper_id
       order by created_at asc
    loop
      loop
        new_name := grp.name || ' ' || n;
        exit when not exists (
          select 1 from public.plans
           where owner_id = grp.owner_id and name = new_name);
        n := n + 1;
      end loop;
      update public.plans
         set name = new_name, updated_at = now()
       where id = dup.id;
      raise notice 'duplicadas "%": % renomeada para "%"',
        grp.name, dup.id, new_name;
      dup_ids := dup_ids || dup.id;
      n := n + 1;
    end loop;

    -- Execução em uso: se a ativa é de uma renomeada (ou não há ativa)
    -- e a planilha com dados tem execução pausada, ela vira a ativa.
    select plan_id into active_plan
      from public.executions
     where owner_id = grp.owner_id and status = 'active';

    select id, status into keeper_exec
      from public.executions
     where plan_id = keeper_id
     order by (status = 'active') desc, updated_at desc
     limit 1;

    if keeper_exec.id is not null and keeper_exec.status = 'paused'
       and (active_plan is null or active_plan = any (dup_ids)) then
      update public.executions
         set status = 'paused', updated_at = now()
       where owner_id = grp.owner_id and status = 'active';
      update public.executions
         set status = 'active', updated_at = now()
       where id = keeper_exec.id;
      raise notice 'duplicadas "%": execucao ativa passa a ser a da planilha com dados (%)',
        grp.name, keeper_id;
    end if;
  end loop;

  -- Conferência: nenhum nome duplicado pode restar.
  if exists (
    select 1 from public.plans
     group by owner_id, name
    having count(*) > 1
  ) then
    raise exception 'ainda restam planilhas com nome duplicado';
  end if;
end $$;
