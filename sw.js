// Service worker: keeps the files of the game, to play offline.
//
// The page always comes from the network when possible, so that a release is seen at once. Its files
// have a version number in their address (see index.html): once kept, they never change. This file has
// no list of them nor version of its own: it reads them in the page.

const CACHE = 'geografix';
const PAGE = new URL('./', self.location).href;
// Files without a version number: the kept one is used, and updated for the next visit.
const OTHER_FILES = [
  'data/departments.geojson',
  'fonts/rubik.woff2',
  'fonts/rubik-italic.woff2',
  'icon.svg',
  'icons/icon-192.png',
  'manifest.webmanifest',
].map((file) => new URL(file, PAGE).href);
const PATIENCE = 3000; // on a slow network, in ms: then the page kept is shown

const filesOf = (html) => [...new Set(html.match(/[\w/.-]+\?v=\d+/g))].map((file) => new URL(file, PAGE).href);

// Keeps a page with all its files: all of them or nothing, never a mix of versions.
async function keepPage(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const previous = await (await cache.match(PAGE))?.text() ?? '';
  if (html === previous) return;
  const files = filesOf(html);
  const kept = new Set((await cache.keys()).map(({ url }) => url));
  await cache.addAll(files.filter((file) => !kept.has(file)));
  await cache.put(PAGE, response);
  // The version just replaced may still be open in a tab: it goes away with the next release.
  const useful = new Set([...files, ...filesOf(previous)]);
  for (const url of kept) {
    if (url.includes('?v=') && !useful.has(url)) await cache.delete(url);
  }
}

async function install() {
  const cache = await caches.open(CACHE);
  const response = await fetch(PAGE);
  if (!response.ok) throw new Error(`Page unavailable: ${response.status}`);
  await Promise.all([cache.addAll(OTHER_FILES), keepPage(response)]);
}

async function openPage(event) {
  const online = fetch(event.request);
  event.waitUntil(online.then((response) => response.ok && keepPage(response.clone())).catch(() => {}));
  const kept = await caches.match(PAGE);
  if (!kept) return online;
  return Promise.race([
    online.then((response) => (response.ok ? response : kept), () => kept),
    new Promise((resolve) => { setTimeout(resolve, PATIENCE, kept); }),
  ]);
}

async function openFile(event) {
  const { request } = event;
  const kept = await caches.match(request.url);
  if (kept && request.url.includes('?v=')) return kept;
  const online = fetch(request).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(request.url, response.clone());
    return response;
  });
  if (!kept) return online;
  event.waitUntil(online.catch(() => {}));
  return kept;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(install());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { method, mode, url } = event.request;
  const address = url.split('#')[0];
  if (method !== 'GET' || !address.startsWith(PAGE)) return;
  const [path, query = ''] = address.split('?');
  if (mode === 'navigate') {
    if (path === PAGE || path === `${PAGE}index.html`) event.respondWith(openPage(event));
  } else if (query.startsWith('v=') || OTHER_FILES.includes(path)) {
    event.respondWith(openFile(event));
  }
});
