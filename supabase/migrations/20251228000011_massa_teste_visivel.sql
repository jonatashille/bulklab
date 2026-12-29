-- Massa de teste visível (28/12/2026): a execução preenchida pela
-- migração anterior ficou 'completed' e o dono ficou sem planilha em
-- uso — a tela de Treino abria vazia ("Nenhuma planilha em uso") e os
-- dados só apareciam no Histórico. Volta a execução da massa para
-- 'active' (todas as semanas fechadas, registros visíveis no Treino e
-- no Histórico); para testar registro novo, ele pausa/reabre um dia
-- ou inicia outra execução na área Planilhas. Só age se a massa
-- existir e não houver outra execução ativa do dono.
do $$
declare
  v_exec uuid;
  v_owner uuid;
begin
  select e.id, e.owner_id into v_exec, v_owner
    from public.executions e
    join public.plans p on p.id = e.plan_id
   where p.name = 'Protocol Black Adaptada'
     and e.status = 'completed'
     and exists (select 1 from public.execution_days d
                  where d.execution_id = e.id
                    and d.comment like 'Massa de teste de homologação%')
   limit 1;
  if v_exec is null then
    return;
  end if;
  if exists (select 1 from public.executions
              where owner_id = v_owner and status = 'active') then
    return;
  end if;
  update public.executions
     set status = 'active', updated_at = now()
   where id = v_exec;
end $$;
