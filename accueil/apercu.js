/*
 * Aperçu d'un fichier (justificatif d'un ticket, document…) par-dessus la page, sans ouvrir Google Drive.
 * 17.12.2026 (version 2026-12-17.1), demande de Sévane (« l'aperçu des PDF peut avoir une meilleure tronche ») : refait.
 *   - plein écran sombre, le document au centre ; en haut le nom, une ligne de détail, et les gestes en pictogrammes
 *     (ceux que l'appli donne, par exemple Envoyer par mail, puis Ouvrir avec…, Télécharger, Fermer) ;
 *   - en bas, une pastille : zoom − / + , Ajuster, Pivoter, numéro de page ; sur téléphone on pince pour zoomer et on
 *     touche deux fois pour agrandir ; ⌘/Ctrl + molette sur ordinateur ;
 *   - PDF net à tous les zooms (redessiné à la bonne taille, page par page, seulement celles qu'on regarde), texte
 *     sélectionnable et copiable ;
 *   - plusieurs fichiers : flèches précédent / suivant (clavier ← →, balayage au doigt), compteur ;
 *   - « Ouvrir avec… » : la feuille de partage de l'appareil (autre appli, mail, AirDrop…) quand l'appareil en a une.
 *
 *   OrigamiApercu.ouvrir({ nom, sousTitre, lien, lire, actions, liste, index, surChange })
 *     nom       : titre affiché (nom du fichier)
 *     sousTitre : ligne de détail sous le nom (facultatif)
 *     lien      : adresse https pour « Ouvrir dans Drive » (facultatif)
 *     lire      : function () → Promise de { blob, type, nom, ici } (ou { tropLourd: true } / rejet avec un message) ;
 *                 ici: true = le fichier vient de l'appareil (mention « Sur cet appareil »)
 *     actions   : [{ id, nom, picto (chemins SVG 24x24), fort, faire: function (element, fichier) }] boutons ajoutés en tête
 *     liste     : [{ nom, sousTitre, lien, lire, cle }] plusieurs fichiers ; index : celui qu'on ouvre ; surChange(element, index)
 *   OrigamiApercu.fermer()
 *   OrigamiApercu.partager({ blob, nom, type }) → Promise<true | false> (false : pas de feuille de partage ici)
 *   OrigamiApercu.telecharger({ blob, nom })
 */
(function (global) {
  "use strict";
  var VERSION = "2026-12-17.1";
  var PDFJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";

  var CSS = [
    ".oap{position:fixed;inset:0;z-index:2147482000;background:#101014;color:#f3f2f7;display:grid;grid-template-rows:auto minmax(0,1fr);grid-template-columns:minmax(0,1fr);font:14px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-tap-highlight-color:transparent;animation:oap-entre .16s ease-out}",
    "@keyframes oap-entre{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:none}}",
    "@media (prefers-reduced-motion:reduce){.oap{animation:none}}",
    ".oap *{box-sizing:border-box}",
    ".oap-haut{display:flex;align-items:center;gap:6px;padding:calc(8px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right)) 8px calc(8px + env(safe-area-inset-left));background:rgba(22,22,28,.92);border-bottom:1px solid rgba(255,255,255,.08);min-height:56px}",
    ".oap-nom{flex:1;min-width:0;display:flex;flex-direction:column;padding:0 6px}",
    ".oap-nom b{font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".oap-nom span{font-size:12px;color:#a9a6b5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".oap-nom span:empty{display:none}",
    ".oap-ici{display:inline-flex;align-items:center;gap:4px;color:#7ddba3}.oap-ici svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}",
    ".oap-b{appearance:none;-webkit-appearance:none;border:0;background:transparent;color:inherit;border-radius:10px;min-width:40px;height:40px;padding:0 9px;font:inherit;font-size:13px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;flex:none}",
    ".oap-b svg{width:21px;height:21px;flex:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
    ".oap-b:hover{background:rgba(255,255,255,.1)}.oap-b:active{background:rgba(255,255,255,.16)}",
    ".oap-b:focus-visible{outline:2px solid #7aa2ff;outline-offset:1px}",
    ".oap-b:disabled{opacity:.35;cursor:default;background:transparent}",
    ".oap-b.fort{background:#1f5cff;color:#fff;padding:0 13px}.oap-b.fort:hover{background:#3a70ff}",
    ".oap-b[hidden],.oap-fleche[hidden]{display:none}",
    ".oap-b .oap-lib{display:none}",
    "@media (min-width:900px){.oap-b .oap-lib{display:inline}.oap-b.seul .oap-lib{display:none}}",
    ".oap-corps{position:relative;min-height:0;overflow:hidden}",
    ".oap-defile{position:absolute;inset:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y;outline:0}",
    ".oap-pages{display:flex;flex-direction:column;align-items:center;gap:14px;padding:16px 12px calc(96px + env(safe-area-inset-bottom));min-height:100%;width:max-content;min-width:100%}",
    ".oap-page{position:relative;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.5),0 10px 30px rgba(0,0,0,.35);border-radius:2px;flex:none;overflow:hidden}",
    ".oap-page canvas,.oap-page img{position:absolute;left:0;top:0;width:100%;height:100%;display:block;user-select:none;-webkit-user-drag:none}",
    ".oap-page.image{background:#1b1b21}.oap-page.image img{transform-origin:50% 50%}",
    ".oap-texte{position:absolute;inset:0;overflow:hidden;line-height:1;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0}",
    ".oap-texte span,.oap-texte br{color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%}",
    ".oap-texte ::selection{background:rgba(31,92,255,.32)}.oap-texte span::selection{background:rgba(31,92,255,.32)}",
    ".oap-message{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:12px;text-align:center;padding:24px;color:#a9a6b5}",
    ".oap-message b{color:#f3f2f7;font-size:16px}.oap-message .oap-b{background:rgba(255,255,255,.1);padding:0 14px}.oap-message .oap-b.fort{background:#1f5cff}",
    ".oap-rond{width:26px;height:26px;border-radius:50%;border:3px solid rgba(255,255,255,.16);border-top-color:#7aa2ff;animation:oap-tourne .8s linear infinite}",
    "@keyframes oap-tourne{to{transform:rotate(360deg)}}",
    ".oap-pastille{position:absolute;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;background:rgba(34,34,42,.94);border:1px solid rgba(255,255,255,.1);box-shadow:0 8px 28px rgba(0,0,0,.5);max-width:calc(100% - 16px);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}",
    ".oap-pastille[hidden]{display:none}",
    ".oap-pastille .oap-b{border-radius:999px;min-width:38px;height:38px}",
    ".oap-zoom{min-width:52px;text-align:center;font-variant-numeric:tabular-nums;font-size:13px;color:#d6d3e0;border:0;background:none;font-family:inherit;cursor:pointer;height:38px;border-radius:999px;padding:0 4px}",
    ".oap-zoom:hover{background:rgba(255,255,255,.1)}",
    ".oap-trait{width:1px;height:20px;background:rgba(255,255,255,.14);margin:0 4px;flex:none}",
    ".oap-num{font-size:13px;color:#d6d3e0;font-variant-numeric:tabular-nums;padding:0 10px 0 6px;white-space:nowrap}",
    ".oap-num:empty{display:none}",
    ".oap-fleche{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:64px;border-radius:14px;background:rgba(34,34,42,.86);border:1px solid rgba(255,255,255,.1);color:#fff;display:grid;place-items:center;cursor:pointer;padding:0}",
    ".oap-fleche svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}",
    ".oap-fleche:hover{background:rgba(60,60,72,.95)}.oap-fleche:disabled{visibility:hidden}",
    ".oap-fleche.g{left:calc(10px + env(safe-area-inset-left))}.oap-fleche.d{right:calc(10px + env(safe-area-inset-right))}",
    ".oap-fleche[hidden]{display:none}",
    ".oap-compte{font-size:12px;color:#a9a6b5;font-variant-numeric:tabular-nums;padding:0 4px;white-space:nowrap;flex:none}",
    ".oap-compte:empty{display:none}",
    ".oap-menu{position:absolute;right:calc(8px + env(safe-area-inset-right));top:4px;z-index:3;min-width:230px;background:#24242c;border:1px solid rgba(255,255,255,.12);border-radius:14px;box-shadow:0 12px 36px rgba(0,0,0,.55);padding:6px;display:flex;flex-direction:column}",
    ".oap-menu[hidden]{display:none}",
    ".oap-menu .oap-b{justify-content:flex-start;height:44px;padding:0 12px;gap:12px;font-size:14px;width:100%}.oap-menu .oap-b .oap-lib{display:inline}",
    "@media (max-width:640px){.oap-fleche{width:36px;height:52px;background:rgba(34,34,42,.6)}.oap-pages{padding-left:6px;padding-right:6px}.oap-haut .oap-b.repli{display:none}}",
    "@media (min-width:641px){.oap-haut .oap-b.plus-seul{display:none}}",
    "@media print{.oap-haut,.oap-pastille,.oap-fleche{display:none!important}}"
  ].join("\n");
  var cssPose = false;
  function poserCss() { if (cssPose) return; cssPose = true; var s = document.createElement("style"); s.id = "origami-apercu-css"; s.textContent = CSS; document.head.appendChild(s); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function svg(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>"; }
  var P = {
    fermer: '<path d="M6 6l12 12M18 6L6 18"/>',
    telecharger: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    partager: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M6 12H5a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1h-1"/>',
    drive: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    plus: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    moins: '<path d="M6 12h12"/>', zoomPlus: '<path d="M12 6v12M6 12h12"/>',
    ajuster: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
    pivoter: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    gauche: '<path d="M15 5l-7 7 7 7"/>', droite: '<path d="M9 5l7 7-7 7"/>',
    imprimer: '<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2"/><path d="M7 14h10v6H7z"/>',
    ici: '<path d="M5 12l5 5 9-10"/>'
  };

  // PDF.js (cdnjs), comme la Boîte mail : le « worker » est créé depuis une copie locale (un script d'un autre domaine ne peut pas servir de worker).
  var pdfAttente = null;
  function chargerPdfJs() {
    if (global.pdfjsLib && global.pdfjsLib.GlobalWorkerOptions && global.pdfjsLib.GlobalWorkerOptions.workerSrc) return Promise.resolve(global.pdfjsLib);
    if (pdfAttente) return pdfAttente;
    pdfAttente = new Promise(function (ok, ko) {
      var s = document.createElement("script"); s.src = PDFJS_URL + "pdf.min.js";
      s.onload = function () {
        var lib = global.pdfjsLib;
        if (!lib) { pdfAttente = null; return ko(new Error("Lecteur PDF indisponible")); }
        fetch(PDFJS_URL + "pdf.worker.min.js").then(function (r) { return r.text(); }).then(function (code) {
          lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        }).catch(function () { lib.GlobalWorkerOptions.workerSrc = PDFJS_URL + "pdf.worker.min.js"; }).then(function () { ok(lib); });
      };
      s.onerror = function () { pdfAttente = null; ko(new Error("Lecteur PDF indisponible : vérifie la connexion.")); };
      document.head.appendChild(s);
    });
    return pdfAttente;
  }

  function telecharger(f) {
    if (!f || !f.blob) return;
    var u = URL.createObjectURL(f.blob), l = document.createElement("a");
    l.href = u; l.download = f.nom || "fichier"; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 60000);
  }
  // Feuille de partage de l'appareil (« Ouvrir avec… ») : rend false quand l'appareil n'en a pas pour ce fichier.
  function fichierPartage(f) { try { return new File([f.blob], f.nom || "fichier", { type: f.type || f.blob.type || "application/octet-stream" }); } catch (e) { return null; } }
  function peutPartager(f) {
    try { var x = f && f.blob && fichierPartage(f); return !!(x && navigator.canShare && navigator.share && navigator.canShare({ files: [x] })); } catch (e) { return false; }
  }
  function partager(f, titre) {
    var l = (Array.isArray(f) ? f : [f]).map(fichierPartage).filter(Boolean);
    try { if (!l.length || !navigator.canShare || !navigator.share || !navigator.canShare({ files: l })) return Promise.resolve(false); } catch (e) { return Promise.resolve(false); }
    return navigator.share({ files: l, title: titre || l[0].name }).then(function () { return true; }, function (e) { if (e && e.name === "AbortError") return true; return false; });
  }

  var courant = null;
  function fermer() {
    if (!courant) return;
    var c = courant; courant = null;
    c.tour++;
    document.removeEventListener("keydown", c.touche, true);
    window.removeEventListener("resize", c.taille);
    if (c.vue && c.vue.finir) c.vue.finir();
    c.racine.remove();
    try { if (c.focus && c.focus.focus) c.focus.focus(); } catch (e) {}
  }

  function ouvrir(o) {
    o = o || {};
    fermer();
    poserCss();
    var liste = Array.isArray(o.liste) && o.liste.length ? o.liste : [{ nom: o.nom, sousTitre: o.sousTitre, lien: o.lien, lire: o.lire }];
    var actions = (o.actions || []).filter(function (a) { return a && a.id && typeof a.faire === "function"; });
    var racine = document.createElement("div");
    racine.className = "oap"; racine.setAttribute("role", "dialog"); racine.setAttribute("aria-modal", "true");
    function bouton(id, nom, picto, classe, plus) { return '<button type="button" class="oap-b ' + (classe || "") + '" data-oap="' + id + '" title="' + esc(nom) + '" aria-label="' + esc(nom) + '"' + (plus || "") + ">" + svg(picto) + '<span class="oap-lib">' + esc(nom) + "</span></button>"; }
    var gestes = actions.map(function (a, i) { return bouton("action" + i, a.nom, a.picto || P.partager, (a.fort ? "fort " : "") + "repli", " disabled"); }).join("") +
      bouton("partager", "Ouvrir avec…", P.partager, "repli", " disabled hidden") + bouton("telecharger", "Télécharger", P.telecharger, "repli", " disabled") + bouton("drive", "Ouvrir dans Drive", P.drive, "repli", " hidden");
    racine.innerHTML = '<div class="oap-haut">' + bouton("fermer", "Fermer", P.fermer, "seul") + '<div class="oap-nom"><b></b><span></span></div><span class="oap-compte" aria-live="polite"></span>' + gestes +
      bouton("menu", "Autres gestes", P.plus, "seul plus-seul", ' aria-haspopup="menu" aria-expanded="false"') + "</div>" +
      '<div class="oap-corps"><div class="oap-defile" tabindex="0"></div><div class="oap-menu" role="menu" hidden></div>' +
      '<button type="button" class="oap-fleche g" data-oap="precedent" aria-label="Fichier précédent" title="Précédent (←)" hidden>' + svg(P.gauche) + '</button><button type="button" class="oap-fleche d" data-oap="suivant" aria-label="Fichier suivant" title="Suivant (→)" hidden>' + svg(P.droite) + "</button>" +
      '<div class="oap-pastille" role="toolbar" aria-label="Zoom" hidden>' + bouton("moins", "Zoom arrière", P.moins, "seul") + '<button type="button" class="oap-zoom" data-oap="cent" title="Taille réelle / ajusté" aria-label="Zoom">Ajusté</button>' + bouton("plus", "Zoom avant", P.zoomPlus, "seul") +
      '<span class="oap-trait"></span>' + bouton("ajuster", "Ajuster à l'écran", P.ajuster, "seul") + bouton("pivoter", "Pivoter d'un quart de tour", P.pivoter, "seul") + '<span class="oap-trait"></span><span class="oap-num" aria-live="polite"></span></div></div>';
    document.body.appendChild(racine);
    var c = { racine: racine, tour: 0, focus: document.activeElement, fichier: null, vue: null, index: Math.max(0, Math.min(liste.length - 1, Number(o.index) || 0)) };
    courant = c;
    var defile = racine.querySelector(".oap-defile"), pastille = racine.querySelector(".oap-pastille"), menu = racine.querySelector(".oap-menu");
    function q(id) { return racine.querySelector('[data-oap="' + id + '"]'); }
    function fermerMenu() { menu.hidden = true; q("menu").setAttribute("aria-expanded", "false"); }
    function ouvrirMenu() {
      var h = "";
      Array.prototype.forEach.call(racine.querySelectorAll(".oap-haut .oap-b.repli"), function (b) { if (!b.hidden) h += '<button type="button" class="oap-b" role="menuitem" data-oap="' + b.getAttribute("data-oap") + '"' + (b.disabled ? " disabled" : "") + ">" + b.innerHTML + "</button>"; });
      h += '<button type="button" class="oap-b" role="menuitem" data-oap="imprimer"' + (c.fichier ? "" : " disabled") + ">" + svg(P.imprimer) + '<span class="oap-lib">Imprimer</span></button>';
      menu.innerHTML = h; menu.hidden = false; q("menu").setAttribute("aria-expanded", "true");
      var p = menu.querySelector("button:not(:disabled)"); if (p) try { p.focus(); } catch (e) {}
    }
    function message(titre, texte, lien) {
      defile.innerHTML = ""; pastille.hidden = true;
      var m = racine.querySelector(".oap-message"); if (m) m.remove();
      racine.querySelector(".oap-corps").insertAdjacentHTML("afterbegin", '<div class="oap-message"><b>' + esc(titre) + "</b><span>" + esc(texte || "") + "</span>" +
        (c.fichier ? '<button type="button" class="oap-b" data-oap="telecharger">' + svg(P.telecharger) + "Télécharger</button>" : "") +
        (lien ? '<a class="oap-b fort" href="' + esc(lien) + '" target="_blank" rel="noopener">' + svg(P.drive) + "Ouvrir dans Drive</a>" : "") + "</div>");
    }
    function attente(texte) {
      defile.innerHTML = ""; pastille.hidden = true;
      var m = racine.querySelector(".oap-message"); if (m) m.remove();
      racine.querySelector(".oap-corps").insertAdjacentHTML("afterbegin", '<div class="oap-message"><span class="oap-rond"></span><span>' + esc(texte) + "</span></div>");
    }
    function montrer(i) {
      var e = liste[i], mien = ++c.tour;
      c.index = i; c.fichier = null;
      if (c.vue && c.vue.finir) c.vue.finir();
      c.vue = null;
      var lien = e.lien && /^https:\/\//.test(e.lien) ? e.lien : "";
      racine.setAttribute("aria-label", "Aperçu : " + (e.nom || "fichier"));
      racine.querySelector(".oap-nom b").textContent = e.nom || "Fichier";
      racine.querySelector(".oap-nom span").textContent = e.sousTitre || "";
      racine.querySelector(".oap-compte").textContent = liste.length > 1 ? (i + 1) + " / " + liste.length : "";
      q("precedent").hidden = q("suivant").hidden = liste.length < 2;
      q("precedent").disabled = i === 0; q("suivant").disabled = i === liste.length - 1;
      q("drive").hidden = !lien; q("drive").dataset.lien = lien;
      Array.prototype.forEach.call(racine.querySelectorAll('.oap-haut [data-oap^="action"], .oap-haut [data-oap="telecharger"], .oap-haut [data-oap="partager"]'), function (b) { b.disabled = true; });
      fermerMenu(); attente("Ouverture du fichier…");
      if (typeof o.surChange === "function") try { o.surChange(e, i); } catch (x) {}
      var lent = setTimeout(function () {
        var m = racine.querySelector(".oap-message"); if (!m || !lien || courant !== c || mien !== c.tour || c.fichier) return;
        m.insertAdjacentHTML("beforeend", '<span>C\'est long…</span><a class="oap-b" href="' + esc(lien) + '" target="_blank" rel="noopener">' + svg(P.drive) + "Ouvrir dans Drive</a>");
      }, 8000);
      Promise.resolve().then(function () { return e.lire ? e.lire() : Promise.reject(new Error("Pas de fichier.")); }).then(function (r) {
        if (courant !== c || mien !== c.tour) return;
        clearTimeout(lent);
        if (!r || r.tropLourd || !r.blob) return message("Fichier très lourd", "Ce fichier s'ouvre dans Drive.", lien);
        var type = String(r.type || r.blob.type || "");
        if (!type && /\.pdf$/i.test(r.nom || e.nom || "")) type = "application/pdf";
        c.fichier = { blob: r.blob, type: type, nom: r.nom || e.nom || "fichier" };
        if (r.ici) racine.querySelector(".oap-nom span").innerHTML = esc(e.sousTitre || "") + (e.sousTitre ? " · " : "") + '<span class="oap-ici">' + svg(P.ici) + "Sur cet appareil</span>";
        Array.prototype.forEach.call(racine.querySelectorAll('.oap-haut [data-oap^="action"], .oap-haut [data-oap="telecharger"], .oap-haut [data-oap="partager"]'), function (b) { b.disabled = false; });
        q("partager").hidden = !peutPartager(c.fichier);
        var m = racine.querySelector(".oap-message"); if (m) m.remove();
        if (/pdf/i.test(type)) return vuePdf(c, mien, defile, pastille, r.blob).catch(function (x) { if (courant === c && mien === c.tour) message("Ce PDF ne peut pas être affiché ici", String((x && x.message) || x).slice(0, 160), lien); });
        if (/^image\//i.test(type)) return vueImage(c, mien, defile, pastille, r.blob, function () { message("Image illisible", "Télécharge-la ou ouvre-la dans Drive.", lien); });
        message("Pas d'aperçu pour ce type de fichier", (r.nom || e.nom || "") + " : télécharge-le" + (lien ? " ou ouvre-le dans Drive." : "."), lien);
      }, function (x) { if (courant === c && mien === c.tour) { clearTimeout(lent); message("Aperçu impossible", String((x && x.message) || x || "").slice(0, 200), lien); } });
    }
    function aller(d) { var n = c.index + d; if (n >= 0 && n < liste.length) montrer(n); }
    c.touche = function (ev) {
      if (courant !== c) return;
      if (ev.key === "Escape") { ev.stopPropagation(); ev.preventDefault(); if (!menu.hidden) fermerMenu(); else fermer(); return; }
      if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
      if (ev.key === "ArrowLeft" && liste.length > 1) { ev.preventDefault(); aller(-1); }
      else if (ev.key === "ArrowRight" && liste.length > 1) { ev.preventDefault(); aller(1); }
      else if ((ev.key === "+" || ev.key === "=") && c.vue) { ev.preventDefault(); c.vue.plus(); }
      else if (ev.key === "-" && c.vue) { ev.preventDefault(); c.vue.moins(); }
      else if (ev.key === "0" && c.vue) { ev.preventDefault(); c.vue.ajuster(); }
    };
    c.taille = function () { if (c.vue && c.vue.redimensionner) c.vue.redimensionner(); };
    document.addEventListener("keydown", c.touche, true);
    window.addEventListener("resize", c.taille);
    racine.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-oap]");
      if (!b) { if (!menu.hidden && !ev.target.closest(".oap-menu")) fermerMenu(); return; }
      var a = b.getAttribute("data-oap");
      if (a !== "menu" && !menu.hidden) fermerMenu();
      if (a === "fermer") fermer();
      else if (a === "menu") { if (menu.hidden) ouvrirMenu(); else fermerMenu(); }
      else if (a === "precedent") aller(-1);
      else if (a === "suivant") aller(1);
      else if (a === "telecharger") telecharger(c.fichier);
      else if (a === "partager" && c.fichier) partager(c.fichier, liste[c.index].nom).then(function (ok) { if (!ok) telecharger(c.fichier); });
      else if (a === "drive") { var l = q("drive").dataset.lien; if (l) window.open(l, "_blank", "noopener"); }
      else if (a === "imprimer" && c.fichier) imprimer(c.fichier);
      else if (/^action\d+$/.test(a)) { var ac = actions[Number(a.slice(6))]; if (ac && c.fichier) ac.faire(liste[c.index], c.fichier); }
      else if (c.vue && c.vue[a]) c.vue[a]();
    });
    // Balayage au doigt d'un fichier à l'autre (seulement quand le document n'est pas agrandi : sinon le doigt le déplace).
    var depart = null;
    defile.addEventListener("touchstart", function (ev) { depart = ev.touches.length === 1 && liste.length > 1 && defile.scrollWidth <= defile.clientWidth + 2 ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: Date.now() } : null; }, { passive: true });
    defile.addEventListener("touchend", function (ev) {
      if (!depart || !ev.changedTouches.length) return;
      var dx = ev.changedTouches[0].clientX - depart.x, dy = ev.changedTouches[0].clientY - depart.y, dt = Date.now() - depart.t; depart = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2 && dt < 600) aller(dx < 0 ? 1 : -1);
    }, { passive: true });
    try { q("fermer").focus(); } catch (e) {}
    montrer(c.index);
    return c;
  }

  function imprimer(f) {
    try {
      var u = URL.createObjectURL(f.blob), cadre = document.createElement("iframe");
      cadre.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; cadre.src = u;
      cadre.onload = function () { try { cadre.contentWindow.focus(); cadre.contentWindow.print(); } catch (e) { window.open(u, "_blank", "noopener"); } setTimeout(function () { cadre.remove(); URL.revokeObjectURL(u); }, 60000); };
      document.body.appendChild(cadre);
    } catch (e) {}
  }

  // Zoom commun aux PDF et aux images. z = 0 : ajusté à l'écran ; sinon un facteur (1 = taille réelle), de 10 % à 800 %.
  // appliquer(direct) : direct = vrai pendant un geste (on ne change que les tailles), faux quand il est fini (on redessine net).
  function zoomable(c, defile, pastille, ajuste, appliquer) {
    var vue = { z: 0, rotation: 0 }, lib = pastille.querySelector(".oap-zoom");
    function actuel() { return vue.z || ajuste(); }
    function dire() { lib.textContent = vue.z ? Math.round(vue.z * 100) + " %" : "Ajusté"; }
    // Le point (x, y) de la fenêtre reste sous le doigt ou le curseur pendant le zoom.
    function regler(n, x, y, direct) {
      var avant = actuel(), r = defile.getBoundingClientRect();
      if (x == null) { x = r.left + r.width / 2; y = r.top + r.height / 2; }
      var px = defile.scrollLeft + x - r.left, py = defile.scrollTop + y - r.top;
      vue.z = n ? Math.max(0.1, Math.min(8, n)) : 0;
      if (vue.z && Math.abs(vue.z - ajuste()) < 0.004) vue.z = 0;
      dire(); appliquer(!!direct);
      var k = actuel() / avant;
      defile.scrollLeft = px * k - (x - r.left); defile.scrollTop = py * k - (y - r.top);
    }
    var PALIERS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
    vue.plus = function () { var a = actuel(), n = PALIERS.filter(function (p) { return p > a * 1.02; })[0]; regler(n || 8); };
    vue.moins = function () { var a = actuel(), l = PALIERS.filter(function (p) { return p < a * 0.98; }); regler(l.length ? l[l.length - 1] : 0.1); };
    vue.ajuster = function () { regler(0); };
    vue.cent = function () { regler(vue.z ? 0 : 1); };
    vue.pivoter = function () { vue.rotation = (vue.rotation + 90) % 360; if (vue.tourne) vue.tourne(); appliquer(false); };
    vue.redimensionner = function () { if (!vue.z) appliquer(false); };
    vue.actuel = actuel; vue.regler = regler;
    // ⌘/Ctrl + molette, ou pincer sur le pavé tactile.
    function molette(e) {
      if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault();
      var d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      regler(actuel() * Math.exp(-Math.max(-60, Math.min(60, d)) * 0.01), e.clientX, e.clientY, true); fini();
    }
    var minuterie = 0;
    function fini() { clearTimeout(minuterie); minuterie = setTimeout(function () { appliquer(false); }, 180); }
    // Pincer à deux doigts ; toucher deux fois : agrandir à cet endroit, puis revenir.
    var pince = null, dernier = 0;
    function ecartT(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
    function debut(e) { if (e.touches.length === 2) { pince = { d: ecartT(e.touches), z: actuel() }; e.preventDefault(); } }
    function bouge(e) {
      if (!pince || e.touches.length !== 2) return; e.preventDefault();
      regler(pince.z * ecartT(e.touches) / (pince.d || 1), (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2, true);
    }
    function fin(e) {
      if (pince && e.touches.length < 2) { pince = null; fini(); return; }
      if (e.touches.length || !e.changedTouches.length) return;
      var t = Date.now(), p = e.changedTouches[0];
      if (t - dernier < 300) { dernier = 0; regler(vue.z ? 0 : Math.max(1, ajuste() * 2.2), p.clientX, p.clientY); }
      else dernier = t;
    }
    function double(e) { if (e.target.closest && e.target.closest(".oap-texte span")) return; regler(vue.z ? 0 : Math.max(1, ajuste() * 2.2), e.clientX, e.clientY); }
    defile.addEventListener("wheel", molette, { passive: false });
    defile.addEventListener("touchstart", debut, { passive: false });
    defile.addEventListener("touchmove", bouge, { passive: false });
    defile.addEventListener("touchend", fin, { passive: true });
    defile.addEventListener("dblclick", double);
    vue.finir = function () {
      clearTimeout(minuterie);
      defile.removeEventListener("wheel", molette); defile.removeEventListener("touchstart", debut); defile.removeEventListener("touchmove", bouge); defile.removeEventListener("touchend", fin); defile.removeEventListener("dblclick", double);
      if (vue.liberer) vue.liberer();
    };
    pastille.hidden = false; dire();
    c.vue = vue;
    return vue;
  }

  function vueImage(c, mien, defile, pastille, blob, rate) {
    var url = URL.createObjectURL(blob);
    defile.innerHTML = '<div class="oap-pages"><div class="oap-page image"><img alt=""></div></div>';
    var boite = defile.querySelector(".oap-page"), img = boite.querySelector("img"), vue = null;
    pastille.querySelector(".oap-num").textContent = "";
    function cote() { var t = vue && vue.rotation % 180 !== 0; return { l: (t ? img.naturalHeight : img.naturalWidth) || 1, h: (t ? img.naturalWidth : img.naturalHeight) || 1 }; }
    function ajuste() { var k = cote(); return Math.min(1, Math.max(0.02, (defile.clientWidth - 24) / k.l), Math.max(0.02, (defile.clientHeight - 120) / k.h)); }
    function appliquer() {
      if (!img.naturalWidth) return;
      var k = cote(), e = vue.actuel();
      boite.style.width = Math.round(k.l * e) + "px"; boite.style.height = Math.round(k.h * e) + "px";
      // l'image garde ses proportions d'origine et tourne autour du centre de la boîte
      var w = img.naturalWidth * e, h = img.naturalHeight * e;
      img.style.width = w + "px"; img.style.height = h + "px"; img.style.left = (k.l * e - w) / 2 + "px"; img.style.top = (k.h * e - h) / 2 + "px";
      img.style.transform = vue.rotation ? "rotate(" + vue.rotation + "deg)" : "";
    }
    vue = zoomable(c, defile, pastille, ajuste, appliquer);
    vue.liberer = function () { try { URL.revokeObjectURL(url); } catch (e) {} };
    img.onload = function () { if (courant === c && mien === c.tour) appliquer(); };
    img.onerror = function () { if (courant === c && mien === c.tour) rate(); };
    img.src = url;
  }

  function vuePdf(c, mien, defile, pastille, blob) {
    var racine = c.racine;
    return chargerPdfJs().then(function (lib) {
      return blob.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise.then(function (doc) { return { lib: lib, doc: doc }; }); });
    }).then(function (x) {
      if (courant !== c || mien !== c.tour) { try { x.doc.destroy(); } catch (e) {} return; }
      var lib = x.lib, doc = x.doc, max = Math.min(doc.numPages, 200), infos = [], vue = null, num = pastille.querySelector(".oap-num");
      defile.innerHTML = '<div class="oap-pages"></div>';
      var pages = defile.querySelector(".oap-pages"), boites = [], visibles = {}, observateur = null, tour = 0;
      // Tailles de toutes les pages d'abord (rapide), pour poser des cadres vides de la bonne taille ; le dessin vient ensuite.
      var lues = [];
      for (var i = 1; i <= max; i++) lues.push(doc.getPage(i));
      return Promise.all(lues).then(function (ps) {
        if (courant !== c || mien !== c.tour) return;
        function taille(i) { var v = ps[i].getViewport({ scale: 1, rotation: (ps[i].rotate + vue.rotation) % 360 }); return { l: v.width * 96 / 72, h: v.height * 96 / 72 }; }   // en pixels d'écran à 100 %
        function ajuste() { var t = infos[0] || { l: 800 }; return Math.max(0.05, Math.min(1.5, 1040 / t.l, (defile.clientWidth - (defile.clientWidth < 640 ? 12 : 48)) / t.l)); }
        function mesurer() { infos = ps.map(function (_, i) { return taille(i); }); }
        function dessiner(i) {
          var b = boites[i], e = vue.actuel(), dpr = Math.min(3, window.devicePixelRatio || 1), net = e * 96 / 72 * dpr, mienT = tour;
          if (!b || b.dataset.net === String(net) + "/" + vue.rotation || b.dataset.encours === String(net)) return;
          var rot = (ps[i].rotate + vue.rotation) % 360, vp = ps[i].getViewport({ scale: net, rotation: rot });
          if (vp.width * vp.height > 16e6) { var kk = Math.sqrt(16e6 / (vp.width * vp.height)); vp = ps[i].getViewport({ scale: net * kk, rotation: rot }); }
          var cv = document.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
          b.dataset.encours = String(net);
          ps[i].render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise.then(function () {
            delete b.dataset.encours;
            if (mienT !== tour || courant !== c || mien !== c.tour) return;
            var ancien = b.querySelector("canvas"); if (ancien) ancien.replaceWith(cv); else b.insertBefore(cv, b.firstChild);
            b.dataset.net = String(net) + "/" + vue.rotation;
            if (b.dataset.texte !== String(vue.rotation)) {   // couche de texte : une fois par page et par orientation ; elle suit le zoom toute seule
              b.dataset.texte = String(vue.rotation);
              var t = b.querySelector(".oap-texte"); if (t) t.remove();
              t = document.createElement("div"); t.className = "oap-texte textLayer"; b.appendChild(t);
              var v1 = ps[i].getViewport({ scale: 1, rotation: rot });
              t.style.setProperty("--scale-factor", String(vue.actuel() * 96 / 72));
              t.dataset.l = v1.width; t.dataset.h = v1.height;
              try { ps[i].getTextContent().then(function (tc) { if (mienT !== tour) return; var tache = lib.renderTextLayer({ textContentSource: tc, textContent: tc, container: t, viewport: ps[i].getViewport({ scale: vue.actuel() * 96 / 72, rotation: rot }) }); if (tache && tache.promise) tache.promise.catch(function () {}); }, function () {}); } catch (err) {}
            }
          }, function () { delete b.dataset.encours; });
        }
        function appliquer(direct) {
          var e = vue.actuel();
          boites.forEach(function (b, i) {
            b.style.width = Math.round(infos[i].l * e) + "px"; b.style.height = Math.round(infos[i].h * e) + "px";
            var t = b.querySelector(".oap-texte"); if (t) t.style.setProperty("--scale-factor", String(e * 96 / 72));
          });
          if (!direct) Object.keys(visibles).forEach(function (i) { dessiner(Number(i)); });
        }
        vue = zoomable(c, defile, pastille, ajuste, appliquer);
        vue.tourne = function () { tour++; mesurer(); boites.forEach(function (b) { delete b.dataset.net; delete b.dataset.encours; }); };
        mesurer();
        for (var j = 0; j < max; j++) { var b = document.createElement("div"); b.className = "oap-page"; b.dataset.page = j + 1; b.setAttribute("aria-label", "Page " + (j + 1)); pages.appendChild(b); boites.push(b); }
        if (doc.numPages > max) pages.insertAdjacentHTML("beforeend", '<p style="color:#a9a6b5;text-align:center">' + (doc.numPages - max) + " pages de plus : télécharge le fichier pour les voir.</p>");
        function page() {
          if (max < 2) { num.textContent = ""; return; }
          var milieu = defile.scrollTop + defile.clientHeight / 2, p = 1;
          for (var k = 0; k < boites.length; k++) if (boites[k].offsetTop <= milieu) p = k + 1;
          num.textContent = p + " / " + doc.numPages;
        }
        var surDefile = function () { page(); };
        defile.addEventListener("scroll", surDefile, { passive: true });
        if (global.IntersectionObserver) {
          observateur = new IntersectionObserver(function (l) {
            l.forEach(function (en) { var i = Number(en.target.dataset.page) - 1; if (en.isIntersecting) { visibles[i] = 1; dessiner(i); } else delete visibles[i]; });
          }, { root: defile, rootMargin: "600px 0px" });
          boites.forEach(function (b) { observateur.observe(b); });
        } else boites.forEach(function (_, i) { visibles[i] = 1; });
        vue.liberer = function () { tour++; defile.removeEventListener("scroll", surDefile); if (observateur) observateur.disconnect(); try { doc.destroy(); } catch (e) {} };
        appliquer(false); page();
        defile.scrollTop = 0;
        void racine;
      });
    });
  }

  global.OrigamiApercu = { version: VERSION, ouvrir: ouvrir, fermer: fermer, partager: partager, peutPartager: peutPartager, telecharger: telecharger };
})(typeof window !== "undefined" ? window : this);
