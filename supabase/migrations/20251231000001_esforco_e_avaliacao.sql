-- Esforço percebido e avaliação do treino (30/12/2026, mocks
-- aprovados por Jonatas): ao concluir exercício (ou o conjunto
-- bi/tri-set inteiro) o app pergunta o esforço de 1 a 5, sem
-- obrigar; ao concluir o dia, avaliação de 1 a 5 estrelas
-- obrigatória. Só colunas novas e anuláveis: registro/dia antigo
-- fica sem esforço/avaliação, nada é reescrito e voltar o código
-- atrás ignora as colunas. RLS e grants já existentes das tabelas
-- valem para as colunas novas (dono lê e escreve as próprias).

alter table public.execution_records
  add column if not exists perceived_effort smallint
    check (perceived_effort is null
      or perceived_effort between 1 and 5);

-- Esforço do conjunto: o mesmo valor vai em cada registro do
-- bi/tri-set, amarrado por esta chave (dia + grupo da prescrição),
-- para estatística contar o conjunto uma vez só. Exercício
-- sozinho e extra ficam com null.
alter table public.execution_records
  add column if not exists effort_group_key text;

alter table public.execution_days
  add column if not exists rating smallint
    check (rating is null or rating between 1 and 5);

-- Conferência: nenhum valor fora da escala entrou por outro caminho.
do $$
begin
  if exists (
    select 1 from public.execution_records
     where perceived_effort is not null
       and perceived_effort not between 1 and 5
  ) or exists (
    select 1 from public.execution_days
     where rating is not null and rating not between 1 and 5
  ) then
    raise exception 'esforço/avaliação fora da escala 1-5';
  end if;
end $$;
