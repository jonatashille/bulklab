#!/usr/bin/env python3
"""Envio real controlado de uma notificação de teste (uma vez).

Nasceu do diagnóstico de 30/12/2026: o botão de teste respondia
403 antes de qualquer envio (consulta de convite sem o token do
usuário) e não havia prova de que o serviço de push aceita a
assinatura do dono com o par VAPID do ambiente. Este script, no
deploy de homologação, envia UM teste real para os aparelhos do
dono com o aviso ativado, usando o mesmo par derivado do pipeline
(scripts/configurar-push.py) e o mesmo formato do Worker
(VAPID ES256 + aes128gcm), e imprime só status e motivo do
serviço — nunca endpoint, chave ou dado pessoal.

Uma vez só: grava marcador em push_server_config; deploys
seguintes pulam. Sem assinatura do dono, não faz nada.
"""
import base64
import hashlib
import hmac
import importlib.util
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

MARKER = "teste_real_push_20261230"


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def load_push_secrets(seed: bytes) -> dict:
    path = Path(__file__).with_name("configurar-push.py")
    spec = importlib.util.spec_from_file_location("configurar_push", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.push_secrets(seed)


def vapid_authorization(endpoint: str, secrets: dict) -> str:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, utils

    scalar = int.from_bytes(b64url_decode(secrets["vapid_private"]), "big")
    private_key = ec.derive_private_key(scalar, ec.SECP256R1())
    header = b64url(json.dumps(
        {"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
    claims = b64url(json.dumps({
        "aud": f"{urlparse(endpoint).scheme}://{urlparse(endpoint).netloc}",
        "exp": int(time.time()) + 12 * 60 * 60,
        "sub": "mailto:bulklabapp@gmail.com",
    }, separators=(",", ":")).encode())
    unsigned = f"{header}.{claims}".encode()
    der = private_key.sign(unsigned, ec.ECDSA(hashes.SHA256()))
    r, s = utils.decode_dss_signature(der)
    signature = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    jwt = f"{header}.{claims}.{b64url(signature)}"
    return f"vapid t={jwt}, k={secrets['vapid_public']}"


def encrypt_payload(p256dh: str, auth: str, payload: dict) -> bytes:
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.serialization import (
        Encoding, PublicFormat)

    ua_public = b64url_decode(p256dh)
    auth_secret = b64url_decode(auth)
    ephemeral = ec.generate_private_key(ec.SECP256R1())
    as_public = ephemeral.public_key().public_bytes(
        Encoding.X962, PublicFormat.UncompressedPoint)
    ua_key = ec.EllipticCurvePublicKey.from_encoded_point(
        ec.SECP256R1(), ua_public)
    ecdh_secret = ephemeral.exchange(ec.ECDH(), ua_key)

    def hmac_sha256(key: bytes, data: bytes) -> bytes:
        return hmac.new(key, data, hashlib.sha256).digest()

    key_info = b"WebPush: info\x00" + ua_public + as_public
    ikm = hmac_sha256(
        hmac_sha256(auth_secret, ecdh_secret), key_info + b"\x01")
    salt = os.urandom(16)
    prk = hmac_sha256(salt, ikm)
    cek = hmac_sha256(
        prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]
    nonce = hmac_sha256(
        prk, b"Content-Encoding: nonce\x00\x01")[:12]
    plaintext = json.dumps(payload).encode() + b"\x02"
    ciphertext = AESGCM(cek).encrypt(nonce, plaintext, None)
    return salt + (4096).to_bytes(4, "big") + bytes([len(as_public)]) \
        + as_public + ciphertext


def send_one(subscription: dict, secrets: dict) -> tuple[int, str]:
    payload = {
        "title": "Teste do BulkLab",
        "body": "Notificação funcionando neste aparelho.",
        "url": "/?treino=1",
        "tag": "bulklab-teste",
    }
    request = urllib.request.Request(
        subscription["endpoint"],
        data=encrypt_payload(
            subscription["p256dh"], subscription["auth"], payload),
        method="POST",
        headers={
            "Authorization": vapid_authorization(
                subscription["endpoint"], secrets),
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            "TTL": "86400",
            "Urgency": "normal",
        })
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read().decode(
                "utf-8", "replace")[:300]
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode(
            "utf-8", "replace")[:300]


def main() -> int:
    seed = os.environ.get("SUPABASE_DB_PASSWORD", "")
    project_ref = os.environ.get("SUPABASE_PROJECT_REF", "")
    if not seed or not project_ref:
        print("sem credenciais do ambiente: pulando teste real")
        return 0
    import psycopg2
    import psycopg2.extras

    host = os.environ.get(
        "SUPABASE_POOLER_HOST", "aws-0-sa-east-1.pooler.supabase.com")
    conn = psycopg2.connect(
        host=host, port=5432, dbname="postgres",
        user=f"postgres.{project_ref}", password=seed,
        sslmode="require", connect_timeout=30)
    try:
        with conn, conn.cursor(
                cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                "select value from public.push_server_config "
                "where key = %s", (MARKER,))
            if cur.fetchone():
                print("teste real já feito antes: pulando")
                return 0
            cur.execute("""
                select s.endpoint, s.p256dh, s.auth
                  from public.push_subscriptions s
                  join public.notification_preferences p
                    on p.user_id = s.user_id
                   and p.daily_training_enabled
                  join auth.users u on u.id = s.user_id
                 where lower(u.email) in (
                   select email from public.app_admins)
            """)
            subscriptions = cur.fetchall()
            if not subscriptions:
                print("dono sem aparelho assinado: nada a testar")
                return 0
            secrets = load_push_secrets(seed.encode())
            statuses = []
            for subscription in subscriptions:
                status, detail = send_one(subscription, secrets)
                statuses.append(status)
                print(f"teste real: status {status} {detail}".strip())
            cur.execute(
                "insert into public.push_server_config (key, value) "
                "values (%s, %s) on conflict (key) do nothing",
                (MARKER, ",".join(str(s) for s in statuses)))
            ok = any(200 <= s < 300 for s in statuses)
            return 0 if ok else 1
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
