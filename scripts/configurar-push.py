#!/usr/bin/env python3
"""Configura os segredos de push do ambiente no deploy.

Deriva, de forma determinística e com separação de domínio, o par
VAPID e o segredo do cron a partir da senha do banco do ambiente
(secret do GitHub, conhecida só pelo pipeline):

- a chave privada VAPID e o segredo do cron vão para arquivos
  temporários do runner, que o workflow entrega ao Wrangler como
  secret do Worker e apaga em seguida;
- no banco entra só o SHA-256 do segredo do cron
  (push_server_config), que as RPCs push_* conferem;
- nada de segredo é impresso: a saída mostra só nomes e tamanhos.

Derivar em vez de gerar e guardar evita ação manual e mantém as
assinaturas válidas entre deploys (a chave pública não muda).
Trocar a senha do banco troca as chaves: assinaturas antigas
morrem e cada aparelho assina de novo ao abrir a tela.

Uso no pipeline:
  SUPABASE_DB_PASSWORD=... SUPABASE_PROJECT_REF=... \
  PUSH_SECRETS_DIR=/tmp/push-secrets \
  python3 scripts/configurar-push.py

Uso local (só conferir a derivação, sem banco):
  BULKLAB_PUSH_SEED=teste python3 scripts/configurar-push.py --dry-run
"""
import base64
import hashlib
import hmac
import os
import stat
import sys
from pathlib import Path

# Curva P-256 (prime256v1), a do Web Push/VAPID.
P = 0xFFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF
A = P - 3
B = 0x5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B
GX = 0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296
GY = 0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5
N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def derive(seed: bytes, label: bytes) -> bytes:
    return hmac.new(seed, label, hashlib.sha256).digest()


def point_add(p1, p2):
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    x1, y1 = p1
    x2, y2 = p2
    if x1 == x2 and (y1 + y2) % P == 0:
        return None
    if p1 == p2:
        slope = (3 * x1 * x1 + A) * pow(2 * y1, -1, P) % P
    else:
        slope = (y2 - y1) * pow(x2 - x1, -1, P) % P
    x3 = (slope * slope - x1 - x2) % P
    y3 = (slope * (x1 - x3) - y1) % P
    return (x3, y3)


def public_key_bytes(private_scalar: int) -> bytes:
    point = None
    addend = (GX, GY)
    scalar = private_scalar
    while scalar:
        if scalar & 1:
            point = point_add(point, addend)
        addend = point_add(addend, addend)
        scalar >>= 1
    x, y = point
    return b"\x04" + x.to_bytes(32, "big") + y.to_bytes(32, "big")


def push_secrets(seed: bytes) -> dict:
    scalar = int.from_bytes(
        derive(seed, b"bulklab-vapid-private-v1"), "big") % (N - 1) + 1
    cron_secret = b64url(derive(seed, b"bulklab-push-cron-v1"))
    return {
        "vapid_public": b64url(public_key_bytes(scalar)),
        "vapid_private": b64url(scalar.to_bytes(32, "big")),
        "cron_secret": cron_secret,
        "cron_secret_sha256": hashlib.sha256(
            cron_secret.encode()).hexdigest(),
    }


def write_secret_file(path: Path, value: str) -> None:
    path.write_text(value)
    path.chmod(stat.S_IRUSR | stat.S_IWUSR)


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    seed_text = os.environ.get("BULKLAB_PUSH_SEED") or os.environ.get(
        "SUPABASE_DB_PASSWORD", "")
    if not seed_text:
        print("sem semente: defina SUPABASE_DB_PASSWORD", file=sys.stderr)
        return 1
    secrets = push_secrets(seed_text.encode())
    # A chave pública não é segredo; os demais só pelo tamanho.
    print("vapid_public", secrets["vapid_public"])
    print("vapid_private len", len(secrets["vapid_private"]))
    print("cron_secret len", len(secrets["cron_secret"]))
    if dry_run:
        return 0

    secrets_dir = Path(os.environ.get("PUSH_SECRETS_DIR", "/tmp/push-secrets"))
    secrets_dir.mkdir(parents=True, exist_ok=True)
    write_secret_file(secrets_dir / "vapid_public", secrets["vapid_public"])
    write_secret_file(secrets_dir / "vapid_private", secrets["vapid_private"])
    write_secret_file(secrets_dir / "cron_secret", secrets["cron_secret"])

    # Só o hash do segredo do cron entra no banco.
    import psycopg2

    project_ref = os.environ["SUPABASE_PROJECT_REF"]
    host = os.environ.get(
        "SUPABASE_POOLER_HOST", "aws-0-sa-east-1.pooler.supabase.com")
    conn = psycopg2.connect(
        host=host, port=5432, dbname="postgres",
        user=f"postgres.{project_ref}",
        password=os.environ["SUPABASE_DB_PASSWORD"],
        sslmode="require", connect_timeout=30)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(
                """
                insert into public.push_server_config (key, value)
                values ('cron_secret_sha256', %s)
                on conflict (key) do update
                  set value = excluded.value, updated_at = now()
                """,
                (secrets["cron_secret_sha256"],))
    finally:
        conn.close()
    print("hash do segredo do cron gravado no banco")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
