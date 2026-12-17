// あそび箱 Service Worker
// 方針：端末に負荷をかけない。静的ファイルはキャッシュから即返し、
// ネットワークは「ページ本体の更新確認」と「裏での静かな更新」だけに使う。
const CACHE = "asobibako-v6";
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
    const update = fetch(req).then((res) => {
      if (!res.ok) return res;
      return caches.open(CACHE)
        .then((cache) => cache.put("./index.html", res.clone()))
        .then(() => res);
    });
    // キャッシュ更新もイベントの完了対象に含め、途中で中断されないようにする。
    e.waitUntil(update.then(() => undefined).catch(() => undefined));
    e.respondWith(update.catch(() => caches.match("./index.html")));
    return;
  }

  // 静的ファイル：キャッシュを先に返し、更新処理はイベント完了まで実行する。
  const update = fetch(req).then((res) => {
    if (!res.ok) return res;
    return caches.open(CACHE)
      .then((cache) => cache.put(req, res.clone()))
      .then(() => res);
  });
  e.waitUntil(update.then(() => undefined).catch(() => undefined));
  e.respondWith(
    caches.match(req).then((cached) => cached || update).catch(() => update)
  );
});
