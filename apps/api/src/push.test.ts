import { describe, expect, it, vi } from "vitest";
import {
  base64UrlDecode, base64UrlEncode, encryptPushPayload,
  isGoneSubscription, sendPushNotification, vapidAuthorization,
  type PushSubscriptionKeys, type VapidKeys,
} from "./push.js";
import {
  createPushService, type DueNotificationRow, type PushDatabase,
  type TestTargetRow,
} from "./push-server.js";

// Par VAPID e assinatura gerados na hora com WebCrypto, como o
// navegador e o pipeline fazem: o teste confere a criptografia
// abrindo o payload do outro lado, igual ao aparelho.
async function makeVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return {
    publicKey: base64UrlEncode(publicRaw),
    privateKey: jwk.d!,
    subject: "mailto:teste@example.com",
  };
}

async function makeSubscription() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const subscription: PushSubscriptionKeys = {
    endpoint: "https://push.example.com/assinatura-1",
    p256dh: base64UrlEncode(publicRaw),
    auth: base64UrlEncode(auth),
  };
  return { pair, publicRaw, auth, subscription };
}

async function hmac(key: Uint8Array, data: Uint8Array) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]);
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, data as BufferSource));
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

describe("base64url", () => {
  it("ida e volta sem padding", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253]);
    expect(base64UrlDecode(base64UrlEncode(bytes))).toEqual(bytes);
    expect(base64UrlEncode(bytes)).not.toContain("=");
  });
});

describe("VAPID", () => {
  it("assina JWT ES256 com audiência do endpoint", async () => {
    const keys = await makeVapidKeys();
    const authorization = await vapidAuthorization(
      "https://fcm.googleapis.com/fcm/send/abc", keys, 1_700_000_000);
    expect(authorization.startsWith("vapid t=")).toBe(true);
    expect(authorization.endsWith(`, k=${keys.publicKey}`)).toBe(true);
    const jwt = authorization.slice("vapid t=".length).split(",")[0];
    const [header, claims, signature] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(base64UrlDecode(header))))
      .toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(new TextDecoder().decode(base64UrlDecode(claims))))
      .toEqual({
        aud: "https://fcm.googleapis.com",
        exp: 1_700_000_000 + 12 * 60 * 60,
        sub: "mailto:teste@example.com",
      });
    const publicKey = await crypto.subtle.importKey(
      "raw", base64UrlDecode(keys.publicKey) as BufferSource,
      { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      base64UrlDecode(signature) as BufferSource,
      new TextEncoder().encode(`${header}.${claims}`) as BufferSource,
    );
    expect(valid).toBe(true);
  });
});

describe("payload aes128gcm", () => {
  it("o aparelho abre o que o servidor cifrou", async () => {
    const { pair, publicRaw, auth, subscription } = await makeSubscription();
    const payload = {
      title: "Hoje é dia de Pernas",
      body: "“Vai.” — Alguém",
      url: "/?treino=1",
      tag: "bulklab-treino-2026-12-30",
    };
    const body = await encryptPushPayload(subscription, payload);
    const salt = body.slice(0, 16);
    const recordSize = new DataView(body.buffer, body.byteOffset + 16, 4)
      .getUint32(0);
    expect(recordSize).toBe(4096);
    const idLength = body[20];
    const asPublic = body.slice(21, 21 + idLength);
    const ciphertext = body.slice(21 + idLength);

    const asKey = await crypto.subtle.importKey(
      "raw", asPublic as BufferSource,
      { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "ECDH", public: asKey }, pair.privateKey, 256));
    const keyInfo = concat([
      new TextEncoder().encode("WebPush: info"), new Uint8Array([0]),
      publicRaw, asPublic,
    ]);
    const ikm = await hmac(
      await hmac(auth, ecdhSecret),
      concat([keyInfo, new Uint8Array([1])]));
    const prk = await hmac(salt, ikm);
    const cek = (await hmac(prk, concat([
      new TextEncoder().encode("Content-Encoding: aes128gcm"),
      new Uint8Array([0, 1]),
    ]))).slice(0, 16);
    const nonce = (await hmac(prk, concat([
      new TextEncoder().encode("Content-Encoding: nonce"),
      new Uint8Array([0, 1]),
    ]))).slice(0, 12);
    const aesKey = await crypto.subtle.importKey(
      "raw", cek as BufferSource, { name: "AES-GCM" }, false, ["decrypt"]);
    const plaintext = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce as BufferSource }, aesKey,
      ciphertext as BufferSource));
    expect(plaintext[plaintext.length - 1]).toBe(2);
    expect(JSON.parse(new TextDecoder().decode(
      plaintext.slice(0, -1)))).toEqual(payload);
  });

  it("envia com cabeçalhos do Web Push e nunca lança", async () => {
    const keys = await makeVapidKeys();
    const { subscription } = await makeSubscription();
    const fetchFn = vi.fn(async () => new Response(null, { status: 201 }));
    const result = await sendPushNotification(
      subscription,
      { title: "Oi", body: "Corpo", url: "/", tag: "t" },
      keys,
      fetchFn as unknown as typeof fetch,
    );
    expect(result).toEqual({ endpoint: subscription.endpoint, status: 201 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe(subscription.endpoint);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toContain("vapid t=");
    expect(init.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(init.headers.TTL).toBe("86400");

    const failing = vi.fn(async () => { throw new Error("rede caiu"); });
    const failed = await sendPushNotification(
      subscription,
      { title: "Oi", body: "Corpo", url: "/", tag: "t" },
      keys,
      failing as unknown as typeof fetch,
    );
    expect(failed.status).toBe(0);
  });

  it("recusa do serviço guarda o motivo do corpo", async () => {
    const keys = await makeVapidKeys();
    const { subscription } = await makeSubscription();
    const refused = vi.fn(async () => new Response(
      "the VAPID credentials do not correspond", { status: 403 }));
    const result = await sendPushNotification(
      subscription,
      { title: "Oi", body: "Corpo", url: "/", tag: "t" },
      keys,
      refused as unknown as typeof fetch,
    );
    expect(result.status).toBe(403);
    expect(result.detail).toContain("do not correspond");
  });

  it("404/410 é assinatura morta", () => {
    expect(isGoneSubscription(404)).toBe(true);
    expect(isGoneSubscription(410)).toBe(true);
    expect(isGoneSubscription(201)).toBe(false);
    expect(isGoneSubscription(0)).toBe(false);
  });
});

function fakeDatabase(overrides: Partial<PushDatabase> = {}) {
  const calls: Record<string, unknown[]> = {
    claim: [], finish: [], advance: [], prune: [],
  };
  const database: PushDatabase = {
    dueNotifications: async () => [],
    claimDelivery: async (input) => {
      calls.claim.push(input);
      return "entrega-1";
    },
    finishDelivery: async (deliveryId, results) => {
      calls.finish.push([deliveryId, results]);
    },
    testTarget: async () => null,
    advancePhrase: async (userId, kind, remainingIds) => {
      calls.advance.push([userId, kind, remainingIds]);
    },
    pruneSubscriptions: async (endpoints) => {
      calls.prune.push(endpoints);
    },
    secretOk: async () => true,
    ...overrides,
  };
  return { database, calls };
}

const sub = (endpoint: string): PushSubscriptionKeys => ({
  endpoint, p256dh: "chave", auth: "segredo",
});

describe("envio diário", () => {
  it("manda treino e descanso, reivindica e fecha a entrega", async () => {
    const keys = await makeVapidKeys();
    const rows: DueNotificationRow[] = [
      {
        user_id: "u1", occurrence_date: "2026-12-30", kind: "training",
        focus: "", muscle_groups: ["Quadríceps", "Glúteos"],
        plan_name: "Protocol Black - Jonatas", remaining_ids: [],
        subscriptions: [sub("https://push.example.com/a")],
      },
      {
        user_id: "u2", occurrence_date: "2026-12-30", kind: "rest",
        focus: null, muscle_groups: null, plan_name: "Planilha",
        remaining_ids: ["r001", "r002"],
        subscriptions: [sub("https://push.example.com/b")],
      },
    ];
    const { database, calls } = fakeDatabase({
      dueNotifications: async () => rows,
    });
    const payloads: { title: string; body: string; url: string; tag: string }[] = [];
    const service = createPushService(database, keys, async (s, payload) => {
      payloads.push(payload);
      return { endpoint: s.endpoint, status: 201 };
    });
    const result = await service.runDailyNotifications(
      new Date("2026-12-30T09:00:00Z"));
    expect(result).toEqual({ sent: 2, skipped: 0 });
    expect(payloads[0].title).toBe("Hoje é dia de Quadríceps e Glúteos");
    expect(payloads[0].tag).toBe("bulklab-treino-2026-12-30");
    expect(payloads[1].title).toBe("Hoje é descanso");
    expect(payloads[1].body).toContain("descanso");
    // Tocar abre no Treino com a faixa daquela notificação no topo.
    for (const payload of payloads) {
      const opened = new URL(payload.url, "https://example.com");
      expect(opened.searchParams.get("treino")).toBe("1");
      expect(opened.searchParams.get("notificacao")).toBe("1");
      expect(opened.searchParams.get("titulo")).toBe(payload.title);
      expect(opened.searchParams.get("frase")).toBe(payload.body);
    }
    expect(calls.claim).toHaveLength(2);
    expect(calls.finish).toHaveLength(2);
  });

  it("entrega já reivindicada ou sem assinatura não duplica", async () => {
    const keys = await makeVapidKeys();
    const rows: DueNotificationRow[] = [
      {
        user_id: "u1", occurrence_date: "2026-12-30", kind: "training",
        focus: "Pernas", muscle_groups: [], plan_name: "P",
        remaining_ids: [], subscriptions: [sub("https://push.example.com/a")],
      },
      {
        user_id: "u2", occurrence_date: "2026-12-30", kind: "training",
        focus: "Pernas", muscle_groups: [], plan_name: "P",
        remaining_ids: null, subscriptions: null,
      },
    ];
    const { database, calls } = fakeDatabase({
      dueNotifications: async () => rows,
      claimDelivery: async () => null,
    });
    const sender = vi.fn(async (s: PushSubscriptionKeys) =>
      ({ endpoint: s.endpoint, status: 201 }));
    const service = createPushService(database, keys, sender);
    expect(await service.runDailyNotifications())
      .toEqual({ sent: 0, skipped: 2 });
    expect(sender).not.toHaveBeenCalled();
    expect(calls.finish).toHaveLength(0);
  });

  it("falha em todos os aparelhos conta como não enviada", async () => {
    const keys = await makeVapidKeys();
    const { database, calls } = fakeDatabase({
      dueNotifications: async () => [{
        user_id: "u1", occurrence_date: "2026-12-30", kind: "training",
        focus: "Costas", muscle_groups: null, plan_name: "P",
        remaining_ids: [], subscriptions: [sub("https://push.example.com/a")],
      }],
    });
    const service = createPushService(database, keys, async (s) =>
      ({ endpoint: s.endpoint, status: 410 }));
    expect(await service.runDailyNotifications())
      .toEqual({ sent: 0, skipped: 1 });
    expect(calls.finish).toHaveLength(1);
  });
});

describe("botão de teste", () => {
  it("sem aparelho assinado não manda nada", async () => {
    const keys = await makeVapidKeys();
    const { database } = fakeDatabase();
    const service = createPushService(database, keys, async (s) =>
      ({ endpoint: s.endpoint, status: 201 }));
    expect(await service.sendTest("u1"))
      .toEqual({ sent: 0, total: 0, statuses: [], details: [] });
  });

  it("manda o conteúdo de hoje com prefixo de teste", async () => {
    const keys = await makeVapidKeys();
    const target: TestTargetRow = {
      kind: "training", day_status: "pending", focus: "Pernas",
      muscle_groups: [], plan_name: "P", remaining_ids: [],
      subscriptions: [sub("https://push.example.com/a")],
    };
    const { database, calls } = fakeDatabase({
      testTarget: async () => target,
    });
    const payloads: { title: string; body: string; url: string }[] = [];
    const service = createPushService(database, keys, async (s, payload) => {
      payloads.push(payload);
      return { endpoint: s.endpoint, status: 201 };
    });
    expect(await service.sendTest("u1"))
      .toEqual({ sent: 1, total: 1, statuses: [201], details: [""] });
    expect(payloads[0].title).toBe("Teste · Hoje é dia de Pernas");
    const opened = new URL(payloads[0].url, "https://example.com");
    expect(opened.searchParams.get("titulo")).toBe(payloads[0].title);
    expect(opened.searchParams.get("frase")).toBe(payloads[0].body);
    expect(calls.advance).toHaveLength(1);
    expect(calls.prune).toHaveLength(0);
  });

  it("sem planilha em uso manda teste genérico e limpa assinatura morta", async () => {
    const keys = await makeVapidKeys();
    const target: TestTargetRow = {
      kind: "test", day_status: null, focus: null, muscle_groups: null,
      plan_name: null, remaining_ids: null,
      subscriptions: [
        sub("https://push.example.com/morta"),
        sub("https://push.example.com/viva"),
      ],
    };
    const { database, calls } = fakeDatabase({
      testTarget: async () => target,
    });
    const payloads: { title: string; body: string }[] = [];
    const service = createPushService(database, keys, async (s, payload) => {
      payloads.push(payload);
      return {
        endpoint: s.endpoint,
        status: s.endpoint.endsWith("morta") ? 410 : 201,
      };
    });
    expect(await service.sendTest("u1"))
      .toEqual({ sent: 1, total: 2, statuses: [410, 201], details: ["", ""] });
    expect(payloads[0].title).toBe("Teste do BulkLab");
    expect(payloads[0].body).toContain("funcionando neste aparelho");
    expect(calls.prune).toEqual([["https://push.example.com/morta"]]);
  });

  it("descanso no teste usa frase de descanso", async () => {
    const keys = await makeVapidKeys();
    const target: TestTargetRow = {
      kind: "rest", day_status: null, focus: null, muscle_groups: null,
      plan_name: "P", remaining_ids: ["r001"],
      subscriptions: [sub("https://push.example.com/a")],
    };
    const { database } = fakeDatabase({ testTarget: async () => target });
    const payloads: { title: string; body: string; url: string }[] = [];
    const service = createPushService(database, keys, async (s, payload) => {
      payloads.push(payload);
      return { endpoint: s.endpoint, status: 201 };
    });
    await service.sendTest("u1");
    expect(payloads[0].title).toBe("Teste · Hoje é descanso");
  });
});

describe("auto-checagem", () => {
  it("par VAPID certo e segredo aceito", async () => {
    const keys = await makeVapidKeys();
    const { database } = fakeDatabase();
    const service = createPushService(database, keys, async (s) =>
      ({ endpoint: s.endpoint, status: 201 }));
    expect(await service.selfCheck())
      .toEqual({ secretOk: true, vapidPairOk: true });
  });

  it("par VAPID trocado não confere", async () => {
    const keys = await makeVapidKeys();
    const other = await makeVapidKeys();
    const { database } = fakeDatabase({
      secretOk: async () => false,
    });
    const service = createPushService(
      database, { ...keys, privateKey: other.privateKey },
      async (s) => ({ endpoint: s.endpoint, status: 201 }));
    expect(await service.selfCheck())
      .toEqual({ secretOk: false, vapidPairOk: false });
  });
});
