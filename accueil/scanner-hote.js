/*
 * Hôte du scanner (30.11.2026), posé dans les pages github.io qui contiennent une appli Google (Compta, Frais, Origami…).
 *
 * Pourquoi : Google pose toute appli web Apps Script dans un cadre (« sandboxFrame ») dont l'attribut allow ne contient pas
 * camera. La caméra y est donc refusée quoi qu'on fasse, sur ordinateur comme sur téléphone. Seule la page github.io qui contient
 * l'appli y a droit. Le scanner de l'appli (scanner.js, version 2026-11-30.1 ou plus) demande donc ici, par un message
 * « scanner-ouvrir », d'ouvrir le scanner dans cette page ; le résultat (PDF, images, lecture) lui est renvoyé tel quel.
 *
 * Même échange que l'appli Compta Android (coquille.js) : si l'appli Android répond déjà (elle se pose avant cette page et arrête
 * le message), ce fichier ne fait rien. Seuls les cadres Google contenus dans CETTE page sont écoutés, et la réponse ne part
 * qu'au cadre qui a demandé.
 */
(function () {
  "use strict";
  if (window.__origamiScannerHote) return;
  window.__origamiScannerHote = true;
  var SCANNER = "https://sevanegu-pixel.github.io/origami/accueil/scanner.js?v=2026-11-30.2", chargement = null;
  var GOOGLE = /^https:\/\/([a-z0-9-]+\.)*(script\.google\.com|googleusercontent\.com)$/;

  function chargerScanner() {
    if (window.OrigamiScanner) return Promise.resolve(window.OrigamiScanner);
    if (!chargement) chargement = new Promise(function (ok, ko) {
      var s = document.createElement("script");
      s.src = SCANNER;
      s.onload = function () { if (window.OrigamiScanner) ok(window.OrigamiScanner); else { chargement = null; ko(new Error("Le scanner n'a pas pu se charger.")); } };
      s.onerror = function () { chargement = null; ko(new Error("Le scanner n'a pas pu se charger (réseau ?).")); };
      (document.head || document.documentElement).appendChild(s);
    });
    return chargement;
  }
  // Le message vient-il d'un cadre Google contenu dans cette page (à n'importe quelle profondeur) ?
  function deChezNous(ev) {
    if (window.OrigamiComptaLocale && window.OrigamiComptaLocale.vientDe(ev)) return true;   // 20.12 : la Compta gardée sur l'appareil (cadre fermé de cette page)
    if (!GOOGLE.test(ev.origin)) return false;
    var w = ev.source;
    try { for (var i = 0; w && i < 8; i++) { if (w.parent === window) return true; if (w === w.parent) break; w = w.parent; } } catch (e) {}
    return false;
  }
  function sansFonctions(r) {
    if (!r || typeof r !== "object") return r;
    var o = {};
    ["pdf", "fichier", "nom", "type", "format", "pages", "images", "infos", "lecture"].forEach(function (k) { if (r[k] !== undefined) o[k] = r[k]; });
    return o;
  }
  var ouvert = false;
  function scanner(ev, d) {
    var id = String(d.id || "").slice(0, 60), source = ev.source, origine = ev.origin === "null" ? "*" : ev.origin;
    function dire(m) { m.id = id; try { source.postMessage(m, origine); } catch (e) {} }
    if (ouvert) { dire({ origami: "scanner-recu" }); dire({ origami: "scanner-resultat", r: null }); return; }   // un seul scanner à la fois
    ouvert = true;
    dire({ origami: "scanner-recu" });
    function rendre(r) {
      var lu = r && r.lecturePrete;
      dire({ origami: "scanner-resultat", r: sansFonctions(r), lectureEnCours: !!lu });
      if (lu) lu.then(function (x) { dire({ origami: "scanner-lecture", infos: x && x.infos, lecture: x && x.lecture }); },
                      function () { dire({ origami: "scanner-lecture", lecture: { souci: "La lecture n'a pas abouti." } }); });
    }
    var options = d.options && typeof d.options === "object" ? d.options : {};
    options.relais = false;   // ici, le scanner filme lui-même
    chargerScanner().then(function (S) { return S.ouvrir(options); }).then(function (r) {
      ouvert = false;
      if (r && r.enPreparation) {
        dire({ origami: "scanner-prep", nom: r.nom, pages: r.pages });
        r.pret.then(rendre, function (e) { dire({ origami: "scanner-erreur", message: String((e && e.message) || e) }); });
      } else rendre(r);
    }, function (e) {
      ouvert = false;
      // Le scanner n'a pas pu se charger ici : l'appli ouvre alors le sien (sans caméra en direct).
      dire({ origami: "scanner-resultat", r: null, souci: String((e && e.message) || e) });
    });
  }
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || typeof d !== "object" || d.origami !== "scanner-ouvrir" || !deChezNous(ev)) return;
    scanner(ev, d);
  });
})();
