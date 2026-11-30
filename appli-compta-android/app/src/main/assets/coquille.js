// Posé par l'appli Android dans la page d'accueil de la Compta (sevanegu-pixel.github.io/origami/), dans l'appli seulement.
(function () {
  // Le bandeau « Installer Compta » n'a pas de sens ici : l'appli est déjà installée.
  try { localStorage.setItem("origami_install_masque", String(Date.now() + 3650 * 864e5)); } catch (e) {}

  // Page d'accueil des Comptas (accueil/) : elle s'affiche d'elle-même, l'écran d'attente de l'appli peut s'effacer une fois
  // la page chargée (la page Compta seule, index.html, attend la Compta : c'est cadre.js qui le dit).
  if (/\/accueil\//.test(location.pathname)) window.addEventListener("load", function () { setTimeout(function () { try { window.ComptaTel.pret(); } catch (e) {} }, 800); });

  // ---- « Ouvrir dans Boîte mail » (28.11) ----
  // Même échange que la page Origami du Mac : la Compta demande (« boite-demande ») si un brouillon peut s'ouvrir dans l'appli
  // Boîte mail ; si l'appli Boîte mail Android est installée, on dit oui, et le brouillon préparé (PDF joint) s'y ouvre par une
  // adresse boitemail://brouillon?… confiée à Android. Seulement le chemin « brouillon » : le chemin direct (fenêtre d'écriture
  // tout de suite, PDF ensuite) demanderait de rouvrir la Boîte mail depuis l'arrière-plan, ce qu'Android interdit.
  var ID_GMAIL = /^[A-Za-z0-9_-]{6,40}$/;
  var ADRESSE = /^[^\s@"<>]{1,64}@[^\s@"<>]{1,120}$/;
  function installee() { try { return !!(window.ComptaTel && window.ComptaTel.boiteInstallee()); } catch (e) { return false; } }
  // La Compta est dans un cadre de cette page : celui de la page d'accueil (#app), ou, depuis le 28.11 (plusieurs Comptas),
  // un de ceux de l'appli Compta seule (accueil/?fenetre=compta, même adresse github.io).
  function deLaCompta(ev) {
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
      s.src = SCANNER + "?v=" + Date.now().toString(36).slice(0, -4);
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
    // Réponse à la fenêtre même qui a demandé (ev.source), avec « * » : sur le téléphone, un message adressé à l'origine exacte du
    // cadre Google n'arrive pas (cadre « credentialless » de la page, vérifié sur le téléphone virtuel le 30.11).
    var source = ev.source;
    window.__scanSource = source; window.__scanOrigine = ev.origin;
    function dire(m) { m.id = id; try { source.postMessage(m, "*"); (window.__scanDit = window.__scanDit || []).push(m.origami); } catch (e) { (window.__scanDit = window.__scanDit || []).push("ERREUR " + e); } }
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
    if (!d || typeof d !== "object" || !deLaCompta(ev)) return;
    function dire(m) { try { ev.source.postMessage(m, ev.origin); } catch (e) {} }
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
