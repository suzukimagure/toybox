// あそび箱 Service Worker
// 方針：端末に負荷をかけない。静的ファイルはキャッシュから即返し、
// ネットワークは「ページ本体の更新確認」と「裏での静かな更新」だけに使う。
const CACHE = "asobibako-v3";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./js/main.js",
  "./js/games.js",
  "./js/logic/reversi.js",
  "./js/logic/gomoku.js",
  "./js/logic/connect4.js",
  "./js/logic/dots.js",
  "./js/logic/ludo.js",
  "./js/logic/mancala.js",
  "./js/logic/yacht.js",
  "./js/logic/memory.js",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // ページ本体：ネットワーク優先（更新をすぐ反映）、失敗時はキャッシュでオフライン起動
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("./index.html", copy));
          return res;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // 静的ファイル：キャッシュ優先で即返し、裏で1回だけ更新（stale-while-revalidate）
  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
