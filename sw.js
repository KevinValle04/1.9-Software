// sw.js - El cerebro Offline de la PWA
const CACHE_NAME = 'revista-cache-v2'; // ¡Subimos a v2 para obligar al navegador a actualizar!

// Archivos que el celular va a descargar y guardar para usar sin internet
const urlsToCache = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json'
];

// 1. INSTALACIÓN: Guarda los archivos en el caché del celular
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Archivos cacheados exitosamente');
        return cache.addAll(urlsToCache);
      })
  );
  // Fuerza a este nuevo Service Worker a tomar el control de inmediato
  self.skipWaiting();
});

// 2. ACTIVACIÓN: Borra los archivos viejos si cambiamos la versión del caché
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('Borrando caché antiguo:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  event.waitUntil(clients.claim());
});

// 3. INTERCEPTOR (FETCH): Cuando la app pide un archivo, lo busca primero en caché
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        // Si el archivo está en caché, lo devuelve (Offline). Si no, lo pide a internet.
        return response || fetch(event.request);
      })
  );
});