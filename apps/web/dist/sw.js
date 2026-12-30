// Service worker do BulkLab: app shell em cache para abrir offline
// depois do primeiro acesso. Só a própria origem — chamadas à API e
// ao banco nunca passam pelo cache (a fila offline do app cuida disso).
const CACHE = "bulklab-v6";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/badge-96.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll(SHELL);
      // Os arquivos do build têm hash no nome: descobre pelo index e
      // já deixa JS/CSS em cache para a primeira abertura offline.
      try {
        const html = await (await fetch("/")).text();
        const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
        await cache.addAll(assets);
      } catch { /* sem rede na instalação: o runtime cacheia depois */ }
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  // Navegação: rede primeiro (versão nova quando houver), cache offline.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request, { cache: "no-store" })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/", copy));
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }
  // Arquivos do app: cache primeiro, atualizando em segundo plano.
  event.respondWith(
    caches.match(event.request).then((hit) => {
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit ?? network;
    }),
  );
});

// Notificação push (30/12/2026): treino do dia com frase de
// motivação. Na barra de status vai só o haltere no hexágono
// (badge transparente monocromático); expandida, o logo completo
// do BulkLab (icon). Tocar abre o app no treino do dia.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch { /* payload ilegível: mostra o aviso genérico */ }
  const title = data.title || "BulkLab";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "Hora de treinar.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag || "bulklab",
    data: { url: data.url || "/?treino=1" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url)
    || "/?treino=1";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: "window", includeUncontrolled: true,
    });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if ("navigate" in client) {
          try { await client.navigate(url); } catch { /* já focado */ }
        }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
