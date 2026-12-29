#!/usr/bin/env python3
"""Diagnóstico agregado de planilhas/execuções (homologação).

Imprime só contagens e estados — sem nome de planilha, e-mail ou id —
para o log público do pipeline poder mostrar onde os registros estão
sem expor dado pessoal. Uso no CI, antes e depois das migrações.
"""
import os
import sys
from urllib.parse import quote

import psycopg2

QUERIES = [
    ("planilhas por tipo/arquivada/seed", """
        select kind, archived_at is not null, seed_key is not null, count(*)
          from public.plans group by 1, 2, 3 order by 1, 2, 3"""),
    ("planilhas com registro por tipo/arquivada/seed", """
        select p.kind, p.archived_at is not null, p.seed_key is not null,
               count(distinct p.id)
          from public.plans p
          join public.executions e on e.plan_id = p.id
          join public.execution_days d on d.execution_id = e.id
          join public.execution_records r on r.execution_day_id = d.id
         where r.status in ('done', 'in_progress')
         group by 1, 2, 3 order by 1, 2, 3"""),
    ("execucoes por status/registros", """
        select e.status,
               count(distinct e.id),
               count(r.id) filter (where r.status in ('done', 'in_progress')),
               coalesce(max(d.week_number) filter
                 (where r.status in ('done', 'in_progress')), 0)
          from public.executions e
          left join public.execution_days d on d.execution_id = e.id
          left join public.execution_records r on r.execution_day_id = d.id
         group by 1 order by 1"""),
    ("por planilha com execucao (sem nome/id)", """
        select p.kind, p.archived_at is not null, p.seed_key is not null,
               p.name ~ ' [0-9]+$', e.status,
               count(r.id) filter (where r.status in ('done', 'in_progress')),
               coalesce(max(d.week_number) filter
                 (where r.status in ('done', 'in_progress')), 0),
               count(distinct d.week_number) filter
                 (where r.status = 'done')
          from public.plans p
          join public.executions e on e.plan_id = p.id
          left join public.execution_days d on d.execution_id = e.id
          left join public.execution_records r on r.execution_day_id = d.id
         group by p.id, e.id
         order by 6 desc"""),
    ("modelos por visibilidade/autor", """
        select visibility, author_name is not null, count(*)
          from public.plans where kind = 'model' and deleted_at is null
         group by 1, 2 order by 1, 2"""),
    ("nomes duplicados normalizados", """
        select count(*) from (
          select owner_id, public.normalize_plan_name(name)
            from public.plans group by 1, 2 having count(*) > 1) s"""),
    ("donos com registro sem execucao ativa", """
        select count(distinct e.owner_id)
          from public.executions e
          join public.execution_days d on d.execution_id = e.id
          join public.execution_records r on r.execution_day_id = d.id
         where r.status in ('done', 'in_progress')
           and not exists (select 1 from public.executions a
                            where a.owner_id = e.owner_id
                              and a.status = 'active')"""),
    ("registros por status/semana/series (agregado)", """
        select r.status, count(*), coalesce(max(d.week_number), 0),
               coalesce(sum(jsonb_array_length(r.sets)), 0),
               count(*) filter (where jsonb_array_length(r.sets) = 0)
          from public.execution_records r
          join public.execution_days d on d.id = r.execution_day_id
         group by 1 order by 1"""),
    ("dias por status (agregado)", """
        select status, count(*), min(planned_date), max(planned_date)
          from public.execution_days group by 1 order by 1"""),

]


def main() -> int:
    ref = os.environ["SUPABASE_PROJECT_REF"]
    password = quote(os.environ["SUPABASE_DB_PASSWORD"], safe="")
    url = (f"postgresql://postgres.{ref}:{password}"
           "@aws-0-sa-east-1.pooler.supabase.com:5432/postgres")
    label = sys.argv[1] if len(sys.argv) > 1 else "diagnostico"
    with psycopg2.connect(url) as conn:
        with conn.cursor() as cur:
            for title, sql in QUERIES:
                try:
                    cur.execute(sql)
                    rows = cur.fetchall()
                except Exception as exc:  # coluna nova ainda não existe etc.
                    conn.rollback()
                    print(f"[{label}] {title}: indisponivel ({type(exc).__name__})")
                    continue
                print(f"[{label}] {title}: {rows}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
