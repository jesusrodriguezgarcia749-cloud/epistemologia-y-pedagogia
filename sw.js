// sw.js — permite instalar el Aula Virtual como app y leerla sin conexión.
// Estrategia "primero la red": siempre se pide la versión en línea; solo si
// no hay internet se usa la copia guardada. Firebase y Google nunca se cachean.
const CACHE = 'aula-v210';
const BASICOS = ['reporte-dia.html', 'js/reporte-dia.js', 'js/bitacora-dia.js', 'css/reporte-dia.css', 'js/perfil.js', 'js/perfil-seccion.js', 'css/perfil.css', './', 'index.html', 'compendio.html', 'tema.html', 'calendario.html', 'proyecto.html', 'rubricas.html',
  'biblioteca.html', 'laboratorio.html', 'css/laboratorio.css', 'js/laboratorio.js', 'data/laboratorio.json', 'taller.html', 'css/taller.css', 'js/taller.js', 'data/taller.json', 'actividades.html', 'tareas.html', 'unir.html', 'css/atlas.css', 'css/tareas.css', 'js/tareas.js', 'js/tareas-datos.js', 'js/ruta-datos.js', 'js/equipos.js', 'js/cielo.js', 'js/cielo-lab.js', 'js/docx-ites.js', 'js/apa-word.js', 'js/taller-word.js', 'js/cuadro-word.js', 'assets/portada-ites.png', 'js/vendor/qrcode.js', 'css/styles.css', 'css/index.css', 'css/extra.css', 'css/compendio.css',
  'css/tema.css', 'js/app.js', 'js/curso.js', 'js/compendio.js', 'js/tema.js', 'js/lector.js', 'data/curso.json', 'assets/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICOS)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    // «no-cache»: siempre se pregunta al servidor si hay versión nueva (evita mezclar archivos viejos y nuevos)
    (req.mode === 'navigate' ? fetch(req) : fetch(req, { cache: 'no-cache' })).then(res => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
