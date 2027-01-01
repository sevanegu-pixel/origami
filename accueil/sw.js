// Appli Origami : la page s'ouvre même sans réseau (dernière version gardée) ; avec réseau, toujours la version en ligne
// (la page elle-même est redemandée au serveur à chaque ouverture, sans attendre la fin du cache de 10 minutes).
var CACHE = "origami-appli-1";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
// Sans réseau : la copie la plus récente. Une page peut être gardée plusieurs fois : ici et dans le cache de l'autre « sw.js »
// (origami/ et origami/accueil/), avec ou sans « index.html », avec d'autres « ?… ». La première trouvée était souvent la plus
// ancienne, et Origami s'ouvrait dans une vieille version (01.01.2027). Un script est d'abord cherché à l'adresse exacte que la
// page demande (« ?v= ») : il va ainsi avec elle.
function plusRecente(adresses, options) {
  return caches.keys().then(function (noms) {
    return Promise.all(noms.map(function (n) { return caches.open(n).then(function (c) {
      return Promise.all(adresses.map(function (a) { return c.matchAll(a, options); })).then(function (t) { return { ici: n === CACHE, copies: [].concat.apply([], t) }; });
    }); }));
  }).then(function (l) {
    var choix = null, mieux = 0;
    l.forEach(function (c) { c.copies.forEach(function (m) {
      var date = (Date.parse(m.headers.get("date") || "") || 1) + (c.ici ? .5 : 0);   // à date égale, le cache d'ici
      if (date >= mieux) { mieux = date; choix = m; }
    }); });
    return choix;
  });
}
function gardee(r) {
  var u = r.url.split("#")[0], chemin = u.split("?")[0], page = /(\/|\.html)$/.test(chemin), noms = [chemin];
  if (/\/$/.test(chemin)) noms.push(chemin + "index.html"); else if (/\/index\.html$/.test(chemin)) noms.push(chemin.slice(0, -10));
  return (page ? Promise.resolve(null) : plusRecente([u], { ignoreVary: true })).then(function (m) {
    return m || plusRecente(noms, { ignoreSearch: true, ignoreVary: true });
  }).then(function (m) { return m || Response.error(); });
}
self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== self.location.origin || r.url.indexOf(self.registration.scope) !== 0) return;
  e.respondWith((r.mode === "navigate" ? fetch(r.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(r)).then(function (rep) {
    // « no-store » : la page ouverte regarde si une version plus récente est en ligne. Gardée sans ses scripts, cette version-là
    // s'ouvrirait à moitié sans réseau ; elle sera gardée à sa vraie ouverture.
    if (rep && rep.ok && r.cache !== "no-store") { var copie = rep.clone(); caches.open(CACHE).then(function (c) { c.put(r, copie); }); }
    return rep;
  }).catch(function () { return gardee(r); }));
});
