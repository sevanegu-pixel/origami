/*
 * Compta gardée sur l'appareil (20.12.2026). Demande de Sévane : « les informations ne sont pas contenues dans l'appareil,
 * les temps de chargement sont longs ».
 *
 * Avant : à chaque ouverture, Google envoyait la page entière de la Compta (plus d'un mégaoctet, plusieurs secondes) ; la copie
 * des chiffres, déjà gardée ici, ne pouvait s'afficher qu'après. Maintenant : cette page garde aussi le PROGRAMME de la Compta
 * (IndexedDB « compta-programme ») et l'ouvre tout de suite, dans un cadre fermé (sandbox, sans mémoire, comme le cadre
 * « credentialless » d'avant). Google ne sert plus qu'aux échanges : chaque demande de la Compta passe par ici
 * (message « locale-appel ») et part en POST à l'adresse de la Compta, avec le jeton de l'appareil, comme avant.
 *
 * Garde-fous :
 * - le programme n'est donné par le serveur qu'à un appareil qui a un jeton valable, et il est oublié avec le jeton ;
 * - un serveur qui ne connaît pas cette façon (ancienne Compta, Compta d'un autre compte pas encore à jour) ne rend rien :
 *   la Compta s'ouvre alors comme avant, sans rien changer ;
 * - un programme gardé qui ne démarre pas en quelques secondes est jeté et la Compta s'ouvre comme avant ;
 * - réglage par appareil « origami_compta_locale » = « non » : tout comme avant.
 */
(function () {
  "use strict";
  if (window.OrigamiComptaLocale) return;
  var VERSION = "2026-12-30.1";
  var FORME_JETON = /^[a-f0-9]{96}$/, FORME_EXEC = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/, FORME_V = /^[a-f0-9]{32}$/;
  var BAC = "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads";
  var DELAI_DEMARRAGE = 7000, DELAI_APPEL = 400000;   // Google coupe une demande après 6 minutes
  var locaux = [];   // cadres ouverts depuis le programme gardé : { f, cid, exec, v, pret, garde, code, avant, charges, doute }

  function lire(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function garder(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  // L'appli Compta pour Android pose ses retouches (écran de démarrage, téléchargements, clavier) dans les cadres de Google
  // seulement : tant qu'elle ne dit pas savoir faire avec le programme gardé (ComptaTel.comptaLocale), elle ouvre comme avant.
  function appliAndroid() { try { return !!window.ComptaTel && !(typeof window.ComptaTel.comptaLocale === "function" && window.ComptaTel.comptaLocale()); } catch (e) { return true; } }
  function active() { return lire("origami_compta_locale") !== "non" && !/[?&]classique=1(&|$)/.test(location.search) && !appliAndroid(); }
  // Petit registre (sans attendre IndexedDB) : quelle version est gardée pour quel compte, et laquelle n'a pas démarré.
  function registre() { var o = null; try { o = JSON.parse(lire("origami_compta_prog") || "null"); } catch (e) {} return o && typeof o === "object" ? o : {}; }
  function noter(cid, champs) {
    var r = registre();
    if (champs === null) delete r[cid]; else { r[cid] = r[cid] || {}; for (var k in champs) r[cid][k] = champs[k]; }
    garder("origami_compta_prog", Object.keys(r).length ? JSON.stringify(r) : "");
  }
  function base(ok) { try { var q = indexedDB.open("compta-programme", 1); q.onupgradeneeded = function () { q.result.createObjectStore("p"); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); }; } catch (e) { ok(null); } }
  function lireProgramme(cid, ok) {
    base(function (db) {
      if (!db) return ok(null);
      try { var q = db.transaction("p").objectStore("p").get(cid); q.onsuccess = function () { var p = q.result; ok(p && typeof p.html === "string" && FORME_V.test(p.v || "") ? p : null); }; q.onerror = function () { ok(null); }; } catch (e) { ok(null); }
    });
  }
  function ecrireProgramme(cid, p, puis) {
    base(function (db) {
      if (!db) return puis && puis(false);
      try {
        var t = db.transaction("p", "readwrite"), s = t.objectStore("p");
        if (p) s.put(p, cid); else s.delete(cid);
        t.oncomplete = function () { if (puis) puis(true); };
        t.onerror = t.onabort = function () { if (puis) puis(false); };
      } catch (e) { if (puis) puis(false); }
    });
  }
  function oublier(cid) { noter(cid, null); ecrireProgramme(cid, null); }

  // ---- La demande au serveur de la Compta : un POST simple (pas de vérification préalable du navigateur), réponse en JSON ----
  function demander(exec, corps) {
    var fin = null, ctl = typeof AbortController === "function" ? new AbortController() : null;
    if (ctl) fin = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, DELAI_APPEL);
    return fetch(exec, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(corps), redirect: "follow", credentials: "omit", cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error("Google a eu un raté (server error " + r.status + ")."); return r.text(); })
      .then(function (t) { clearTimeout(fin); try { return JSON.parse(t); } catch (e) { throw new Error("Google a eu un raté (server error) : réponse illisible."); } },
            function (e) { clearTimeout(fin); throw new Error(e && e.name === "AbortError" ? "Le serveur a mis trop de temps (timed out)." : "Pas de connexion au serveur (network) : " + String((e && e.message) || e)); });
  }

  // ---- Ce que la page pose dans le programme avant de l'ouvrir : ce que Google y posait (jeton, adresse, apparence) et
  // le remplaçant de « google.script » (les demandes passent par la page). ----
  function json(v) { return JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"); }
  function remplacant() {
    var ORIGINE = "__ORIGINE__", VERSION_PROGRAMME = "__V__", CODE = "__CODE__";
    // Ce cadre n'a pas de mémoire durable (comme avant) : une mémoire le temps de l'ouverture, pour les petits réglages.
    function memoire() {
      var m = {};
      return { getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[String(k)] = String(v); },
        removeItem: function (k) { delete m[String(k)]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } };
    }
    try { Object.defineProperty(window, "localStorage", { configurable: true, value: memoire() }); } catch (e) {}
    try { Object.defineProperty(window, "sessionStorage", { configurable: true, value: memoire() }); } catch (e) {}
    var attente = {}, num = 0;
    window.addEventListener("message", function (ev) {
      var d = ev.data;
      if (ev.origin !== ORIGINE || ev.source !== window.top || !d || d.origami !== "locale-reponse") return;
      var a = attente[d.n]; if (!a) return; delete attente[d.n];
      if (d.ok) a.ok(d.rep); else a.ko(new Error(String(d.erreur || "Pas de connexion au serveur (network).")));
    });
    function appeler(nom, args, ok, ko) {
      var n = ++num;
      attente[n] = { ok: ok, ko: ko };
      try { window.top.postMessage({ origami: "locale-appel", n: n, nom: nom, args: JSON.parse(JSON.stringify(args)) }, ORIGINE); }
      catch (e) { delete attente[n]; ko(new Error("Requête invalide : " + String((e && e.message) || e))); }
    }
    function coureur(ok, ko, objet) {
      var c = {
        withSuccessHandler: function (f) { return coureur(f, ko, objet); },
        withFailureHandler: function (f) { return coureur(ok, f, objet); },
        withUserObject: function (o) { return coureur(ok, ko, o); }
      };
      if (typeof Proxy !== "function") return c;
      return new Proxy(c, { get: function (cible, p) {
        if (p in cible || typeof p !== "string") return cible[p];
        return function () { appeler(p, Array.prototype.slice.call(arguments), function (r) { if (ok) ok(r, objet); }, function (e) { if (ko) ko(e, objet); else setTimeout(function () { throw e; }, 0); }); };
      } });
    }
    var retour = null;
    window.addEventListener("popstate", function (ev) { if (retour) retour({ state: (ev.state && ev.state.gs) || null, location: { hash: "", parameter: {}, parameters: {} } }); });
    window.google = { script: {
      get run() { return coureur(null, null, undefined); },
      history: {
        push: function (etat) { history.pushState({ gs: etat || null }, ""); },
        replace: function (etat) { history.replaceState({ gs: etat || null }, ""); },
        setChangeHandler: function (f) { retour = typeof f === "function" ? f : null; }
      },
      host: { close: function () {}, setHeight: function () {}, setWidth: function () {}, editor: { focus: function () {} }, origin: ORIGINE },
      url: { getLocation: function (f) { if (f) f({ hash: "", parameter: {}, parameters: {} }); } }
    } };
    // La page sait ainsi que le programme gardé a bien démarré (sinon elle rouvre la Compta comme avant).
    // « ok » : le programme est entier et il se sait dans cette page (sinon il ne lui confierait ni jeton ni chiffres).
    function pret() {
      var ok = false;
      try { ok = typeof window.demarrer === "function" && typeof window.dansAccueil === "function" && window.dansAccueil() === true; } catch (e) { ok = false; }
      try { window.top.postMessage({ origami: "locale-prete", v: VERSION_PROGRAMME, ok: ok }, ORIGINE); } catch (e) {}
    }
    if (document.readyState !== "loading") pret(); else document.addEventListener("DOMContentLoaded", pret);
    // Le cadre part ailleurs, ou il est toujours là quand la page le demande : dit avec un code (une fois le cadre parti, le
    // navigateur ne dit plus de quel cadre vient le message). Voir parti et « load » dans ouvrir.
    function dire(quoi) { try { window.top.postMessage({ origami: quoi, code: CODE }, ORIGINE); } catch (e) {} }
    window.addEventListener("pagehide", function (ev) { if (!ev.persisted) dire("locale-partie"); });
    window.addEventListener("message", function (ev) { if (ev.source === window.top && ev.data && ev.data.origami === "locale-la") dire("locale-la"); });
  }
  function composer(p, o, codePartie) {
    var debut = "var COMPTA_LOCALE=" + json(p.v) + ";";
    if (p.apparence && typeof p.apparence === "object") debut += "var APPARENCE_SERVEUR=" + json(p.apparence) + ";";
    debut += "var APP_URL_EXEC=" + json(FORME_EXEC.test(p.url || "") ? p.url : o.exec) + ";";
    if (/^[A-Za-z0-9_-]{1,6000}$/.test(o.ouvrir || "")) debut += "var OUVRIR_DEMANDE=" + json(o.ouvrir) + ";";
    if (FORME_JETON.test(o.jeton || "")) debut += "var JETON_ACCUEIL=" + json(o.jeton) + ";";
    var code = "(" + String(remplacant).replace("__ORIGINE__", location.origin).replace("__V__", p.v).replace("__CODE__", codePartie) + ")();";
    var i = p.html.indexOf("<head>");
    if (i < 0) return "";
    // Les polices des apparences viennent d'un autre site : ici elles ne retiennent plus l'ouverture (réseau lent ou absent),
    // elles s'appliquent quand elles arrivent.
    var tete = p.html.slice(i + 6, i + 6000).replace(/<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/[^"]*)">/, '<link rel="stylesheet" href="$1" media="print" onload="this.media=\'all\'">');
    p = { html: p.html.slice(0, i + 6) + tete + p.html.slice(i + 6000), v: p.v, url: p.url, apparence: p.apparence };
    return p.html.slice(0, i + 6) + '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"><script>' + code + debut + "</script>" + p.html.slice(i + 6);
  }

  function local(w) { for (var i = 0; i < locaux.length; i++) if (locaux[i].f.contentWindow === w) return locaux[i]; return null; }
  function retirer(l) { var i = locaux.indexOf(l); if (i >= 0) locaux.splice(i, 1); clearTimeout(l.garde); clearTimeout(l.doute); }
  // Le cadre est parti ailleurs. Il n'est plus la Compta gardée : plus rien ne lui est rendu, et la Compta se rouvre comme avant.
  function parti(l) { if (locaux.indexOf(l) < 0) return; retirer(l); if (l.f.isConnected) l.avant(); }
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (d && (d.origami === "locale-partie" || d.origami === "locale-la")) locaux.slice().forEach(function (l) {
      if (l.code === d.code) { if (d.origami === "locale-la") clearTimeout(l.doute); else parti(l); }
    });
  });
  function menage() { locaux.slice().forEach(function (l) { if (!l.f.isConnected) retirer(l); }); }
  // Ouvre la Compta dans le cadre donné : depuis le programme gardé si l'appareil en a un (et un jeton), sinon comme avant.
  // o : { cid, exec, jeton, ouvrir, classique: function () qui pose l'adresse Google dans le cadre, nouvelle: function () }
  function ouvrir(f, o) {
    menage();
    var cid = o.cid || "compagnie", r = registre()[cid];
    function classique() { o.classique(); verifierBientot(o); }
    if (!active() || !FORME_JETON.test(o.jeton || "") || !FORME_EXEC.test(o.exec || "") || !r || !FORME_V.test(r.v || "") || r.exec !== o.exec) { classique(); return; }
    lireProgramme(cid, function (p) {
      if (!f.isConnected) return;   // cadre fermé entre-temps
      var code = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2), page = p && p.v === r.v ? composer(p, o, code) : "";
      if (!page) { oublier(cid); classique(); return; }
      var l = { f: f, cid: cid, exec: o.exec, v: p.v, pret: false, charges: 0, garde: 0, code: code, avant: null, doute: 0 };
      locaux.push(l);
      var sansCompte = f.hasAttribute("credentialless");
      var commeAvant = function () { try { f.removeAttribute("srcdoc"); f.removeAttribute("sandbox"); if (sansCompte) f.setAttribute("credentialless", ""); } catch (e) {} o.classique(); };
      l.avant = commeAvant;
      f.removeAttribute("credentialless");
      f.setAttribute("sandbox", BAC);
      f.addEventListener("load", function () {
        // Un second chargement : le cadre est parti ailleurs, ou c'est le bouton retour. Quand l'historique recule dans ce cadre
        // fermé, Chrome et Safari redisent « load » alors que la Compta n'a pas bougé (30.12 : elle se rouvrait par Google, en
        // perdant l'écran et la saisie). On demande donc au cadre s'il est toujours la Compta : sans réponse, il est parti.
        if (++l.charges < 2 || locaux.indexOf(l) < 0) return;
        clearTimeout(l.doute);
        l.doute = setTimeout(function () { parti(l); }, 4000);
        try { f.contentWindow.postMessage({ origami: "locale-la" }, "*"); } catch (e) {}
      });
      // Le programme gardé ne démarre pas : il est jeté, cette version n'est plus reprise, et la Compta s'ouvre comme avant.
      l.garde = setTimeout(function () {
        if (l.pret || locaux.indexOf(l) < 0) return;
        retirer(l); oublier(cid); noter(cid, { ko: p.v, exec: o.exec });
        l.charges = -9; commeAvant();
      }, DELAI_DEMARRAGE);
      f.srcdoc = page;
      verifierBientot(o, l);
    });
  }
  // Le message vient-il d'une Compta ouverte depuis le programme gardé ? (cadre fermé : son origine est « null »)
  function vientDe(ev) { return !!ev && ev.origin === "null" && !!local(ev.source); }
  // Les messages propres à cette façon d'ouvrir ; rend true si le message est traité ici.
  function recevoir(ev) {
    var d = ev.data, l = vientDe(ev) ? local(ev.source) : null;
    if (!l || !d || typeof d !== "object") return false;
    if (d.origami === "locale-prete") { if (d.ok) { l.pret = true; clearTimeout(l.garde); } return true; }
    if (d.origami === "locale-appel") {
      var n = d.n, source = ev.source, nom = String(d.nom || ""), args = Array.isArray(d.args) ? d.args : [];
      var dire = function (m) { m.origami = "locale-reponse"; m.n = n; try { source.postMessage(m, "*"); } catch (e) {} };
      if (!/^app_[A-Za-z]+$/.test(nom)) { dire({ ok: false, erreur: "Action inconnue." }); return true; }
      var corps = nom === "app_appel" ? { appareil: 1, jeton: String(args[0] || ""), nom: nom, args: [args[1], args[2]] } : { appareil: 1, nom: nom, args: args };
      demander(l.exec, corps).then(function (rep) {
        // Un serveur revenu à une version qui ne connaît plus cette façon : la Compta se rouvrira comme avant.
        if (rep && rep.ok === false && rep.erreur && rep.msg === undefined) { oublier(l.cid); dire({ ok: false, erreur: "Cette Compta a changé de version : ferme-la et rouvre-la." }); return; }
        dire({ ok: true, rep: rep });
      }, function (e) { dire({ ok: false, erreur: String((e && e.message) || e) }); });
      return true;
    }
    return false;
  }
  // En arrière-plan, après l'ouverture : le serveur a-t-il un programme plus récent ? (il ne le rend qu'avec un jeton valable)
  var enCours = {};
  function verifier(o, l) {
    var cid = o.cid || "compagnie";
    if (!active() || !FORME_JETON.test(o.jeton || "") || !FORME_EXEC.test(o.exec || "") || enCours[cid]) return;
    var r = registre()[cid] || {}, connue = r.exec === o.exec && FORME_V.test(r.v || "") ? r.v : "";
    enCours[cid] = true;
    demander(o.exec, { appareil: 1, nom: "programme", jeton: o.jeton, v: connue }).then(function (rep) {
      delete enCours[cid];
      var d = rep && rep.ok === true ? rep.data : null;
      if (!d || !FORME_V.test(d.v || "")) return;
      var r2 = registre()[cid] || {};
      if (r2.ko === d.v && r2.exec === o.exec) return;   // cette version n'a pas démarré sur cet appareil
      var fiche = { v: d.v, url: String(d.url || ""), apparence: d.apparence && typeof d.apparence === "object" ? d.apparence : null, exec: o.exec, le: Date.now() };
      if (typeof d.html === "string" && d.html.length > 1000 && d.html.length < 2e7) {
        fiche.html = d.html;
        ecrireProgramme(cid, fiche, function (fait) { if (!fait) return; noter(cid, { v: d.v, exec: o.exec, le: fiche.le, ko: "" }); if (l && locaux.indexOf(l) >= 0 && l.v !== d.v && o.nouvelle) o.nouvelle(); });
      } else if (connue === d.v) {
        // même programme : seule l'apparence peut avoir changé
        lireProgramme(cid, function (p) { if (!p || p.v !== d.v) return; fiche.html = p.html; ecrireProgramme(cid, fiche); });
      }
    }, function () { delete enCours[cid]; });
  }
  function verifierBientot(o, l) { setTimeout(function () { verifier(o, l); }, l ? 2500 : 6000); }
  function etat(cid) { var r = registre()[cid || "compagnie"] || {}; return { active: active(), gardee: FORME_V.test(r.v || ""), le: Number(r.le) || 0 }; }
  function regler(oui) { garder("origami_compta_locale", oui ? "" : "non"); if (!oui) { Object.keys(registre()).forEach(oublier); } }

  // Sans réseau, le navigateur prend la première copie gardée de ce script, quelle que soit sa version (sw.js). Une fois celle-ci
  // gardée, les copies d'avant s'en vont : sinon la Compta ouverte sans réseau retrouverait les défauts corrigés depuis (30.12).
  var MOI = (document.currentScript || {}).src || "";
  function oublierAnciens() {
    var chemin = MOI.split("?")[0];
    try {
      if (!window.caches || chemin === MOI) return;
      caches.match(MOI).then(function (m) {
        return !m ? null : caches.keys().then(function (noms) { return Promise.all(noms.map(function (n) { return caches.open(n).then(function (c) {
          return c.keys().then(function (l) { return Promise.all(l.map(function (k) { return k.url !== MOI && k.url.split("?")[0] === chemin ? c.delete(k) : null; })); });
        }); })); });
      }).catch(function () {});
    } catch (e) {}
  }
  setTimeout(oublierAnciens, 3000);

  window.OrigamiComptaLocale = { VERSION: VERSION, active: active, ouvrir: ouvrir, vientDe: vientDe, recevoir: recevoir, verifier: verifier, oublier: oublier, etat: etat, regler: regler };
})();
