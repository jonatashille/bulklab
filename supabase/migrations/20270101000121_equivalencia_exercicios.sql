-- Equivalência dos exercícios novos das importações (02/01/2027).
-- Regra do Jonatas: o destino do link do vídeo na planilha mostra
-- qual é o exercício de verdade; se já existe no catálogo com outro
-- nome, usa-se o cadastro existente, sem duplicar. Os 33 cadastros
-- novos (ids 9001-9091) foram conferidos um a um pelo slug de
-- destino do link nos PDFs: 18 apontavam para exercício já
-- existente e são mesclados abaixo (itens das planilhas e payload
-- de seed passam a apontar para o cadastro existente, o nome da
-- planilha vira apelido dele e o cadastro duplicado é arquivado).
-- Os outros 15 apontavam para aula própria, sem equivalente no
-- catálogo, e ficam como estão. Idempotente: rodar de novo não
-- muda nada. Registros de execução não são tocados.

do $$
declare
  v_map constant jsonb := '{
    "9001": 24,   "9021": 24,   "9004": 60,   "9032": 358,
    "9033": 37,   "9034": 76,   "9041": 147,  "9042": 327,
    "9052": 9043, "9045": 250,  "9051": 460,  "9053": 265,
    "9058": 43,   "9059": 434,  "9060": 450,  "9062": 59,
    "9071": 36,   "9081": 149
  }'::jsonb;
  v_old text;
  v_new bigint;
begin
  perform set_config('bulklab.audit_suppress', '1', true);

  for v_old, v_new in
    select key, value::bigint from jsonb_each_text(v_map)
  loop
    -- Itens das planilhas já importadas apontam para o equivalente.
    update public.plan_items
       set exercise_id = v_new
     where exercise_id = v_old::bigint;

    -- Payload de seed (banco novo) idem: troca o "e" dos itens.
    update public.plan_seed_payload
       set payload = regexp_replace(
             payload::text,
             '"e": ' || v_old || '([,}])',
             '"e": ' || v_new::text || '\1',
             'g')::jsonb
     where id = 1;

    -- O nome usado na planilha vira apelido do cadastro existente,
    -- para a próxima importação casar direto.
    insert into public.exercise_aliases (exercise_id, alias)
    select v_new, name from public.exercises where id = v_old::bigint
    on conflict do nothing;

    -- Cadastro duplicado sai de circulação (arquivado, não apagado:
    -- histórico e referências antigas continuam íntegros).
    update public.exercises
       set archived = true,
           video_note = 'Mesclado por equivalência do vídeo em '
             || '02/01/2027: o destino do link era o exercício '
             || v_new::text || ' do catálogo.'
     where id = v_old::bigint and not archived;
  end loop;
end $$;
