/*
 * Classer une pièce (30.11.2026, demande de Sévane) : une facture, un ticket ou un PDF reçu est LU puis la Compta propose ce que
 * c'est et un formulaire déjà rempli, que la personne vérifie avant d'enregistrer. Rien n'est jamais enregistré tout seul.
 * Tout se passe SUR L'APPAREIL : aucun envoi à un service, aucun droit Google.
 *
 *   OrigamiClasser.lire(source, { contexte: ctx, suivi: fn }).then(function (p) { ... });
 *     source : File / Blob (image ou PDF), ou le résultat du scanner { images: [Blob], infos?, fichier? }
 *   OrigamiClasser.classer({ texte, infos, qr }, ctx) : la même chose sans lecteur (sert aussi aux essais).
 *   OrigamiClasser.qrFacture(texteDuQr) : le contenu d'une QR-facture suisse (« SPC »), ou null.
 *
 * ctx (ce que la Compta sait, tout facultatif) :
 *   { noms: ["Compagnie Origami", "Sévane Gurunlian"],   // qui « nous » sommes (émetteurs des documents)
 *     ibans: ["CH12 3456…"],                             // nos comptes
 *     documents: [{ numero: "20261010", type: "Facture", client: "Ville de Genève", montant: 1400, statut: "Envoyée", cle: "…" }] }
 *
 * Proposition rendue :
 *   { type: "apayer" | "depense" | "origami" | "emise",   // facture reçue à payer · dépense déjà payée (ticket, justificatif)
 *                                                        // · document fait par la Compta (retrouvé par son numéro) · facture faite par nous ailleurs
 *     libelleType, categorie ("transport"…, ou ""), libelleCategorie, compte ("6640"… : début du numéro du compte comptable proposé),
 *     champs: { montant, devise, date, echeance, fournisseur, numero, iban, reference, message, tva },
 *     document (pour « origami » : l'entrée de ctx.documents retrouvée), certitude ("sure" | "probable" | "a-verifier"),
 *     raisons: [phrases courtes], source ("qr" | "pdf" | "lecture" | "rien"), texte }
 */
(function (global) {
  "use strict";
  if (global.OrigamiClasser) return;
  var VERSION = "2026-11-30.1";
  var ICI = (function () { try { var s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^\/]*$/, "") : ""; } catch (e) { return ""; } })();
  var JSQR = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
  var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";

  function sansAccents(s) { s = String(s == null ? "" : s); return s.normalize ? s.normalize("NFD").replace(/[̀-ͯ]/g, "") : s; }
  function bas(s) { return sansAccents(s).toLowerCase(); }
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function ibanNet(s) { return String(s || "").replace(/\s+/g, "").toUpperCase(); }
  function r2(x) { return Math.round(x * 100) / 100; }

  // ---------------------------------------------------------------- QR-facture suisse (norme SIX, « SPC » 0200)
  function qrFacture(texte) {
    var l = String(texte || "").replace(/\r/g, "").split("\n");
    if (l[0] !== "SPC" || !/^02\d\d$/.test(l[1] || "")) return null;
    var g = function (i) { return (l[i] || "").trim(); };
    var adresse = function (i) {   // type S (structurée) ou K (combinée)
      var t = g(i), nom = g(i + 1);
      if (!nom) return null;
      return t === "K" ? { nom: nom, rue: g(i + 2), lieu: g(i + 3), pays: g(i + 6) }
        : { nom: nom, rue: (g(i + 2) + " " + g(i + 3)).trim(), lieu: (g(i + 4) + " " + g(i + 5)).trim(), pays: g(i + 6) };
    };
    var montant = g(18) ? Number(g(18)) : null;
    var q = { iban: ibanNet(g(3)), creancier: adresse(4), montant: isFinite(montant) && montant > 0 ? r2(montant) : null, devise: g(19) || "CHF",
      debiteur: adresse(20), typeReference: g(27), reference: g(28), message: g(29), infoFacture: g(31) };
    if (!/^(CH|LI)\d{2}[0-9A-Z]{17}$/.test(q.iban)) return null;
    // Infos de facture structurées (« //S1/10/numéro/11/date… ») : numéro (10) et date (11, AAMMJJ)
    var m = /\/10\/([^\/]+)/.exec(q.infoFacture); if (m) q.numero = m[1];
    m = /\/11\/(\d{2})(\d{2})(\d{2})/.exec(q.infoFacture); if (m) q.dateFacture = "20" + m[1] + "-" + m[2] + "-" + m[3];
    return q;
  }

  // ---------------------------------------------------------------- Ce qu'on reconnaît dans le texte
  var CATEGORIES = [
    { id: "transport", lib: "Transport", compte: "6640", mots: /\b(cff|sbb|ffs|tpg|tpn|tl lausanne|trainline|sncf|ouigo|lyria|tgv|ter|billet|train|bus|tram|taxi|uber|bolt|parking|essence|carburant|diesel|benzin|shell|avia|migrol|tamoil|socar|peage|vignette|mobility|easyjet|flixbus|blablacar|publibike|donkey|lime|voyage|trajet|aller[- ]retour)\b/ },
    { id: "hebergement", lib: "Hébergement", compte: "6640", mots: /\b(hotel|airbnb|booking\.com|auberge|hostel|gite|nuitee|nuitees|chambre d.hote|logement)\b/ },
    { id: "nourriture", lib: "Nourriture", compte: "6000", mots: /\b(restaurant|resto|cafe|bar|boulangerie|patisserie|pizzeria|brasserie|migros|coop|denner|lidl|aldi|manor|spar|volg|carrefour|auchan|leclerc|intermarche|monoprix|mcdonald|burger|kebab|sushi|traiteur|repas|menu|boissons|epicerie)\b/ },
    { id: "materiel", lib: "Matériel", compte: "4000", mots: /\b(jumbo|hornbach|bauhaus|do it|landi|obi|ikea|decathlon|galaxus|digitec|amazon|fnac|interdiscount|media ?markt|brico|bricolage|quincaillerie|materiel|outillage|tissu|mercerie|costume|accessoires|piles|ampoule)\b/ },
    { id: "communication", lib: "Communication et envois", compte: "6000", mots: /\b(swisscom|salt|sunrise|imprimerie|impression|flyers?|affiches?|vistaprint|wir machen druck|la poste|affranchissement|timbres|colis|envoi)\b/ },
    { id: "assurance", lib: "Assurance", compte: "5700", mots: /\b(assurance|assurances|generali|axa|mobiliere|zurich|helvetia|allianz|baloise|vaudoise|suva|police n)\b/ },
    { id: "prestation", lib: "Prestation, cachet", compte: "4400", mots: /\b(honoraires?|cachet|prestation|intervention|regie|technicien|artiste|animation|representation|spectacle)\b/ }
  ];
  var MOTS_A_PAYER = /\b(iban|echeance|payable|a payer (dans|avant|jusqu)|delai de paiement|conditions de paiement|bulletin de versement|qr-facture|section paiement|recepisse|zahlbar|rechnung|due date|payment terms|montant du)\b/;
  var MOTS_PAYE = /\b(ticket|quittance|merci de votre visite|merci pour votre achat|twint|visa|mastercard|maestro|postfinance card|carte bancaire|cb|especes|cash|rendu|monnaie rendue|paye le|payee?|paid|recu)\b/;
  var MOTS_FACTURE = /\b(facture|invoice|rechnung|factura|note d.honoraires)\b/;

  function echeanceDe(t, dateDoc) {
    var b = bas(t), m;
    if ((m = /(echeance|payable (jusqu.au|avant le|au)|a payer avant le|zahlbar bis|due date)[^\d]{0,12}(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/.exec(b))) {
      var a = +m[5]; if (a < 100) a += 2000;
      return a + "-" + ("0" + m[4]).slice(-2) + "-" + ("0" + m[3]).slice(-2);
    }
    if ((m = /(payable|a payer|zahlbar|delai de paiement)[^\d]{0,20}(\d{1,3})\s*(jours|j\.|tage|days)/.exec(b))) {
      var d = dateDoc ? new Date(dateDoc + "T12:00:00") : new Date(); d.setDate(d.getDate() + Number(m[2])); return iso(d);
    }
    return "";
  }
  function numeroDe(t) {
    var m = /\b(?:facture|invoice|rechnung|factura|devis|re[cç]u|note)\s*(?:n[°o.]*|nr\.?|no\.?|#)?\s*:?\s*([A-Z0-9][A-Z0-9\/._-]{2,24})/i.exec(t);
    return m ? m[1].replace(/[.,;]+$/, "") : "";
  }
  function ibanDe(t) {
    var m = /\b(CH|LI)\s?(\d{2})((?:\s?[0-9A-Z]){17})\b/.exec(String(t || "").toUpperCase());
    return m ? ibanNet(m[0]) : "";
  }
  function contient(texte, noms) {
    var b = " " + bas(texte).replace(/\s+/g, " ") + " ";
    return (noms || []).some(function (n) { n = bas(n).trim(); return n.length >= 4 && b.indexOf(n) >= 0; });
  }
  function enTete(texte, n) { return String(texte || "").split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, n || 8).join("\n"); }

  // ---------------------------------------------------------------- Le classement
  function classer(entree, ctx) {
    entree = entree || {}; ctx = ctx || {};
    var texte = String(entree.texte || (entree.infos && entree.infos.texte) || ""), infos = entree.infos || {}, qr = entree.qr || null;
    if (!infos.texte && texte && global.OrigamiLecture) infos = global.OrigamiLecture.analyser(texte);
    var b = bas(texte), raisons = [], nosIbans = (ctx.ibans || []).map(ibanNet);
    var champs = { montant: infos.montant != null ? infos.montant : null, devise: infos.devise || "", date: infos.date || "", echeance: "", fournisseur: infos.fournisseur || "",
      numero: "", iban: "", reference: "", message: "", tva: infos.tva || [] };
    var p = { type: "depense", categorie: "", champs: champs, document: null, certitude: "a-verifier", raisons: raisons,
      source: entree.source || (qr ? "qr" : texte ? "lecture" : "rien"), texte: texte };

    // 1. Un document de la Compta, retrouvé par son numéro (« Facture N°20261010 »)
    var docs = ctx.documents || [], trouve = null;
    if (docs.length) {
      var nums = (texte.match(/\b20\d{6}\b/g) || []).concat(qr && qr.numero ? [qr.numero] : []);
      nums.some(function (n) { trouve = docs.filter(function (d) { return String(d.numero) === n; })[0] || null; return !!trouve; });
    }
    var creancierNous = qr && (nosIbans.indexOf(qr.iban) >= 0 || (qr.creancier && contient(qr.creancier.nom, ctx.noms)));
    var ibanTexte = ibanDe(texte), ibanNous = ibanTexte && nosIbans.indexOf(ibanTexte) >= 0;
    if (trouve && (creancierNous || ibanNous || contient(enTete(texte, 10), ctx.noms) || /\b(facture|devis)\s*n/i.test(texte))) {
      p.type = "origami"; p.document = trouve; p.certitude = "sure";
      raisons.push((trouve.type || "Document") + " N°" + trouve.numero + " de la Compta" + (trouve.client ? " (" + trouve.client + ")" : ""));
      champs.numero = String(trouve.numero); if (trouve.montant != null && champs.montant == null) champs.montant = trouve.montant;
      if (trouve.client) champs.fournisseur = trouve.client;
    } else if (creancierNous || ibanNous) {
      // 2. Une facture faite par nous, hors de la Compta (le paiement vient vers notre compte)
      p.type = "emise"; p.certitude = qr ? "sure" : "probable";
      raisons.push(qr ? "QR-facture vers ton compte " + (qr.iban || "") : "ton IBAN est sur le document");
      if (qr && qr.debiteur) champs.fournisseur = qr.debiteur.nom;
    } else if (qr) {
      // 3. Une QR-facture d'un autre : facture à payer, chiffres exacts
      p.type = "apayer"; p.certitude = "sure"; raisons.push("QR-facture suisse lue");
    } else if (MOTS_A_PAYER.test(b) && !/\b(paye|payee|paid|merci pour votre paiement)\b/.test(b)) {
      p.type = "apayer"; p.certitude = "probable"; raisons.push("mots d'une facture à payer (IBAN, échéance…)");
    } else if (MOTS_PAYE.test(b)) {
      p.type = "depense"; p.certitude = "probable"; raisons.push("ticket ou quittance déjà payés");
    } else if (MOTS_FACTURE.test(b)) {
      p.type = "apayer"; p.certitude = "a-verifier"; raisons.push("« facture » sans trace de paiement");
    } else if (texte) {
      raisons.push("rien de sûr : à vérifier");
    }

    // Champs de la QR-facture : ils passent devant la lecture du texte
    if (qr) {
      if (qr.montant != null) champs.montant = qr.montant;
      champs.devise = qr.devise || champs.devise; champs.iban = qr.iban;
      champs.reference = qr.reference || ""; champs.message = qr.message || "";
      if (p.type === "apayer" && qr.creancier) champs.fournisseur = qr.creancier.nom;
      if (qr.numero) champs.numero = champs.numero || qr.numero;
      if (qr.dateFacture && !champs.date) champs.date = qr.dateFacture;
    } else if (ibanTexte && p.type === "apayer") champs.iban = ibanTexte;
    if (!champs.numero && p.type !== "depense") champs.numero = numeroDe(texte);
    if (p.type === "apayer") champs.echeance = echeanceDe(texte, champs.date);
    if (champs.montant == null && texte) raisons.push("montant non trouvé");

    // Catégorie (dépense ou facture reçue) : d'abord le fournisseur, puis tout le texte
    if (p.type === "depense" || p.type === "apayer") {
      var cherche = [bas(champs.fournisseur), b];
      for (var k = 0; k < cherche.length && !p.categorie; k++) {
        for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].mots.test(cherche[k])) { p.categorie = CATEGORIES[i].id; p.libelleCategorie = CATEGORIES[i].lib; p.compte = CATEGORIES[i].compte; break; }
      }
      if (p.categorie) raisons.push("catégorie : " + p.libelleCategorie);
    }
    p.libelleType = { apayer: "Facture à payer", depense: "Dépense payée", origami: "Document de la Compta", emise: "Facture faite par toi, à classer" }[p.type];
    return p;
  }

  // ---------------------------------------------------------------- Lecteurs (chargés au premier usage)
  var charges = {};
  function script(src) {
    if (charges[src]) return charges[src];
    charges[src] = new Promise(function (ok, ko) { var s = document.createElement("script"); s.src = src; s.async = true; s.onload = ok; s.onerror = function () { delete charges[src]; ko(new Error("Lecteur indisponible (connexion ?)")); }; document.head.appendChild(s); });
    return charges[src];
  }
  function lecture() { return global.OrigamiLecture ? Promise.resolve(global.OrigamiLecture) : script(ICI + "lecture.js").then(function () { return global.OrigamiLecture; }); }
  function imageDe(src) {   // Blob, canvas ou image → canvas d'au plus 1800 px
    if (src && src.getContext) return Promise.resolve(src);
    return new Promise(function (ok, ko) {
      var url = src instanceof Blob ? URL.createObjectURL(src) : null, img = url ? new Image() : src;
      var fini = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, f = Math.min(1, 1800 / Math.max(w, h));
        var c = document.createElement("canvas"); c.width = Math.round(w * f); c.height = Math.round(h * f);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); if (url) URL.revokeObjectURL(url); ok(c);
      };
      if (!url) return img.complete ? fini() : (img.onload = fini);
      img.onload = fini; img.onerror = function () { URL.revokeObjectURL(url); ko(new Error("Image illisible")); }; img.src = url;
    });
  }
  // Cherche un QR-code dans les images (la QR-facture d'abord) ; BarcodeDetector si l'appareil l'a, sinon jsQR.
  function lireQR(images) {
    var l = (Array.isArray(images) ? images : [images]).filter(Boolean).slice(0, 4), trouves = [];
    var detect = null;
    try { if (global.BarcodeDetector) detect = new global.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { detect = null; }
    function parJsQR(c) {
      return script(JSQR).then(function () {
        var ctx = c.getContext("2d"), essais = [[0, 0, c.width, c.height], [0, Math.round(c.height * 0.55), c.width, Math.round(c.height * 0.45)]];
        for (var i = 0; i < essais.length; i++) {
          var e = essais[i], d = ctx.getImageData(e[0], e[1], e[2], e[3]), r = global.jsQR(d.data, d.width, d.height, { inversionAttempts: "attemptBoth" });
          if (r && r.data) return [r.data];
        }
        return [];
      });
    }
    return l.reduce(function (p, src) {
      return p.then(function () {
        if (trouves.some(function (t) { return /^SPC\n/.test(t); })) return;
        return imageDe(src).then(function (c) {
          var essai = detect ? detect.detect(c).then(function (r) { return (r || []).map(function (x) { return x.rawValue; }); }) : Promise.resolve([]);
          return essai.catch(function () { return []; }).then(function (v) { return v.length ? v : parJsQR(c); }).then(function (v) { trouves = trouves.concat(v || []); });
        }).catch(function () {});
      });
    }, Promise.resolve()).then(function () {
      var spc = trouves.filter(function (t) { return /^SPC\r?\n/.test(t); })[0];
      return spc ? spc.replace(/\r/g, "") : null;
    });
  }
  // PDF : son texte (exact, sans lecture d'image) et ses deux premières pages en image (pour la QR-facture, ou la lecture si c'est un scan)
  var pdfAttente = null;
  function pdfjs() {
    if (global.pdfjsLib && global.pdfjsLib.GlobalWorkerOptions && global.pdfjsLib.GlobalWorkerOptions.workerSrc) return Promise.resolve(global.pdfjsLib);
    if (pdfAttente) return pdfAttente;
    pdfAttente = script(PDFJS + "pdf.min.js").then(function () {
      var lib = global.pdfjsLib;
      return fetch(PDFJS + "pdf.worker.min.js").then(function (r) { return r.text(); }).then(function (code) {
        lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      }).catch(function () { lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js"; }).then(function () { return lib; });
    });
    pdfAttente.catch(function () { pdfAttente = null; });
    return pdfAttente;
  }
  function lirePdf(blob) {
    return pdfjs().then(function (lib) { return blob.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; }); }).then(function (doc) {
      var n = Math.min(doc.numPages, 2), textes = [], images = [];
      var suite = Promise.resolve();
      for (var i = 1; i <= n; i++) (function (k) {
        suite = suite.then(function () { return doc.getPage(k); }).then(function (page) {
          return page.getTextContent().then(function (tc) {
            // une ligne par hauteur (y), dans l'ordre de lecture
            var lignes = {}, ys = [];
            tc.items.forEach(function (it) { var y = Math.round(it.transform[5] / 3); if (!lignes[y]) { lignes[y] = []; ys.push(y); } lignes[y].push({ x: it.transform[4], s: it.str }); });
            ys.sort(function (a, b) { return b - a; });
            textes.push(ys.map(function (y) { return lignes[y].sort(function (a, b) { return a.x - b.x; }).map(function (o) { return o.s; }).join(" ").replace(/\s+/g, " ").trim(); }).filter(String).join("\n"));
            var vp = page.getViewport({ scale: 1 }), f = Math.min(2.5, 1800 / Math.max(vp.width, vp.height)), v2 = page.getViewport({ scale: f });
            var c = document.createElement("canvas"); c.width = Math.round(v2.width); c.height = Math.round(v2.height);
            var cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
            return page.render({ canvasContext: cx, viewport: v2 }).promise.then(function () { images.push(c); });
          });
        });
      })(i);
      return suite.then(function () { return { texte: textes.join("\n"), images: images }; });
    });
  }

  // ---------------------------------------------------------------- Tout en un
  function lire(source, options) {
    options = options || {};
    var suivi = typeof options.suivi === "function" ? options.suivi : function () {};
    var estPdf = source instanceof Blob && (/pdf/i.test(source.type) || /\.pdf$/i.test(source.name || ""));
    var images = source && source.images ? source.images : source instanceof Blob && !estPdf ? [source] : [];
    var infosDonnees = source && source.infos ? source.infos : null;
    var etape = estPdf ? (suivi("Lecture du PDF…"), lirePdf(source)) : Promise.resolve({ texte: "", images: images });
    return etape.then(function (d) {
      var texteExact = (d.texte || "").replace(/\s+/g, " ").trim().length > 40 ? d.texte : "";
      suivi("Recherche d'une QR-facture…");
      return lireQR(d.images).catch(function () { return null; }).then(function (brut) {
        var qr = brut ? qrFacture(brut) : null;
        if (texteExact) return lecture().then(function (L) { return { texte: texteExact, infos: L.analyser(texteExact), qr: qr, source: "pdf" }; }, function () { return { texte: texteExact, qr: qr, source: "pdf" }; });
        if (infosDonnees) return { texte: infosDonnees.texte || "", infos: infosDonnees, qr: qr, source: "lecture" };
        if (!d.images.length || options.lireTexte === false) return { texte: "", qr: qr, source: qr ? "qr" : "rien" };
        suivi("Lecture du texte…");
        return lecture().then(function (L) { return L.lire(d.images, { suivi: function (q, x) { suivi((/recogni/.test(q) ? "Lecture du texte… " : "Préparation du lecteur (une seule fois)… ") + Math.round(x * 100) + " %"); } }); })
          .then(function (infos) { return { texte: infos.texte, infos: infos, qr: qr, source: "lecture" }; }, function (e) { return { texte: "", qr: qr, source: qr ? "qr" : "rien", souci: e && e.message }; });
      });
    }).then(function (e) {
      var p = classer(e, options.contexte);
      if (e.qr) p.source = e.source === "pdf" ? "pdf" : "qr";
      if (e.souci) p.souci = e.souci;
      return p;
    });
  }

  global.OrigamiClasser = { version: VERSION, lire: lire, classer: classer, qrFacture: qrFacture, lireQR: lireQR, lirePdf: lirePdf,
    categories: CATEGORIES.map(function (c) { return { id: c.id, lib: c.lib, compte: c.compte }; }),
    _interne: { echeanceDe: echeanceDe, numeroDe: numeroDe, ibanDe: ibanDe } };
})(typeof window !== "undefined" ? window : this);
