/*
 * Lecture d'un justificatif (28.11.2026) : le texte d'un ticket ou d'une facture scannés est lu SUR L'APPAREIL (Tesseract.js,
 * reconnaissance de caractères dans le navigateur), puis on en tire le montant, la devise, la date, le fournisseur et la TVA.
 * Aucun envoi à un service, aucun droit Google. Le premier usage télécharge le lecteur et les langues (environ 6 Mo, gardés ensuite
 * par le navigateur). Pièce commune : utilisée par le scanner (scanner.js, case « Lire les informations ») de Tickets, et à reprendre
 * telle quelle par Frais et la Compta.
 *
 *   OrigamiLecture.lire(images).then(function (infos) {   // images : [Blob | HTMLCanvasElement | HTMLImageElement]
 *     infos.montant      // nombre (ex. 116.05) ou null
 *     infos.montantPar   // "total", "paiement", "plus-grand" ou "" : d'où vient le montant (autre que « total » = à vérifier)
 *     infos.devise       // "CHF", "EUR"… ou ""
 *     infos.date         // "AAAA-MM-JJ" ou ""
 *     infos.fournisseur  // texte ou ""
 *     infos.tva          // [{ taux: 8.1, montant: 2.43 }] (peut être vide)
 *     infos.texte        // le texte lu (sans les mots que le lecteur juge très douteux)
 *     infos.confiance    // 0 à 100 : la confiance du lecteur pour cette photo (null pour un texte donné tel quel)
 *     infos.illisible    // true si la confiance est sous 45 : photo trop sombre ou floue, tous les champs ci-dessus sont alors vides
 *   });
 *   OrigamiLecture.analyser(texte) : la même chose à partir d'un texte (sans lecteur ; sert aussi aux essais).
 * Ce qui est lu n'est qu'une proposition : l'appli préremplit les champs et la personne vérifie avant d'enregistrer.
 */
(function (global) {
  "use strict";
  var VERSION = "2026-12-01.1";
  // Une copie plus ancienne déjà posée dans la page (collée dans une appli) laisse la place à celle-ci ; jamais l'inverse.
  if (global.OrigamiLecture && !(String(global.OrigamiLecture.version || "") < VERSION)) return;
  var TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/";
  var CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1";
  var LANGUES = "fra+spa";   // tickets suisses, français, espagnols ; l'espagnol lit aussi bien le catalan et l'anglais des tickets

  // ---- Analyse du texte ----
  var MOIS = { jan: 1, janv: 1, janvier: 1, ene: 1, enero: 1, fev: 2, fevr: 2, fevrier: 2, feb: 2, febrero: 2, mars: 3, mar: 3, marzo: 3, avr: 4, avril: 4, abr: 4, abril: 4, apr: 4,
    mai: 5, may: 5, mayo: 5, juin: 6, jun: 6, junio: 6, juil: 7, juillet: 7, jul: 7, julio: 7, aout: 8, ago: 8, agosto: 8, aug: 8, sep: 9, sept: 9, septembre: 9, septiembre: 9,
    oct: 10, octobre: 10, octubre: 10, nov: 11, novembre: 11, noviembre: 11, dec: 12, decembre: 12, dic: 12, diciembre: 12 };
  function sansAccents(s) { return String(s || "").normalize ? String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "") : String(s || ""); }
  // Un montant écrit 1'234.50, 1 234,50, 1.234,50, 12,5 ou 12.50
  // 01.12.2026 : jamais un morceau de date (« 01.01.2027 » donnait 1.01) : pas de « .chiffre », « /chiffre » ni « -chiffre » juste après.
  var RE_MONTANT = /(^|[^\d.,'\/])(\d{1,3}(?:[ '’.]\d{3})+|\d+)([.,])(\d{2})(?!\d|[.,\/-]\d)/g;
  function montantsDe(ligne) {
    var l = [], m;
    RE_MONTANT.lastIndex = 0;
    while ((m = RE_MONTANT.exec(ligne))) {
      var entier = m[2].replace(/[ '’.]/g, ""), v = Number(entier + "." + m[4]);
      if (isFinite(v)) l.push(v);
    }
    return l;
  }
  function deviseDe(t) {
    var s = " " + t.toUpperCase() + " ";
    // le sigle seul, jamais au milieu d'un mot (« En notre FAVEUR » n'est pas des euros) ; collé à un chiffre : accepté
    if (/(^|[^A-Z])CHF(?![A-Z])|\bSFR\b|\bFR\.?\s?\d|\d\s?FR\.?\b/.test(s)) return "CHF";
    if (/(^|[^A-Z])EUR(OS?)?(?![A-Z])|€/.test(s)) return "EUR";
    if (/(^|[^A-Z])GBP(?![A-Z])|£/.test(s)) return "GBP";
    if (/(^|[^A-Z])USD(?![A-Z])|US\$/.test(s)) return "USD";
    if (/\$/.test(s)) return "USD";
    return "";
  }
  // 01.12.2026 : mots FORTS (le total lui-même) et mots FAIBLES (le moyen de paiement, qui porte souvent le total sur un ticket).
  // Un mot faible ne passe jamais devant un mot fort : « … ou de paiement au guichet » ne remplace plus la ligne « Total ».
  var TOTAL_FORT = /(total\s*(ttc|a\s*payer|a\s*pagar|general|eur|chf|€)?|a\s*payer|net\s*a\s*payer|montant\s*(du|total|paye)?|importe(\s*total)?|total\s*factura|summe|betrag|zu\s*zahlen|gesamt|to\s*pay|amount\s*due|grand\s*total)/;
  var TOTAL_FAIBLE = /(tarjeta|carte\s*bancaire|paiement|pago)/;
  // « Monnaie  Montant » est l'en-tête du bulletin QR suisse (le montant est dessous) : ce n'est pas la monnaie rendue.
  var PAS_TOTAL = /(sous[\s-]*total|subtotal|sub\s*total|tva|t\.v\.a|iva|mwst|vat|rendu|cambio|change|monnaie(?!\s+montant)|remise|descuento|base\s*imp|ht\b|pourboire|propina)/;
  var TAXE = /(tva|t\.v\.a|iva|i\.v\.a|mwst|vat|tps)/;
  function dateDe(lignes) {
    var annee = new Date().getFullYear(), meilleure = "";
    function ok(j, mo, a) {
      if (a < 100) a += 2000;
      if (!(a >= 2000 && a <= annee + 1 && mo >= 1 && mo <= 12 && j >= 1 && j <= 31)) return "";
      var d = new Date(a, mo - 1, j);
      if (d.getMonth() !== mo - 1 || d.getTime() > Date.now() + 2 * 864e5) return "";
      return a + "-" + ("0" + mo).slice(-2) + "-" + ("0" + j).slice(-2);
    }
    for (var i = 0; i < lignes.length && !meilleure; i++) {
      var l = sansAccents(lignes[i]).toLowerCase(), m;
      if ((m = /(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(l))) meilleure = ok(+m[3], +m[2], +m[1]);
      if (!meilleure && (m = /(^|[^\d])(\d{1,2})\s?[.\/-]\s?(\d{1,2})\s?[.\/-]\s?(\d{4}|\d{2})(?!\d)/.exec(l))) meilleure = ok(+m[2], +m[3], +m[4]);
      if (!meilleure && (m = /(^|[^\d])(\d{1,2})\s*(?:de\s+)?([a-z]{3,9})\.?\s*(?:de\s+)?(\d{4})/.exec(l)) && MOIS[m[3]]) meilleure = ok(+m[2], MOIS[m[3]], +m[4]);
    }
    return meilleure;
  }
  // Un nom lu n'est proposé que s'il ressemble à un nom. Une lecture de logo donne souvent un mot du dictionnaire sans rapport
  // (« Error » pour le lion de Generali, 01.12.2026) ou des lettres éparses : mieux vaut un champ vide qu'un nom faux.
  var PAS_UN_NOM = /^(error|erreur|errores?|null|undefined|nan|object|true|false|none|page|scan|copie|copy|original|duplicata|document|image|photo)$/i;
  function nomPropre(ligne) {
    var l = String(ligne || "").replace(/[^\p{L}\p{N}&'’ .,-]/gu, " ").replace(/\s+/g, " ").trim(), mots = l.split(" ");
    // bruit au début et à la fin : lettres isolées, signes (« x Generali Assurances », « Generali Acacias-Carouge OT »)
    var petit = function (m) { return !m || /^[^\p{L}\p{N}]+$/u.test(m) || (m.replace(/[^\p{L}\p{N}]/gu, "").length <= 1 && m !== "&"); };
    while (mots.length && petit(mots[0])) mots.shift();
    while (mots.length && petit(mots[mots.length - 1])) mots.pop();
    return mots.join(" ");
  }
  function nomPlausible(nom) {
    var n = String(nom || "").trim(), mots = n.split(/\s+/).filter(String);
    if (!n || PAS_UN_NOM.test(sansAccents(n).replace(/[^a-zA-Z ]/g, "").trim())) return false;
    // au moins un vrai mot (3 lettres de suite), et pas une majorité de bouts d'une ou deux lettres
    if (!/\p{L}{3}/u.test(n)) return false;
    var bouts = mots.filter(function (m) { return m.replace(/[^\p{L}\p{N}]/gu, "").length <= 2 && !/^(sa|ag|de|du|la|le|et|&|y|el|sl|sà|co)$/i.test(m); }).length;
    return !(mots.length >= 3 && bouts * 2 > mots.length);
  }
  function fournisseurDe(lignes) {
    var bruit = /(\b(ticket|facture|factura|quittung|recu|receipt|date|fecha|datum|heure|hora|tel|telephone|caisse|caja|kasse|cif|nif|tva|iva|mwst|siret|merci|gracias|bienvenue|bienvenido|total|client|cliente)\b|www\.|http|@|n[°o]\s*\d)/i;
    // 01.12.2026 : la marque d'affranchissement (« P.P. CH-8134 Adliswil  Post CH AG ») n'est pas un fournisseur
    var poste = /(^|\s)p\.?\s?p\.?(\s|$).*(post|adliswil|ch-\d{4})|post\s?ch\s?ag|\ba-prio|\bb-eco/i;
    for (var i = 0; i < Math.min(lignes.length, 8); i++) {
      var l = nomPropre(lignes[i]);
      var lettres = (l.match(/\p{L}/gu) || []).length;
      if (l.length < 3 || lettres < 3 || lettres < l.length * 0.6 || bruit.test(sansAccents(l)) || poste.test(sansAccents(lignes[i])) || !nomPlausible(l)) continue;
      return l.slice(0, 60).replace(/^[\s.,-]+|[\s.,-]+$/g, "");
    }
    return "";
  }
  function analyser(texte) {
    var brut = String(texte || ""), lignes = brut.split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(String);
    // montantPar : d'où vient le montant (« total » : une ligne de total ; « paiement » : la ligne du moyen de paiement ;
    // « plus-grand » : aucune ligne de total lue, le plus grand montant du texte). Sert à dire « à vérifier ».
    var infos = { montant: null, montantPar: "", devise: deviseDe(brut), date: dateDe(lignes), fournisseur: fournisseurDe(lignes), tva: [], texte: brut, confiance: null };
    // Montant : la ligne « total / à payer » la plus basse qui porte un montant ; sinon la ligne suivante ; sinon le plus grand montant.
    var choisi = null, faible = null;
    lignes.forEach(function (l, i) {
      var s = sansAccents(l).toLowerCase();
      if (TAXE.test(s)) {
        var p = /(\d{1,2}(?:[.,]\d{1,2})?)\s?%/.exec(s), mts = montantsDe(l);
        if (p && mts.length) {
          var taux = Number(p[1].replace(",", ".")), mt = mts.filter(function (x) { return x !== taux; });
          if (taux > 0 && taux < 30 && mt.length) infos.tva.push({ taux: taux, montant: mt.length > 1 ? Math.min.apply(null, mt) : mt[0] });
        }
      }
      if (PAS_TOTAL.test(s)) return;
      var fort = TOTAL_FORT.test(s);
      if (!fort && !TOTAL_FAIBLE.test(s)) return;
      var v = montantsDe(l);
      // le montant sur la ligne d'après : seulement sous un en-tête court (« TOTAL », « Monnaie  Montant »), jamais sous une phrase
      if (!v.length && fort && l.length <= 40 && lignes[i + 1]) v = montantsDe(lignes[i + 1]);
      v = v.filter(function (x) { return x > 0; });
      if (!v.length) return;
      if (fort) choisi = v[v.length - 1]; else faible = v[v.length - 1];
    });
    if (choisi !== null) infos.montantPar = "total";
    else if (faible !== null) { choisi = faible; infos.montantPar = "paiement"; }
    if (choisi === null) {
      var tous = [];
      lignes.forEach(function (l) { if (!TAXE.test(sansAccents(l).toLowerCase())) tous = tous.concat(montantsDe(l)); });
      tous = tous.filter(function (x) { return x > 0 && x < 100000; });
      if (tous.length) { choisi = Math.max.apply(null, tous); infos.montantPar = "plus-grand"; }
    }
    infos.montant = choisi !== null && choisi > 0 ? Math.round(choisi * 100) / 100 : null;
    if (infos.montant === null) infos.montantPar = "";
    // la même TVA lue deux fois (taux et montant identiques) : une seule fois
    var vus = {};
    infos.tva = infos.tva.filter(function (x) { var k = x.taux + "|" + x.montant; if (vus[k]) return false; vus[k] = true; return true; });
    return infos;
  }

  // ---- Lecteur (Tesseract.js), chargé au premier usage ----
  var lecteur = null;
  function script(src) {
    return new Promise(function (ok, ko) { var s = document.createElement("script"); s.src = src; s.async = true; s.onload = ok; s.onerror = function () { ko(new Error("Le lecteur de texte n'a pas pu être chargé (connexion ?).")); }; document.head.appendChild(s); });
  }
  function preparer(suivi) {
    if (lecteur) return lecteur;
    lecteur = (global.Tesseract ? Promise.resolve() : script(TESS + "tesseract.min.js")).then(function () {
      return global.Tesseract.createWorker(LANGUES, 1, {
        workerPath: TESS + "worker.min.js", corePath: CORE, workerBlobURL: true,
        logger: function (m) { if (typeof suivi === "function" && m && typeof m.progress === "number") suivi(m.status || "", m.progress); }
      });
    });
    lecteur.catch(function () { lecteur = null; });
    return lecteur;
  }
  // Le texte lu, sans les mots que le lecteur juge lui-même très douteux (taches, logos, signatures, bords de page) : ce sont eux
  // qui donnaient de faux noms et de faux chiffres. Le lecteur donne une confiance de 0 à 100 par mot.
  var SEUIL_MOT = 40, CONFIANCE_MIN = 45;
  function texteSur(d) {
    if (!d || !Array.isArray(d.lines) || !d.lines.length) return { texte: String((d && d.text) || ""), mots: 0 };
    var n = 0, lignes = d.lines.map(function (l) {
      var mots = Array.isArray(l.words) && l.words.length
        ? l.words.filter(function (m) { return m && !(typeof m.confidence === "number" && m.confidence < SEUIL_MOT); }).map(function (m) { return String(m.text || ""); })
        : [String((l && l.text) || "").trim()];
      mots = mots.filter(String); n += mots.length;
      return mots.join(" ").trim();
    }).filter(String);
    return { texte: lignes.join("\n"), mots: n };
  }
  function lire(images, options) {
    options = options || {};
    var l = (Array.isArray(images) ? images : [images]).filter(Boolean).slice(0, 4), textes = [];
    if (!l.length) return Promise.resolve(analyser(""));
    var somme = 0, poids = 0;
    return preparer(options.suivi).then(function (w) {
      return l.reduce(function (p, img) {
        return p.then(function () {
          return w.recognize(img).then(function (r) {
            var d = (r && r.data) || {}, t = texteSur(d);
            textes.push(t.texte);
            if (typeof d.confidence === "number") { somme += d.confidence * Math.max(1, t.mots); poids += Math.max(1, t.mots); }
          });
        });
      }, Promise.resolve());
    }).then(function () {
      var infos = analyser(textes.join("\n"));
      infos.confiance = poids ? Math.round(somme / poids) : null;
      // Photo trop sombre ou trop floue : ce qui a été « lu » n'est que du bruit. Rien n'est proposé (mieux vaut vide que faux).
      if (infos.confiance !== null && infos.confiance < CONFIANCE_MIN) { infos.illisible = true; infos.montant = null; infos.montantPar = ""; infos.devise = ""; infos.date = ""; infos.fournisseur = ""; infos.tva = []; }
      return infos;
    });
  }
  global.OrigamiLecture = { version: VERSION, lire: lire, analyser: analyser, nomPlausible: nomPlausible, nomPropre: nomPropre,
    _interne: { montantsDe: montantsDe, dateDe: dateDe, fournisseurDe: fournisseurDe, deviseDe: deviseDe, texteSur: texteSur } };
})(typeof window !== "undefined" ? window : this);
