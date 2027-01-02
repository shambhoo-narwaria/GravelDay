import { writeFileSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const urls = [
  "/",
  "/icon.svg",
  "/manifest.json",
  ...readdirSync("dist/assets")
    .filter(
      (f) =>
        !f.endsWith(".woff") &&
        (!f.startsWith("inter-") || f.startsWith("inter-latin-")),
    )
    .map((f) => "/assets/" + f),
];
// Precache only the compact vehicle for offline runs, even on a desktop.
const hash = createHash("sha256");
for (const name of [
  "models/cars/hero-car-mobile.glb",
  "models/cars/CREDITS.txt",
  "draco/draco_decoder.wasm",
  "draco/draco_wasm_wrapper.js",
]) {
  if (!existsSync("dist/" + name)) continue;
  urls.push("/" + name);
  hash.update(readFileSync("dist/" + name));
}
const cache =
  "gravelday-" +
  hash
    .update(readFileSync("dist/index.html"))
    .update(JSON.stringify(urls))
    .digest("hex")
    .slice(0, 14);
writeFileSync(
  "dist/sw.js",
  `
const cache='${cache}'
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(${JSON.stringify(urls)})).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('gravelday-')&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||u.pathname==='/ws')return
 // Prefer the current HTML on launch so a cached entry point doesn't
 // keep pointing at an older Free Roam chunk after a deployment.
 if(e.request.mode==='navigate'){
   e.respondWith((async()=>{
     const controller=new AbortController()
     const timer=setTimeout(()=>controller.abort(),3000)
     try{
       const response=await fetch(e.request,{cache:'no-cache',signal:controller.signal})
       if(response.ok) return response
     }catch{}finally{clearTimeout(timer)}
     const fallback=await (await caches.open(cache)).match('/')
     return fallback || fetch(e.request)
   })())
   return
 }
 e.respondWith(caches.open(cache).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))
})`,
);
