-- Técnica do exercício extra ao fim do dia (29/12/2026): só o
-- extra escolhe técnica na hora do treino (até 3, no máximo 1
-- estrutural, exercício inteiro — mesma combinação da prescrição,
-- validada no core). A escolha mora na linha do extra, no mesmo
-- formato das técnicas do registro (id, nome, tipo, parâmetros),
-- para o card mostrar ⚠️/etiqueta antes de salvar e a escolha
-- sobreviver a fechar a folha ou ficar offline (entra na fila
-- como upsert do extra). Ao salvar, o registro guarda as mesmas
-- técnicas — máxima, histórico e gráfico seguem a combinação
-- realmente feita. Exercício prescrito não muda: técnica dele
-- continua vindo da planilha.
--
-- Auditoria: nenhum evento novo. O trigger do extra só audita
-- insert/delete; trocar a técnica é update e não vira evento.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'execution_extra_exercises'
       and column_name = 'techniques'
  ) then
    alter table public.execution_extra_exercises
      add column techniques jsonb not null default '[]'::jsonb;

    -- Extra já registrado antes desta coluna (ex.: o de hoje):
    -- a técnica que está no registro dele passa a ser a do extra,
    -- para card e folha abrirem do mesmo jeito. Só neste primeiro
    -- momento — depois, quem manda é a escolha na folha, e tirar
    -- a técnica não pode ser desfeito por migração repetida.
    update public.execution_extra_exercises x
       set techniques = r.techniques
      from public.execution_records r
     where r.extra_exercise_id = x.id
       and jsonb_array_length(r.techniques) > 0;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'execution_extra_exercises_techniques_array'
       and conrelid = 'public.execution_extra_exercises'::regclass
  ) then
    alter table public.execution_extra_exercises
      add constraint execution_extra_exercises_techniques_array
      check (jsonb_typeof(techniques) = 'array'
        and jsonb_array_length(techniques) <= 3);
  end if;
end $$;

-- Conferência: nenhuma técnica guardada fora do formato/combinação.
do $$
begin
  if exists (
    select 1 from public.execution_extra_exercises
     where jsonb_typeof(techniques) <> 'array'
        or jsonb_array_length(techniques) > 3
  ) then
    raise exception 'técnica de exercício extra fora do formato';
  end if;
end $$;
