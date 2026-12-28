-- Excluir planilha própria (28/12/2026): Jonatas quer poder excluir
-- a planilha que criou, não só arquivar. O histórico de cargas é do
-- exercício, para sempre — excluir some com a planilha e as
-- execuções da gestão, mas os registros continuam no Histórico.
-- Por isso a exclusão é invisível (deleted_at): prescrição, dias e
-- registros ficam preservados e ligados, só fora da gestão e das
-- listas. Modelo não exclui. Planilha em uso exige pausar a
-- execução antes (o caminho seguro; nada some debaixo do treino).

alter table public.plans add column if not exists deleted_at timestamptz;

-- O nome continua reservado mesmo após excluir: o Histórico mostra
-- de qual planilha cada registro veio, sem ambiguidade com uma nova
-- de mesmo nome.

-- Estrutura de planilha excluída congela, como a arquivada.
create or replace function public.plan_editable(p_plan_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from public.plans
                  where id = p_plan_id and owner_id = auth.uid()
                    and kind = 'own' and archived_at is null
                    and deleted_at is null);
$$;
grant execute on function public.plan_editable(uuid) to authenticated;

-- Excluir (área Planilhas), transacional: só própria do dono, nunca
-- modelo, nunca em uso. Execuções viram arquivadas e a planilha sai
-- da gestão; registros, dias e prescrição ficam preservados para o
-- Histórico do exercício continuar inteiro.
create or replace function public.delete_plan(p_plan_id uuid)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_plan public.plans%rowtype;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  select * into v_plan from public.plans
   where id = p_plan_id and owner_id = auth.uid()
   for update;
  if not found then
    raise exception 'planilha não encontrada';
  end if;
  if v_plan.kind <> 'own' then
    raise exception 'planilha modelo não pode ser excluída';
  end if;
  if v_plan.deleted_at is not null then
    return p_plan_id;
  end if;
  if exists (select 1 from public.executions
              where plan_id = p_plan_id and status = 'active') then
    raise exception
      'planilha em uso não pode ser excluída: pause a execução antes';
  end if;
  update public.executions
     set status = 'archived', updated_at = now()
   where plan_id = p_plan_id and status <> 'archived';
  update public.plans
     set deleted_at = now(),
         archived_at = coalesce(archived_at, now()),
         updated_at = now()
   where id = p_plan_id;
  return p_plan_id;
end $$;
revoke all on function public.delete_plan(uuid) from public;
grant execute on function public.delete_plan(uuid) to authenticated;
