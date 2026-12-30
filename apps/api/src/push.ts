// Web Push padrão (RFC 8030/8291/8292) com WebCrypto, do jeito
// que o Cloudflare Workers oferece: VAPID ES256 para assinar e
// aes128gcm para criptografar o payload com as chaves da
// assinatura do aparelho. Sem biblioteca de Node (web-push não
// roda em Worker) e sem segredo no código: as chaves chegam por
// secret do Worker, gravadas pelo pipeline.

export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  /** Chave pública base64url (ponto P-256 sem compressão, 65 bytes). */
  publicKey: string;
  /** Chave privada base64url (escalar de 32 bytes). */
  privateKey: string;
  /** Contato do remetente exigido pelo VAPID (mailto: ou https:). */
  subject: string;
}

export interface PushPayload {
  title: string;
  body: string;
  /** Para onde o toque na notificação leva dentro do app. */
  url: string;
  tag: string;
}

const encoder = new TextEncoder();

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/")
    + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function hmacSha256(
  key: Uint8Array, data: Uint8Array,
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, data as BufferSource);
  return new Uint8Array(signature);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** JWT VAPID (ES256) para o serviço de push do endpoint. */
export async function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const audience = new URL(endpoint).origin;
  const header = base64UrlEncode(encoder.encode(
    JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64UrlEncode(encoder.encode(JSON.stringify({
    aud: audience,
    exp: nowSeconds + 12 * 60 * 60,
    sub: keys.subject,
  })));
  const unsigned = `${header}.${claims}`;
  const publicBytes = base64UrlDecode(keys.publicKey);
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: base64UrlEncode(publicBytes.slice(1, 33)),
      y: base64UrlEncode(publicBytes.slice(33, 65)),
      d: keys.privateKey,
    },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    encoder.encode(unsigned) as BufferSource,
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
  return `vapid t=${jwt}, k=${keys.publicKey}`;
}

/**
 * Corpo criptografado aes128gcm (RFC 8291): salt, tamanho do
 * registro, chave pública efêmera e o payload cifrado com a
 * chave do aparelho. Só o aparelho da assinatura consegue abrir.
 */
export async function encryptPushPayload(
  subscription: PushSubscriptionKeys,
  payload: PushPayload,
): Promise<Uint8Array> {
  const uaPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);
  const ephemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(
    await crypto.subtle.exportKey("raw", ephemeral.publicKey));
  const uaKey = await crypto.subtle.importKey(
    "raw", uaPublic as BufferSource,
    { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey }, ephemeral.privateKey, 256));

  const keyInfo = concatBytes([
    encoder.encode("WebPush: info"), new Uint8Array([0]),
    uaPublic, asPublic,
  ]);
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const ikm = await hmacSha256(
    prkKey, concatBytes([keyInfo, new Uint8Array([1])]));

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = (await hmacSha256(prk, concatBytes([
    encoder.encode("Content-Encoding: aes128gcm"),
    new Uint8Array([0, 1]),
  ]))).slice(0, 16);
  const nonce = (await hmacSha256(prk, concatBytes([
    encoder.encode("Content-Encoding: nonce"),
    new Uint8Array([0, 1]),
  ]))).slice(0, 12);

  // Delimitador 0x02 fecha o último registro (sem padding extra:
  // o payload é curto e o tamanho não vaza nada útil).
  const plaintext = concatBytes([
    encoder.encode(JSON.stringify(payload)), new Uint8Array([2]),
  ]);
  const aesKey = await crypto.subtle.importKey(
    "raw", cek as BufferSource, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as BufferSource }, aesKey,
    plaintext as BufferSource));

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);
  return concatBytes([
    salt, recordSize, new Uint8Array([asPublic.length]),
    asPublic, ciphertext,
  ]);
}

export interface PushSendResult {
  endpoint: string;
  /** Status HTTP do serviço de push; 0 quando nem respondeu. */
  status: number;
  /** Corpo da recusa do serviço (sem segredo), para diagnóstico. */
  detail?: string;
}

/** Envia uma notificação para um aparelho. Nunca lança. */
export async function sendPushNotification(
  subscription: PushSubscriptionKeys,
  payload: PushPayload,
  keys: VapidKeys,
  fetchFn: typeof fetch = fetch,
): Promise<PushSendResult> {
  try {
    const [authorization, body] = await Promise.all([
      vapidAuthorization(subscription.endpoint, keys),
      encryptPushPayload(subscription, payload),
    ]);
    const response = await fetchFn(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: "normal",
      },
      body: body as BodyInit,
    });
    if (response.ok) {
      return { endpoint: subscription.endpoint, status: response.status };
    }
    // O corpo da recusa diz o motivo (ex.: credencial VAPID não
    // corresponde à da assinatura). Sem ele, 403 vira chute.
    const detail = (await response.text().catch(() => ""))
      .trim().slice(0, 300);
    return {
      endpoint: subscription.endpoint,
      status: response.status,
      ...(detail ? { detail } : {}),
    };
  } catch {
    return { endpoint: subscription.endpoint, status: 0 };
  }
}

/** Assinatura morta: o serviço de push diz que ela não existe mais. */
export function isGoneSubscription(status: number): boolean {
  return status === 404 || status === 410;
}

/**
 * O par VAPID do servidor confere? Assina um texto de teste com a
 * privada e verifica com a pública. Só sim/não, sem expor chave:
 * é a auto-checagem que faltou no diagnóstico de 30/12/2026.
 */
export async function vapidPairMatches(keys: VapidKeys): Promise<boolean> {
  try {
    const publicBytes = base64UrlDecode(keys.publicKey);
    if (publicBytes.length !== 65 || publicBytes[0] !== 4) return false;
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      {
        kty: "EC",
        crv: "P-256",
        x: base64UrlEncode(publicBytes.slice(1, 33)),
        y: base64UrlEncode(publicBytes.slice(33, 65)),
        d: keys.privateKey,
      },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    const publicKey = await crypto.subtle.importKey(
      "raw", publicBytes as BufferSource,
      { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const data = encoder.encode("bulklab-push-auto-checagem");
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      privateKey, data as BufferSource);
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey, signature, data as BufferSource);
  } catch {
    return false;
  }
}
