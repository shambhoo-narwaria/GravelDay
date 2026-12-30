import {writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const urls=['/','/icon.svg','/manifest.json',...readdirSync('dist/assets').map(f=>'/assets/'+f)]
const cache='gravelday-'+createHash('sha256').update(JSON.stringify(urls)).digest('hex').slice(0,14)
writeFileSync('dist/sw.js',`
const cache='${cache}'
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(${JSON.stringify(urls)})).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('gravelday-')&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||u.pathname==='/ws')return
 e.respondWith(caches.open(cache).then(c=>c.match(e.request.mode==='navigate'?'/':e.request)).then(r=>r||fetch(e.request)))
})`)
