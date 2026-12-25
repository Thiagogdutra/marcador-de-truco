/*
 * Service worker do Marcador de truco.
 * Guarda todos os arquivos do app no celular para abrir sem internet.
 *
 * A CADA PUBLICAÇÃO: troque o VERSION abaixo (ex.: 2026-12-26.1).
 * É a mudança neste arquivo que faz os celulares perceberem a versão nova
 * e mostrarem "Nova versão do app. Toque para atualizar".
 * Se criar um arquivo novo, inclua ele na lista FILES.
 */
const VERSION = '2026-12-25.1';
const CACHE = 'truco-' + VERSION;
const FILES = [
  './',
  'index.html',
  'engine.js',
  'manifest.webmanifest',
  'fonts/alfa-slab-one-latin.woff2',
  'fonts/nunito-sans-latin.woff2',
  'icons/favicon-32.png',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'sons/gato.mp3',
  'sons/cavalo.mp3',
  'sons/facao.mp3',
  'sons/mesa.mp3'
];

self.addEventListener('install', e => {
  // cache: 'reload' pula o cache do navegador e do GitHub Pages, para guardar a versão nova de verdade
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('truco-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();                                   // o usuário tocou em "atualizar"
  else if (e.data === 'version' && e.ports && e.ports[0]) e.ports[0].postMessage(VERSION);
});

/* Áudio pede pedaços do arquivo (Range); responde com o pedaço certo a partir do que está guardado. */
async function withRange(req, res) {
  const range = req.headers.get('range');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || (!m[1] && !m[2])) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  let start, end;
  if (m[1]) { start = +m[1]; end = m[2] ? Math.min(+m[2], size - 1) : size - 1; }
  else { start = Math.max(0, size - +m[2]); end = size - 1; }
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // abrir o app: sempre a página guardada (funciona sem internet); a versão nova chega pelo aviso
    e.respondWith(caches.open(CACHE).then(c => c.match('index.html')).then(r => r || fetch(req)));
    return;
  }
  e.respondWith(
    caches.open(CACHE)
      .then(c => c.match(req, { ignoreSearch: true }))
      .then(r => (r ? withRange(req, r) : fetch(req)))
  );
});
