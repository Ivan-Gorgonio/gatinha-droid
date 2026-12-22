/** All URLs resolve against the registration scope, including sub-path deployments. */
export function serviceWorkerSource(cacheName: string, files: string[]): string {
  return `const CACHE=${JSON.stringify(cacheName)};const FILES=${JSON.stringify(files)};const BASE=self.registration.scope;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(path=>new URL(path,BASE).href)))));
self.addEventListener('message',event=>{if(event.data==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('gatinha-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{if(event.request.method!=='GET'||!event.request.url.startsWith(BASE))return;event.respondWith((async()=>{const cache=await caches.open(CACHE);if(event.request.mode==='navigate')return (await cache.match(new URL('index.html',BASE).href,{ignoreVary:true}))||fetch(event.request);return (await cache.match(event.request,{ignoreVary:true}))||fetch(event.request);})());});
`;
}
