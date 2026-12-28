-- Lista das 21h (27/12/2026): registro em andamento, descrição de
-- técnica editável pelo cliente e parâmetros de Cluster/Tensão
-- Progressiva no catálogo.

-- Registro começado mas ainda não fechado: 'in_progress' além de
-- 'done'/'skipped'. O nome da constraint é o padrão do Postgres para
-- o check inline da coluna status.
alter table public.execution_records
  drop constraint if exists execution_records_status_check;
alter table public.execution_records
  add constraint execution_records_status_check
  check (status in ('done', 'skipped', 'in_progress'));

-- Descrição da técnica editável na tela de detalhe do catálogo. A
-- política RLS de update para convidado aprovado já existe
-- ("techniques: editar vídeo", que vale para qualquer coluna); o que
-- faltava era o grant da coluna. updated_at já tem grant.
grant update (description) on public.techniques to authenticated;

-- Tensão Progressiva vira registro em escada: 1s de pico por degrau.
update public.techniques
set params = coalesce(params, '{}'::jsonb)
      || '{"recordType": "ladder", "ladderStepSec": 1}'::jsonb,
    description = 'Escada de tensão: faça 1 repetição com 1 segundo de pico de contração, depois 2 repetições com 2 segundos de pico, depois 3 repetições com 3 segundos, e assim por diante, subindo um degrau por vez sem relaxar entre eles. Registre até qual degrau você completou e quantas repetições parciais fez no degrau seguinte.'
where lower(name) = 'tensão progressiva';

-- Cluster: blocos de 3 reps com 10s de descanso entre blocos.
-- Completa só o que falta, sem sobrescrever valor já ajustado.
update public.techniques
set params = '{"blockReps": 3, "blockRestSec": 10}'::jsonb
      || coalesce(params, '{}'::jsonb)
where lower(name) = 'cluster'
  and (not (coalesce(params, '{}'::jsonb) ? 'blockReps')
       or not (coalesce(params, '{}'::jsonb) ? 'blockRestSec'));
