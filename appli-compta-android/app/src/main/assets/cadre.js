// Posé par l'appli Android dans la Compta : ses cadres Google (par Android), ou la Compta gardée sur le téléphone (17 ; un cadre
// fermé de la page, où coquille.js le met). Jamais dans la Compta web ni dans Origami.
// 1) Champs à remplir plus petits (le texte y était plus gros que partout ailleurs).
// 2) Clavier ouvert : la barre des onglets du bas et le bouton « + » s'effacent, pour ne pas rester devant la saisie.
// 3) Couleurs de la barre du haut et de celle du bas données à Android, pour que l'heure et les boutons d'Android soient posés
//    sur la même couleur que l'appli (selon l'apparence choisie).
(function () {
  if (window.__comptaTel) return;
  window.__comptaTel = 1;
  var CSS =
    ".champ input,.champ select,.selecteur{font-size:14px!important;min-height:40px!important;padding-top:8px!important;padding-bottom:8px!important}" +
    ".champ textarea{font-size:14px!important;min-height:72px!important;padding-top:8px!important;padding-bottom:8px!important}" +
    "html.tel-clavier .nav,html.tel-clavier .fab{display:none!important}";
  var hauteurMax = 0, largeur = 0, dernier = "";
  function couleur(el) {
    var c = "";
    try { while (el) { c = getComputedStyle(el).backgroundColor; if (c && !/^rgba\(.*,\s*0\)$|^transparent$/.test(c)) return c; el = el.parentElement; } } catch (e) {}
    return "";
  }
  function tour() {
    var d = document;
    if (!d.getElementById("vue") || !d.getElementById("nav")) return;
    if (!d.getElementById("compta-tel")) {
      var s = d.createElement("style"); s.id = "compta-tel"; s.textContent = CSS;
      (d.head || d.documentElement).appendChild(s);
    }
    var h = window.innerHeight, w = window.innerWidth;
    if (w !== largeur) { largeur = w; hauteurMax = h; }
    if (h > hauteurMax) hauteurMax = h;
    var a = d.activeElement;
    var saisie = !!(a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable));
    d.documentElement.classList.toggle("tel-clavier", saisie && h < hauteurMax * 0.8);
    if (window.ComptaTel) {
      var barre = d.querySelector(".barre"), nav = d.getElementById("nav");
      var haut = couleur(barre) || couleur(d.body), bas = couleur(nav) || haut;
      if (haut && haut + "|" + bas !== dernier) { dernier = haut + "|" + bas; try { window.ComptaTel.couleurs(haut, bas); } catch (e) {} }
    }
  }
  // 4) « Télécharger le PDF », pièces, ZIP : la Compta fabrique le fichier dans la page (adresse blob:) et clique sur un lien
  //    « download ». Android ne sait pas enregistrer ces adresses : le fichier est lu ici et confié à l'appli, qui l'enregistre dans
  //    Téléchargements. 17 : par morceaux de 1,5 Mo, pour que les ZIP de « Tout télécharger » (100 Mo) passent.
  var MORCEAU = 1536 * 1024;
  function enregistrer(nom, b) {
    var T = window.ComptaTel, id = "", debut = 0;
    try { id = T.fichierDebut(nom, b.type || "application/octet-stream", b.size); } catch (e) {}
    if (!id) return;   // l'appli a déjà dit pourquoi (plus de place…)
    function suite() {
      if (debut >= b.size) { try { T.fichierFin(id); } catch (e) {} return; }
      var l = new FileReader();
      l.onload = function () {
        var s = String(l.result || ""), ok = false;
        try { ok = T.fichierMorceau(id, s.slice(s.indexOf(",") + 1)); } catch (e) {}
        if (ok) { debut += MORCEAU; suite(); }
      };
      l.onerror = function () { try { T.fichierAnnuler(id); } catch (e) {} };
      l.readAsDataURL(b.slice(debut, debut + MORCEAU));
    }
    suite();
  }
  function confier(a) {
    var href = a && a.href || "";
    if (!/^blob:/.test(href) || !a.hasAttribute("download") || !window.ComptaTel || !window.ComptaTel.fichierDebut) return false;
    var nom = a.getAttribute("download") || "document.pdf";
    fetch(href).then(function (r) { return r.blob(); }).then(function (b) { enregistrer(nom, b); }).catch(function () {
      try { window.ComptaTel.avis("Le fichier n'a pas pu être enregistré."); } catch (e) {}
    });
    return true;
  }
  function brancher() {
    var P = window.HTMLAnchorElement && HTMLAnchorElement.prototype;
    if (!P || P.__comptaTel) return;
    var clic = P.click;
    P.click = function () { if (confier(this)) return; return clic.apply(this, arguments); };
    P.__comptaTel = 1;
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[download]") : null;
      if (a && confier(a)) e.preventDefault();
    }, true);
  }
  // 5) Scanner (30.11) : Google interdit la caméra à ses cadres (leur « allow » ne contient pas camera, vérifié sur le téléphone
  //    virtuel : getUserMedia y est refusé quoi qu'on fasse). Le scanner s'ouvre donc dans la page principale de l'appli (github.io,
  //    où la caméra marche), par un échange de messages ; le résultat (PDF, images…) revient ici sous la même forme. Si la page
  //    principale ne répond pas, le scanner d'origine s'ouvre ici comme avant.
  (function () {
    var HAUT = "https://sevanegu-pixel.github.io", vrai = null, suivant = 0, attentes = {};
    function base64De(b) { return new Promise(function (ok, ko) { var l = new FileReader(); l.onload = function () { var s = String(l.result || ""); ok(s.slice(s.indexOf(",") + 1)); }; l.onerror = function () { ko(l.error); }; l.readAsDataURL(b); }); }
    function refaire(r) {
      if (!r) return r;
      var b = r.fichier || r.pdf;
      r.base64 = function () { return base64De(b); };
      return r;
    }
    function recevoir(ev) {
      var d = ev.data;
      try { if (d && typeof d === "object" && /^scanner-/.test(d.origami || "")) (window.__scanVu = window.__scanVu || []).push(ev.origin + " " + d.origami + " " + d.id); } catch (e) {}
      if (ev.origin !== HAUT || !d || typeof d !== "object" || typeof d.origami !== "string" || d.origami.indexOf("scanner-") !== 0) return;
      var a = attentes[d.id];
      if (!a) return;
      if (d.origami === "scanner-recu") { a.recu = true; return; }
      if (d.origami === "scanner-prep") { a.fin({ enPreparation: true, nom: d.nom, pages: d.pages, pret: new Promise(function (ok, ko) { a.pret = ok; a.rate = ko; }) }); a.fond = true; return; }
      if (d.origami === "scanner-erreur") { if (a.rate) a.rate(new Error(d.message || "Le scan n'a pas pu être préparé.")); delete attentes[d.id]; return; }
      if (d.origami === "scanner-resultat") {
        var r = refaire(d.r);
        if (r && d.lectureEnCours) { r.lecturePrete = new Promise(function (ok) { a.lu = ok; }); a.r = r; }
        if (a.fond) { if (a.pret) a.pret(r); } else a.fin(r);
        if (!(r && d.lectureEnCours)) delete attentes[d.id];
        return;
      }
      if (d.origami === "scanner-lecture") {
        if (a.r) { if (d.infos) a.r.infos = d.infos; if (d.lecture) a.r.lecture = d.lecture; if (a.lu) a.lu(a.r); }
        delete attentes[d.id];
      }
    }
    function ouvrir(options) {
      // Écoute posée ici et non au chargement : Google réécrit le document de ce cadre (document.open), ce qui retire les écouteurs
      // posés avant (vu sur le téléphone virtuel : aucune réponse n'arrivait). Le même écouteur n'est jamais posé deux fois.
      window.addEventListener("message", recevoir, true);
      var ici = vrai;
      var id = "s" + Date.now().toString(36) + "-" + (++suivant);
      return new Promise(function (fin) {
        var a = attentes[id] = { fin: fin, recu: false };
        try { window.top.postMessage({ origami: "scanner-ouvrir", id: id, options: options || {} }, HAUT); }
        catch (e) { delete attentes[id]; fin(ici ? ici.ouvrir(options) : null); return; }
        setTimeout(function () {
          if (a.recu) return;
          delete attentes[id];
          fin(ici ? ici.ouvrir(options) : null);   // la page principale ne répond pas : le scanner d'origine, ici
        }, 1500);
      });
    }
    var relais = { ouvrir: ouvrir };
    Object.defineProperty(relais, "version", { get: function () { return vrai && vrai.version; } });
    Object.defineProperty(relais, "_interne", { get: function () { return vrai && vrai._interne; } });
    try {
      Object.defineProperty(window, "OrigamiScanner", {
        configurable: true,
        get: function () { return vrai ? relais : undefined; },
        set: function (v) { vrai = v; }
      });
    } catch (e) {}
  })();
  // 6) La Compta est là : l'écran d'attente de l'appli s'efface.
  // Couleurs de l'écran de chargement de la Compta (selon l'apparence choisie), gardées par l'appli pour son écran de démarrage.
  function lireC(c, sur) {
    var m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return null;
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat), a = p.length > 3 ? p[3] : 1;
    if (sur && a < 1) return [0, 1, 2].map(function (i) { return p[i] * a + sur[i] * (1 - a); }).concat(1);
    return [p[0], p[1], p[2], a];
  }
  function texteC(c) { return c ? "rgb(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + ")" : ""; }
  function couleursChargement() {
    try {
      var t = window.ComptaTel, ec = document.querySelector(".ecran-charge");
      if (!t || !t.couleursChargement || !ec) return;
      var fond = lireC(getComputedStyle(ec).backgroundColor, null);
      if (!fond || fond[3] < 1) return;
      var s = document.createElement("span"); s.style.display = "none"; ec.appendChild(s);
      var v = function (n) { s.style.color = "var(" + n + ")"; return lireC(getComputedStyle(s).color, fond); };
      var r = [v("--ec-logo"), v("--ec-doux"), v("--ec-ligne"), v("--ec-accent")];
      s.remove();
      t.couleursChargement(texteC(fond), texteC(r[0]), texteC(r[1]), texteC(r[2]), texteC(r[3]));
    } catch (e) {}
  }
  // La page de départ de Google (avant qu'il écrive la Compta par document.open) ne compte pas : on attend que l'écran de
  // chargement de la Compta (ou un autre écran à elle) soit affiché, puis l'écran de l'appli s'efface pour laisser voir le même.
  var dit = false, essais = 0;
  function comptaAffichee() {
    var d = document;
    if (d.querySelector(".ecran-charge")) return true;
    return !!(d.body && (d.body.innerText || "").replace(/\s+/g, "").length > 20);
  }
  function pret() {
    if (dit) return;
    if (!comptaAffichee()) { if (++essais < 300) setTimeout(pret, 100); return; }
    dit = true;
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      try { if (window.ComptaTel && window.ComptaTel.pret) window.ComptaTel.pret(); } catch (e) {}
    }); });
    couleursChargement(); setTimeout(couleursChargement, 1200);
  }
  if (document.readyState !== "loading") pret(); else { document.addEventListener("DOMContentLoaded", pret); setTimeout(pret, 300); }
  brancher();
  setInterval(brancher, 1000);
  setInterval(tour, 600);
  window.addEventListener("resize", function () { setTimeout(tour, 30); });
  window.addEventListener("focusin", function () { setTimeout(tour, 30); }, true);
  window.addEventListener("focusout", function () { setTimeout(tour, 60); }, true);
})();
