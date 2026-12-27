-- Padrão das técnicas estruturais com quedas (27/12/2026): Drop-Set
-- nasce com 1 queda e 0s de pausa. Completa só o que falta no
-- catálogo, sem sobrescrever valor já ajustado. As prescrições
-- existentes são completadas na leitura pelo cliente
-- (withTechniqueParamDefaults), sem reescrever plan_item_techniques.

update public.techniques
set params = '{"drops": 1, "pauseSec": 0}'::jsonb || coalesce(params, '{}'::jsonb)
where name = 'Drop-Set'
  and (not (params ? 'drops') or not (params ? 'pauseSec'));

update public.techniques
set params = '{"drops": 2, "pauseSec": 15}'::jsonb || coalesce(params, '{}'::jsonb)
where name = 'Rest-Pause'
  and (not (params ? 'drops') or not (params ? 'pauseSec'));

update public.techniques
set params = '{"drops": 2, "pauseSec": 10}'::jsonb || coalesce(params, '{}'::jsonb)
where name = 'Rest-Pause 10s'
  and (not (params ? 'drops') or not (params ? 'pauseSec'));

update public.techniques
set params = '{"drops": 1, "pauseSec": 15}'::jsonb || coalesce(params, '{}'::jsonb)
where name = '1 Rest'
  and (not (params ? 'drops') or not (params ? 'pauseSec'));
