import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('sw.js', root), 'utf8');
const SITE = 'https://example.org/game/';

// Runs the service worker with a fake network, which serves the given page and any other file.
function startWorker(html) {
  const files = new Map(); // what the cache holds
  const listeners = {};
  const network = { html, online: true, requests: [] };
  const urlOf = (request) => request.url ?? request;
  const fetch = async (request) => {
    const url = urlOf(request);
    network.requests.push(url);
    if (!network.online) throw new TypeError('offline');
    return new Response(url === SITE ? network.html : `${url} from ${network.html}`);
  };
  const cache = {
    match: async (request) => files.get(urlOf(request))?.clone(),
    put: async (request, response) => { files.set(urlOf(request), response); },
    addAll: async (urls) => {
      const responses = await Promise.all(urls.map(fetch));
      urls.forEach((url, i) => files.set(url, responses[i]));
    },
    keys: async () => [...files.keys()].map((url) => ({ url })),
    delete: async (url) => files.delete(url),
  };
  runInNewContext(source, {
    URL, Promise, setTimeout: (run, delay, value) => setTimeout(run, delay, value).unref(),
    fetch,
    caches: { open: async () => cache, match: cache.match },
    self: {
      location: `${SITE}sw.js`,
      addEventListener: (name, listener) => { listeners[name] = listener; },
      skipWaiting() {},
      clients: { claim: async () => {} },
    },
  });

  // Returns the text of the response, or null if the worker leaves the request to the browser.
  async function send(name, request = null) {
    let response = null;
    const tasks = [];
    listeners[name]({
      request,
      respondWith: (promise) => { response = promise; },
      waitUntil: (promise) => tasks.push(promise),
    });
    const text = response && await (await response).text();
    await Promise.all(tasks);
    return text;
  }
  return {
    network,
    files,
    install: () => send('install'),
    open: (url = SITE) => send('fetch', { method: 'GET', mode: 'navigate', url }),
    load: (path) => send('fetch', { method: 'GET', mode: 'cors', url: SITE + path }),
  };
}

test('plays offline once installed', async () => {
  const worker = startWorker('style.css?v=1 "./js/game.js?v=1"');
  await worker.install();
  worker.network.online = false;
  assert.match(await worker.open(), /game\.js\?v=1/);
  assert.match(await worker.load('js/game.js?v=1'), /game\.js/);
  assert.match(await worker.load('data/departments.geojson'), /departments/);
});

test('a release is seen at once, with all its files', async () => {
  const worker = startWorker('style.css?v=1');
  await worker.install();
  worker.network.html = 'style.css?v=2';
  assert.equal(await worker.open(), 'style.css?v=2');
  worker.network.online = false;
  assert.equal(await worker.open(), 'style.css?v=2');
  assert.match(await worker.load('style.css?v=2'), /v=2 from/);
});

test('keeps the version just replaced, not the older ones', async () => {
  const worker = startWorker('style.css?v=1');
  await worker.install();
  for (const version of [2, 3]) {
    worker.network.html = `style.css?v=${version}`;
    await worker.open();
  }
  const versions = [1, 2, 3].map((n) => worker.files.has(`${SITE}style.css?v=${n}`));
  assert.deepEqual(versions, [false, true, true]);
});

test('files with a version number are downloaded once', async () => {
  const worker = startWorker('style.css?v=1');
  await worker.install();
  worker.network.requests = [];
  await worker.load('style.css?v=1');
  assert.deepEqual(worker.network.requests, []);
});

test('leaves the other requests to the browser', async () => {
  const worker = startWorker('style.css?v=1');
  await worker.install();
  assert.equal(await worker.open(`${SITE}preview.jpg`), null);
  assert.equal(await worker.load('preview.jpg'), null);
});

test('all the files to keep and the icons exist', () => {
  const [, list] = source.match(/OTHER_FILES = \[([^\]]+)\]/);
  const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  const files = [...list.matchAll(/'([^']+)'/g)].map(([, file]) => file);
  for (const file of [...files, ...manifest.icons.map(({ src }) => src), 'icons/apple-180.png']) {
    assert.ok(existsSync(new URL(file, root)), file);
  }
});
