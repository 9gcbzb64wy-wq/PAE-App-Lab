const prefix = 'pae-shell-' + self.registration.scope + '-'
const version = prefix + '4'
const assets = ['./','index.html','style.css','main.js','manifest.webmanifest','192.png','512.png']
const urls = assets.map(path => new URL(path,self.registration.scope).href)
self.oninstall = e => e.waitUntil((async () => {
  const cache = await caches.open(version)
  try {
    await cache.addAll(urls.map(url => new Request(url,{cache:'reload',redirect:'error',credentials:'omit'})))
    // Reject a stale Pages response for either entry point before activation.
    for (const url of urls.slice(0,2)) {
      const html = await (await cache.match(url)).text()
      if (!html.includes('v0.1.1-uat.2</header>')) throw Error('Stale app shell')
    }
  } catch (err) {
    await caches.delete(version)
    throw err
  }
})())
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
