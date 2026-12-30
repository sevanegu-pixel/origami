// Posé par l'appli Android dans la page d'accueil de la Compta (sevanegu-pixel.github.io/origami/), dans l'appli seulement.
(function () {
  // Le bandeau « Installer Compta » n'a pas de sens ici : l'appli est déjà installée.
  try { localStorage.setItem("origami_install_masque", String(Date.now() + 3650 * 864e5)); } catch (e) {}

  // Page d'accueil des Comptas (accueil/) : elle s'affiche d'elle-même, l'écran d'attente de l'appli peut s'effacer une fois
  // la page chargée (la page Compta seule, index.html, attend la Compta : c'est cadre.js qui le dit).
  if (/\/accueil\//.test(location.pathname)) window.addEventListener("load", function () { setTimeout(function () { try { window.ComptaTel.pret(); } catch (e) {} }, 800); });

  // ---- Compta gardée sur le téléphone (17) ----
  // La page (accueil/compta-locale.js) garde le programme de la Compta et l'ouvre tout de suite dans un cadre fermé (« srcdoc »),
  // sans attendre Google. Ce cadre n'a pas d'adresse : Android ne sait pas y poser cadre.js, il est donc mis ici, en tête du
  // programme, au moment où la page l'ouvre. (« __CADRE__ » : le texte de cadre.js, mis par l'appli.)
  var CADRE = "__CADRE__";
  // Le cadre annonce qu'il s'en va, avec son code (une fois parti, le navigateur ne dit plus de quel cadre vient le message).
  function annonce(code) { return "addEventListener('pagehide',function(){try{top.postMessage({origami:'locale-partie',code:'" + code + "'},'" + location.origin + "')}catch(e){}})"; }
  function cadres(oui) { return Array.prototype.filter.call(document.querySelectorAll("iframe"), oui); }
  function dire(nom) { try { window.ComptaTel[nom](); } catch (e) {} }
  var P = window.HTMLIFrameElement && HTMLIFrameElement.prototype, S = P && Object.getOwnPropertyDescriptor(P, "srcdoc");
  if (S && S.set) Object.defineProperty(P, "srcdoc", { configurable: true, enumerable: S.enumerable, get: S.get, set: function (h) {
    if (typeof h === "string" && h.indexOf("var COMPTA_LOCALE=") >= 0) {
      var code = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      h = h.replace("<head>", function (t) { return t + "<script>" + CADRE + "\n" + annonce(code) + "</" + "script>"; });
      this.__comptaGardee = 1;
      this.__comptaCode = code;
      pageChargee();
    }
    S.set.call(this, h);
  } });
  // Bouton retour d'Android : quand l'historique recule dans un cadre fermé, le navigateur redit « load » sur ce cadre alors que la
  // Compta n'a pas bougé (vu au banc). La page croirait le cadre parti ailleurs et rouvrirait la Compta par Google, en perdant
  // l'écran et la saisie. Ce « load »-là s'arrête ici ; un vrai départ s'annonce d'abord (« locale-partie ») et passe.
  // __comptaGardee : 1 = le programme s'ouvre, 2 = il est là, 3 = le cadre l'a quitté (0 : la page rouvre la Compta comme avant).
  document.addEventListener("load", function (e) {
    var f = e.target;
    if (!f || !f.__comptaGardee) return;
    if (f.__comptaGardee === 1) f.__comptaGardee = 2; else if (f.__comptaGardee === 2) e.stopImmediatePropagation(); else f.__comptaGardee = 0;
  }, true);
  // La page est là, avec ses scripts : sans cette nouvelle en quelques secondes, l'appli essaie l'autre chemin (réseau ou
  // téléphone, voir MainActivity.ouvrirAccueil).
  var chargee = false;
  function pageChargee() {
    if (chargee || window !== window.top) return;
    chargee = true;
    dire("pageChargee");
    setTimeout(garderPourPlusTard, 5000);
  }
  document.addEventListener("DOMContentLoaded", pageChargee);
  // Ce qu'il faut pour ouvrir sans réseau (la page, ses scripts, le scanner) : la page garde ce qui passe par elle (sw.js), mais
  // pas à sa toute première ouverture. Ce qui manque est redemandé une fois, en arrière-plan. Les versions d'avant d'un même
  // fichier s'en vont ensuite : sans réseau, sw.js prend la première trouvée, quelle que soit sa version.
  function garderPourPlusTard() {
    var sw = navigator.serviceWorker;
    if (!sw || !window.caches || navigator.onLine === false) return;
    if (!sw.controller) { sw.addEventListener("controllerchange", garderPourPlusTard, { once: true }); return; }   // première ouverture, téléphone lent
    var l = [location.origin + "/origami/index.html", SCANNER];
    if (/\/accueil\//.test(location.pathname)) l.push(location.href.split("#")[0]);
    Array.prototype.forEach.call(document.querySelectorAll("script[src]"), function (x) { if (x.src.indexOf(location.origin) === 0 && l.indexOf(x.src) < 0) l.push(x.src); });
    function chemin(u) { return u.split("?")[0]; }
    Promise.all(l.map(function (u) {
      return caches.match(u).then(function (m) { return m || fetch(u).then(function (r) { if (!r.ok) throw new Error("réponse " + r.status); }); });
    })).then(function () { return caches.keys(); }).then(function (noms) {
      return Promise.all(noms.map(function (n) { return caches.open(n).then(function (c) { return c.keys().then(function (ks) {
        return Promise.all(ks.map(function (k) { return l.indexOf(k.url) < 0 && l.some(function (u) { return chemin(u) === chemin(k.url); }) ? c.delete(k) : null; }));
      }); }); }));
    }).then(function () { dire("pageGardee"); }).catch(function () {});
  }

  // ---- « Ouvrir dans Boîte mail » (28.11) ----
  // Même échange que la page Origami du Mac : la Compta demande (« boite-demande ») si un brouillon peut s'ouvrir dans l'appli
  // Boîte mail ; si l'appli Boîte mail Android est installée, on dit oui, et le brouillon préparé (PDF joint) s'y ouvre par une
  // adresse boitemail://brouillon?… confiée à Android. Seulement le chemin « brouillon » : le chemin direct (fenêtre d'écriture
  // tout de suite, PDF ensuite) demanderait de rouvrir la Boîte mail depuis l'arrière-plan, ce qu'Android interdit.
  var ID_GMAIL = /^[A-Za-z0-9_-]{6,40}$/;
  var ADRESSE = /^[^\s@"<>]{1,64}@[^\s@"<>]{1,120}$/;
  function installee() { try { return !!(window.ComptaTel && window.ComptaTel.boiteInstallee()); } catch (e) { return false; } }
  // La Compta est dans un cadre de cette page : celui de la page d'accueil (#app), ou, depuis le 28.11 (plusieurs Comptas),
  // un de ceux de l'appli Compta seule (accueil/?fenetre=compta, même adresse github.io). Gardée sur le téléphone (17), son cadre
  // n'a pas d'origine (« null ») : c'est la page qui la reconnaît, et la réponse part à « * » (à ce cadre-là seulement).
  function gardee(ev) { try { return !!(window.OrigamiComptaLocale && window.OrigamiComptaLocale.vientDe(ev)); } catch (e) { return false; } }
  function adresseReponse(ev) { return ev.origin === "null" ? "*" : ev.origin; }
  function deLaCompta(ev) {
    if (gardee(ev)) return true;
    if (!/^https:\/\/([a-z0-9-]+\.)*(script\.google\.com|googleusercontent\.com)$/.test(ev.origin)) return false;
    var w = ev.source;
    try { for (var i = 0; w && i < 8; i++) { if (w.parent === window) return true; if (w === w.parent) break; w = w.parent; } } catch (e) {}
    return false;
  }
  function adresseBrouillon(d) {
    if (!ID_GMAIL.test(d.conversation || "")) return "";
    var u = "boitemail://brouillon?";
    var boite = String(d.boite || "");
    if (ADRESSE.test(boite)) u += "boite=" + encodeURIComponent(boite) + "&";
    return u + "conversation=" + encodeURIComponent(d.conversation) + "&fenetre=seule";
  }
  // ---- Scanner (30.11) ----
  // Google interdit la caméra à ses cadres : la Compta demande ici (cadre.js, « scanner-ouvrir ») d'ouvrir le scanner commun
  // (accueil/scanner.js) dans la page principale, où la caméra marche. Le résultat lui est renvoyé (les fichiers passent tels quels).
  var SCANNER = "https://sevanegu-pixel.github.io/origami/accueil/scanner.js", chargement = null;
  function chargerScanner() {
    if (window.OrigamiScanner) return Promise.resolve(window.OrigamiScanner);
    if (!chargement) chargement = new Promise(function (ok, ko) {
      var s = document.createElement("script");
      s.src = SCANNER;   // 17 : toujours la même adresse, pour que la page la garde (scanner sans réseau)
      s.onload = function () { window.OrigamiScanner ? ok(window.OrigamiScanner) : ko(new Error("scanner absent")); };
      s.onerror = function () { chargement = null; ko(new Error("Le scanner n'a pas pu se charger (réseau ?).")); };
      (document.head || document.documentElement).appendChild(s);
    });
    return chargement;
  }
  function sansFonctions(r) {
    if (!r || typeof r !== "object") return r;
    var o = {};
    ["pdf", "fichier", "nom", "type", "format", "pages", "images", "infos", "lecture"].forEach(function (k) { if (r[k] !== undefined) o[k] = r[k]; });
    return o;
  }
  function scanner(ev, d) {
    var id = String(d.id || "").slice(0, 60);
    var source = ev.source, origine = adresseReponse(ev);
    window.__scanSource = source; window.__scanOrigine = origine;
    function dire(m) { m.id = id; try { source.postMessage(m, origine); (window.__scanDit = window.__scanDit || []).push(m.origami); } catch (e) { (window.__scanDit = window.__scanDit || []).push("ERREUR " + e); } }
    dire({ origami: "scanner-recu" });
    function rendre(r) {
      var lu = r && r.lecturePrete;
      dire({ origami: "scanner-resultat", r: sansFonctions(r), lectureEnCours: !!lu });
      if (lu) lu.then(function (x) { dire({ origami: "scanner-lecture", infos: x && x.infos, lecture: x && x.lecture }); }, function () { dire({ origami: "scanner-lecture", lecture: { souci: "La lecture n'a pas abouti." } }); });
    }
    var options = d.options && typeof d.options === "object" ? d.options : {};
    try { window.ComptaTel.scannerOuvert(true); } catch (e) {}
    chargerScanner().then(function (S) { return S.ouvrir(options); }).then(function (r) {
      try { window.ComptaTel.scannerOuvert(false); } catch (e) {}
      if (r && r.enPreparation) {
        dire({ origami: "scanner-prep", nom: r.nom, pages: r.pages });
        r.pret.then(rendre, function (e) { dire({ origami: "scanner-erreur", message: String((e && e.message) || e) }); });
      } else rendre(r);
    }, function (e) {
      try { window.ComptaTel.scannerOuvert(false); } catch (x) {}
      try { window.ComptaTel.avis(String((e && e.message) || e)); } catch (x) {}
      dire({ origami: "scanner-resultat", r: null });
    });
  }

  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || typeof d !== "object") return;
    if (d.origami === "locale-partie") { cadres(function (f) { return !!f.__comptaCode && f.__comptaCode === d.code; }).forEach(function (f) { f.__comptaGardee = 3; }); return; }
    // Ce que dit un cadre qui a quitté la Compta gardée ne compte plus, ni ici ni dans la page : ce n'est plus elle.
    if (cadres(function (f) { return f.__comptaGardee === 3 && f.contentWindow === ev.source; }).length) { ev.stopImmediatePropagation(); return; }
    if (!deLaCompta(ev)) return;
    function dire(m) { try { ev.source.postMessage(m, adresseReponse(ev)); } catch (e) {} }
    // La Compta gardée a démarré : c'est cadre.js qui efface l'écran d'attente ; au cas où il n'y serait pas, on le fait d'ici.
    if (d.origami === "locale-prete") { if (d.ok) setTimeout(function () { try { window.ComptaTel.pret(); } catch (e) {} }, 1500); return; }
    if (d.origami === "scanner-ouvrir") { ev.stopImmediatePropagation(); scanner(ev, d); return; }
    // Réponse de l'appli seulement : la page (accueil/) répondrait « pas de Boîte mail » (elle ne la connaît que sur le Mac).
    if (d.origami === "boite-demande") { ev.stopImmediatePropagation(); dire({ origami: "boite", dispo: installee(), directe: false, liens: false }); return; }
    if (d.origami === "boite-ouvrir") {
      ev.stopImmediatePropagation();
      var n = typeof d.n === "number" ? d.n : 0, u = d.geste === "brouillon" ? adresseBrouillon(d) : "", ok = false;
      if (u) { try { ok = !!window.ComptaTel.ouvrirBoite(u); } catch (e) { ok = false; } }
      dire({ origami: ok ? "boite-ouverte" : "boite-refus", n: n });
    }
  });
})();
