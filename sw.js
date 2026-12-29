const prefix = 'pae-shell-' + self.registration.scope + '-'
const version = prefix + '3'
const assets = ['./','index.html','style.css','main.js','manifest.webmanifest','192.png','512.png']
const urls = assets.map(path => new URL(path,self.registration.scope).href)
self.oninstall = e => e.waitUntil(caches.open(version).then(cache =>
  cache.addAll(urls.map(url => new Request(url,{cache:'reload',redirect:'error',credentials:'omit'})))))
self.onactivate = e => e.waitUntil((async () => {
  for (const key of await caches.keys())
    if (key.startsWith(prefix) && key !== version) await caches.delete(key)
  await clients.claim()
})())
self.onfetch = e => {
  const req = e.request
  if (req.method !== 'GET' || !urls.includes(req.url)) {
    e.respondWith(Response.error())
    return
  }
  e.respondWith(caches.open(version).then(async c => await c.match(req) || Response.error()))
}
