#!/usr/bin/env python3
"""Diagnóstico agregado de planilhas/execuções (homologação).

Imprime só contagens e estados — sem nome de planilha, e-mail ou id —
para o log público do pipeline poder mostrar onde os registros estão
sem expor dado pessoal. Uso no CI, antes e depois das migrações.
"""
import base64
import hashlib
import hmac
import json
import os
import sys
import urllib.error
import urllib.request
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
    # Incidente 29/12/2026: registros do dia sumiram da tela.
    # Só estados, posições, contagens e horários — sem carga, sem
    # nome de pessoa/planilha, sem comentário.
    ("incidente: dia planejado hoje", """
        select e.status, d.week_number, d.day_key, d.planned_date,
               d.status, d.closed_at, count(r.id),
               count(r.id) filter (where r.status = 'done'),
               count(r.id) filter (where r.status = 'in_progress'),
               count(r.id) filter (where r.extra_exercise_id is not null)
          from public.execution_days d
          join public.executions e on e.id = d.execution_id
          left join public.execution_records r
            on r.execution_day_id = d.id
         where d.planned_date = date '2026-12-29'
         group by e.status, d.week_number, d.day_key, d.planned_date,
                  d.status, d.closed_at
         order by 1, 2"""),
    ("incidente: registros do dia de hoje por posicao", """
        select d.week_number, i.position, r.exercise_id, r.status,
               jsonb_array_length(r.sets),
               jsonb_array_length(r.techniques),
               r.extra_exercise_id is not null,
               r.recorded_on, r.created_at, r.updated_at
          from public.execution_days d
          join public.execution_records r on r.execution_day_id = d.id
          left join public.plan_items i on i.id = r.plan_item_id
         where d.planned_date = date '2026-12-29'
         order by d.week_number, i.position nulls last, r.created_at"""),
    ("incidente: prescritos de hoje sem registro", """
        select d.week_number, i.position, i.exercise_id
          from public.execution_days d
          join public.plan_items i on i.day_id = d.plan_day_id
          left join public.execution_records r
            on r.execution_day_id = d.id and r.plan_item_id = i.id
         where d.planned_date = date '2026-12-29' and r.id is null
         order by d.week_number, i.position"""),
    ("incidente: extras de hoje", """
        select d.week_number, x.position, x.exercise_id,
               jsonb_array_length(x.techniques), x.created_at,
               r.status, jsonb_array_length(r.sets)
          from public.execution_days d
          join public.execution_extra_exercises x
            on x.execution_day_id = d.id
          left join public.execution_records r
            on r.extra_exercise_id = x.id
         where d.planned_date = date '2026-12-29'
         order by d.week_number, x.position"""),
    ("incidente: auditoria de hoje por acao/horario", """
        select action, feature, severity, item_type, created_at
          from public.audit_events
         where created_at >= timestamptz '2026-12-29 00:00-03'
         order by created_at"""),
    ("incidente: registros criados/atualizados hoje", """
        select d.week_number, d.planned_date, r.status,
               count(*), min(r.created_at), max(r.updated_at)
          from public.execution_records r
          join public.execution_days d on d.id = r.execution_day_id
         where r.created_at >= timestamptz '2026-12-29 00:00-03'
            or r.updated_at >= timestamptz '2026-12-29 00:00-03'
         group by d.week_number, d.planned_date, r.status
         order by 2, 1, 3"""),
    # Notificações push (30/12/2026): só host do endpoint,
    # tamanhos e horários — sem endpoint, chave ou e-mail.
    ("push: assinaturas por host/tamanhos", """
        select split_part(split_part(endpoint, '/', 3), '.', 1),
               length(endpoint), length(p256dh), length(auth),
               created_at, last_seen_at, count(*)
          from public.push_subscriptions
         group by 1, 2, 3, 4, 5, 6 order by 5"""),
    ("push: preferencias", """
        select daily_training_enabled, daily_training_time, timezone,
               created_at, updated_at, count(*)
          from public.notification_preferences
         group by 1, 2, 3, 4, 5 order by 4"""),
    ("push: config do servidor", """
        select key, length(value), updated_at
          from public.push_server_config order by 1"""),
    ("push: entregas e frases", """
        select (select count(*) from public.notification_deliveries),
               (select count(*) from public.notification_phrase_state)"""),
    ("push: auditoria de notificacoes", """
        select action, created_at from public.audit_events
         where action like 'notifications_%' order by created_at"""),
    # Fila presa por FK do extra (30/12/2026): o que o servidor
    # tem dos dias 29 e 30/12 — só estados/contagens/horários.
    ("fila: dias 29 e 30/12 no servidor", """
        select d.planned_date, d.week_number, d.day_key, d.status,
               d.closed_at, count(r.id),
               count(r.id) filter (where r.status = 'done'),
               count(r.id) filter (where r.extra_exercise_id is not null),
               (select count(*) from public.execution_extra_exercises x
                 where x.execution_day_id = d.id)
          from public.execution_days d
          join public.executions e on e.id = d.execution_id
          left join public.execution_records r
            on r.execution_day_id = d.id
         where d.planned_date in (date '2026-12-29', date '2026-12-30')
           and e.status = 'active'
         group by d.id, d.planned_date, d.week_number, d.day_key,
                  d.status, d.closed_at
         order by d.planned_date"""),
    ("fila: registros criados desde 29/12 por dia planejado", """
        select d.planned_date, r.status, count(*),
               min(r.created_at), max(r.updated_at)
          from public.execution_records r
          join public.execution_days d on d.id = r.execution_day_id
         where r.created_at >= timestamptz '2026-12-29 00:00-03'
            or r.updated_at >= timestamptz '2026-12-29 00:00-03'
         group by d.planned_date, r.status
         order by 1, 2"""),
    ("fila: extras no servidor", """
        select d.planned_date, x.position, x.exercise_id,
               jsonb_array_length(x.techniques), x.created_at,
               r.status
          from public.execution_extra_exercises x
          join public.execution_days d on d.id = x.execution_day_id
          left join public.execution_records r
            on r.extra_exercise_id = x.id
         order by d.planned_date, x.position"""),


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
            # Push: o segredo derivado da senha do banco (mesma
            # derivação do configurar-push.py, sem imprimir o
            # segredo) é aceito pelas RPCs? E o alvo do teste
            # responde para quem tem assinatura?
            try:
                cron_secret = base64.urlsafe_b64encode(
                    hmac.new(password.encode(),
                             b"bulklab-push-cron-v1",
                             hashlib.sha256).digest()
                ).rstrip(b"=").decode()
                cur.execute(
                    "select public.push_server_secret_ok(%s)",
                    (cron_secret,))
                print(f"[{label}] push: segredo derivado aceito: "
                      f"{cur.fetchone()}")
                cur.execute(
                    "select user_id from public.push_subscriptions "
                    "order by created_at limit 1")
                row = cur.fetchone()
                if row:
                    cur.execute(
                        "select kind, day_status, focus is not null, "
                        "jsonb_array_length(subscriptions) "
                        "from public.push_test_target(%s, %s)",
                        (cron_secret, row[0]))
                    print(f"[{label}] push: alvo do teste: "
                          f"{cur.fetchall()}")
                    # Mesma chamada que o Worker faz (PostgREST,
                    # papel anon): status e contagem, sem segredo
                    # nem endpoint no log.
                    supabase_url = os.environ.get("SUPABASE_URL", "")
                    anon_key = os.environ.get("SUPABASE_ANON_KEY", "")
                    if supabase_url and anon_key:
                        req = urllib.request.Request(
                            supabase_url.rstrip("/")
                            + "/rest/v1/rpc/push_test_target",
                            data=json.dumps({
                                "p_secret": cron_secret,
                                "p_user_id": str(row[0]),
                            }).encode(),
                            headers={
                                "apikey": anon_key,
                                "Authorization": f"Bearer {anon_key}",
                                "Content-Type": "application/json",
                            }, method="POST")
                        try:
                            with urllib.request.urlopen(
                                    req, timeout=30) as resp:
                                rows = json.loads(resp.read() or b"[]")
                                print(f"[{label}] push: rpc http "
                                      f"{resp.status} kind="
                                      f"{rows[0]['kind'] if rows else None} "
                                      f"assinaturas="
                                      f"{len(rows[0]['subscriptions']) if rows else 0}")
                        except urllib.error.HTTPError as http_exc:
                            print(f"[{label}] push: rpc http "
                                  f"{http_exc.code} "
                                  f"{http_exc.read()[:200]!r}")
            except Exception as exc:
                conn.rollback()
                print(f"[{label}] push: rpc indisponivel "
                      f"({type(exc).__name__}: {exc})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
