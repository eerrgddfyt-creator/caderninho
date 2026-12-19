/* Caderninho — funciona sem internet (6.5.22)
   A versão chega pela própria URL (sw.js?v=6.5.22), lida da meta "cad-version" do index.html, então não há número repetido aqui.
   - index.html: tenta a internet primeiro; sem internet, usa a cópia guardada.
   - privacidade.html: guardada na instalação, para abrir também sem internet.
   - arquivos do app (com a versão no nome) e fotos: guardados na primeira vez e usados direto depois.
   - nada de outros sites (nuvem, PDF.js) é guardado aqui. */
const V = new URL(self.location.href).searchParams.get('v') || '0';
const CACHE = 'caderninho-' + V;
const SHELL = ['./', 'index.html', 'icone.jpg', 'privacidade.html', 'app-' + V + '.js', 'estilos-' + V + '.css', 'login-1.jpg', 'login-2.jpg', 'login-3.jpg', 'login-4.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('caderninho-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  const isPage = u.pathname.endsWith('/') || u.pathname.endsWith('/index.html');
  // Outras páginas (ex.: privacidade.html): internet primeiro e cópia própria, sem tocar no index.html guardado.
  if (!isPage && (r.mode === 'navigate' || u.pathname.endsWith('.html'))) {
    e.respondWith(fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); } return res; })
      .catch(() => caches.match(r, { ignoreSearch: true })));
    return;
  }
  if (isPage) {
    e.respondWith(fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); } return res; })
      .catch(() => caches.match('index.html', { ignoreSearch: true }).then((m) => m || caches.match('./', { ignoreSearch: true }))));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then((m) => m || fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); } return res; })));
});
