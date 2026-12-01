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
 *     raisons: [phrases courtes], source ("qr" | "pdf" | "lecture" | "rien"), texte,
 *     avis: [phrases à montrer EN VUE : « QR-facture pas lue : vérifie le montant et l'IBAN »], douteux: ["montant", "devise"…],
 *     confiance (0 à 100, ou null), illisible (true : photo trop sombre ou floue, aucun champ n'est proposé d'après le texte) }
 *
 * 01.12.2026 (une vraie facture de Sévane lue de travers) : un champ est rempli seulement si la valeur tient debout, sinon il reste
 * VIDE. IBAN : somme de contrôle juste. Référence : chiffre de contrôle juste. Fournisseur : un vrai nom (jamais un mot lu dans un
 * logo, jamais un message). QR-facture : lecteur zxing (bien meilleur sur une photo sombre ou penchée), puis recherche par zones.
 * ctx accepte aussi : fournisseurs: ["Generali", …] (noms déjà connus de la Compta) et devise: "CHF" (monnaie par défaut).
 */
(function (global) {
  "use strict";
  var VERSION = "2026-12-01.1";
  if (global.OrigamiClasser && !(String(global.OrigamiClasser.version || "") < VERSION)) return;
  var CONFIANCE_MIN = 45, CONFIANCE_BONNE = 60;   // confiance du lecteur de texte : illisible en dessous de 45, « peu nette » sous 60
  var LECTURE_MIN = "2026-12-01.1";   // la lecture du texte doit être au moins celle-ci (montants, devise et noms corrigés)
  var ICI = (function () { try { var s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^\/]*$/, "") : ""; } catch (e) { return ""; } })();
  var JSQR = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
  var ZXING = "https://cdn.jsdelivr.net/npm/zxing-wasm@2.2.4/dist/";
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
  // Les mots imprimés sur le bulletin de la QR-facture : s'ils sont lus sans que le QR le soit, on le cherche mieux et on le dit.
  var BULLETIN = /(recepisse|section paiement|payable par|compte \/ payable a|empfangsschein|zahlteil|zahlbar durch|monnaie montant|wahrung betrag|ricevuta|sezione pagamento)/;
  // Marques reconnues quand rien de mieux n'a été lu (le nom tel qu'on le dit)
  var MARQUES = [[/\bgenerali\b/, "Generali"], [/\baxa\b/, "AXA"], [/\bmobiliere\b/, "La Mobilière"], [/\bhelvetia\b/, "Helvetia"], [/\ballianz\b/, "Allianz"], [/\bbaloise\b/, "Bâloise"],
    [/\bvaudoise\b/, "Vaudoise"], [/\bsuva\b/, "Suva"], [/\bzurich (assurances?|versicherung|insurance)\b/, "Zurich Assurance"], [/\bswisscom\b/, "Swisscom"], [/\bsunrise\b/, "Sunrise"],
    [/\bsalt mobile\b/, "Salt"], [/\binfomaniak\b/, "Infomaniak"], [/\bserafe\b/, "Serafe"], [/\bservices industriels de geneve\b/, "SIG"], [/\b(cff|sbb cff ffs|sbb)\b/, "CFF"], [/\btrainline\b/, "Trainline"],
    [/\bsncf\b/, "SNCF"], [/\beasyjet\b/, "easyJet"], [/\bflixbus\b/, "FlixBus"], [/\bmobility\b/, "Mobility"], [/\bairbnb\b/, "Airbnb"], [/\bbooking\.com\b/, "Booking.com"],
    [/\bmigros\b/, "Migros"], [/\bcoop\b/, "Coop"], [/\bdenner\b/, "Denner"], [/\blidl\b/, "Lidl"], [/\baldi\b/, "Aldi"], [/\bmanor\b/, "Manor"], [/\bikea\b/, "IKEA"], [/\bhornbach\b/, "Hornbach"],
    [/\bjumbo\b/, "Jumbo"], [/\blandi\b/, "Landi"], [/\bdecathlon\b/, "Decathlon"], [/\bgalaxus\b/, "Galaxus"], [/\bdigitec\b/, "Digitec"], [/\bfnac\b/, "Fnac"], [/\binterdiscount\b/, "Interdiscount"],
    [/\bmedia ?markt\b/, "MediaMarkt"], [/\bvistaprint\b/, "Vistaprint"], [/\bsuisa\b/, "SUISA"], [/\bartes (&|et) comoedia\b/, "Artes & Comoedia"]];
  var POLITESSE = /(meilleures salutations|salutations distinguees|sinceres salutations|cordiales salutations|salutations les meilleures|cordialement|freundliche grusse|freundlichen grussen|best regards|kind regards|atentamente|cordial saludo|saludos cordiales|cordiali saluti)/;
  var POSTE = /(^|\s)p\.?\s?p\.?(\s|$).*(post|adliswil|ch-\d{4})|post\s?ch\s?ag|\ba-prio|\bb-eco/i;   // marque d'affranchissement
  var FORME = /^(sa|ag|sarl|sàrl|gmbh|sas|sasu|eurl|sl|slu|srl|ltd|inc|llc|snc|sagl|scop|kg)\.?$/i;   // forme d'une société, en fin de nom
  var LIAISON = /^(de|du|des|la|le|les|et|&|und|y|e|del|della|von|d'|l')$/i;
  var COMMUN = /^(assurances?|societe|compagnie|suisse|services?|groupe|group|france|geneve|lausanne|generales?|international|entreprise|agence)$/;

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
  // Numéro du document : toujours avec un chiffre (« Facture pour… » ne donne plus « pour »), jamais une date ni un montant.
  function numeroDe(t) {
    var bon = function (n) { n = String(n || "").replace(/[.,;:_\/-]+$/, ""); return /\d/.test(n) && !/^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(n) && !/^\d+[.,]\d{2}$/.test(n) ? n : ""; };
    var re = /(?:^|[^\p{L}])(?:facture|invoice|rechnung|factura|devis|re[cç]u|note)\s*(?:n[°ºo*.]*|nr\.?|no\.?|#)?\s*:?\s*([A-Z0-9][A-Z0-9\/._-]{2,24})/giu, m, n;
    while ((m = re.exec(t))) if ((n = bon(m[1]))) return n;
    // à défaut : le numéro de police, de contrat ou de dossier (assurances, abonnements)
    re = /(?:^|[^\p{L}])(?:police|contrat|dossier|vertrag)\s*(?:n[°ºo*.]*|nr\.?|no\.?|#)?\s*:?\s*([A-Z0-9][A-Z0-9\/._-]{3,24})/giu;
    while ((m = re.exec(t))) if ((n = bon(m[1]))) return n;
    return "";
  }
  // IBAN : la somme de contrôle (modulo 97) doit être juste. Un IBAN mal lu envoie l'argent ailleurs : mieux vaut un champ vide.
  var LONG_IBAN = { CH: 21, LI: 21, FR: 27, MC: 27, DE: 22, ES: 24, IT: 27, BE: 16, NL: 18, LU: 20, AT: 20, PT: 25, GB: 22, IE: 22 };
  function ibanValide(i) {
    i = ibanNet(i);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(i)) return false;
    var n = LONG_IBAN[i.slice(0, 2)]; if (n && i.length !== n) return false;
    var s = i.slice(4) + i.slice(0, 4), r = 0;
    for (var k = 0; k < s.length; k++) { var c = s.charCodeAt(k), v = c >= 65 ? String(c - 55) : s.charAt(k); for (var j = 0; j < v.length; j++) r = (r * 10 + (v.charCodeAt(j) - 48)) % 97; }
    return r === 1;
  }
  function enChiffres(s) { return s.replace(/[OQD]/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2"); }
  // Tous les IBAN justes du texte, avec leur ligne. Une lettre lue à la place d'un chiffre (« CHO6 » pour « CH06 ») est corrigée,
  // et la correction n'est gardée que si la somme de contrôle tombe juste.
  function ibansDe(texte) {
    var lignes = String(texte || "").toUpperCase().split(/\r?\n/), res = [], vus = {};
    lignes.forEach(function (l, n) {
      var re = /(^|[^A-Z0-9])([A-Z]{2})\s?([0-9OQDILSBZ]{2})(?=[\s0-9A-Z])/g, m;
      while ((m = re.exec(l))) {
        var pays = m[2], N = LONG_IBAN[pays];
        if (!N) { re.lastIndex = m.index + 1; continue; }
        var reste = l.slice(m.index + m[0].length), corps = "", k = 0;
        while (k < reste.length && corps.length < N - 4) { var ch = reste.charAt(k); if (/[0-9A-Z]/.test(ch)) corps += ch; else if (!/[ . ]/.test(ch)) break; k++; }
        if (corps.length === N - 4) {
          var suisse = pays === "CH" || pays === "LI";
          var essais = [pays + m[3] + corps, pays + enChiffres(m[3]) + (suisse ? enChiffres(corps) : corps), pays + enChiffres(m[3]) + enChiffres(corps)];
          for (var i = 0; i < essais.length; i++) if (ibanValide(essais[i])) { if (!vus[essais[i]]) { vus[essais[i]] = 1; res.push({ iban: essais[i], ligne: n }); } break; }
        }
        re.lastIndex = m.index + 1;
      }
    });
    return res;
  }
  function ibanDe(t) { var l = ibansDe(t); return l.length ? l[0].iban : ""; }
  // Référence QR (27 chiffres) : gardée seulement si son chiffre de contrôle (modulo 10 récursif) est juste.
  function referenceValide(r) {
    r = String(r || "").replace(/\s/g, "");
    if (!/^\d{27}$/.test(r) || /^0+$/.test(r)) return false;
    var T = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5], c = 0;
    for (var i = 0; i < 26; i++) c = T[(c + Number(r.charAt(i))) % 10];
    return (10 - c) % 10 === Number(r.charAt(26));
  }
  function referenceDe(t) {
    var re = /(^|[^\d])(\d{2}(?: ?\d{5}){5})(?!\d)/gm, m;
    while ((m = re.exec(String(t || "")))) { var r = m[2].replace(/\s/g, ""); if (referenceValide(r)) return r; re.lastIndex = m.index + 1; }
    return "";
  }
  function contient(texte, noms) {
    var b = " " + bas(texte).replace(/\s+/g, " ") + " ";
    return (noms || []).some(function (n) { n = bas(n).trim(); return n.length >= 4 && b.indexOf(n) >= 0; });
  }
  function enTete(texte, n) { return String(texte || "").split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, n || 8).join("\n"); }

  // ---------------------------------------------------------------- Valeurs sûres : sinon le champ reste vide
  function nombreSur(x) {
    if (typeof x === "string" && /^\s*\d+([.,]\d+)?\s*$/.test(x)) x = Number(x.replace(",", "."));
    return typeof x === "number" && isFinite(x) && x > 0 && x < 1e8 ? r2(x) : null;
  }
  function dateSure(d) { return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ""; }
  function deviseSure(d) { d = typeof d === "string" ? d.trim().toUpperCase() : ""; return /^[A-Z]{3}$/.test(d) ? d : ""; }
  // un message (où qu'il soit dans le nom), ou une valeur vide écrite en toutes lettres (le nom entier)
  var PAS_UN_NOM = /(^|[^a-z])((type|range|syntax|reference|network)?error|erreur|errores?|exception)([^a-z]|$)|\[object|indisponible|illisible|is not (a function|defined)|cannot read|^(undefined|null|nan|true|false|object|none)$/;
  function nomPropre(l) {
    var L = global.OrigamiLecture;
    return L && typeof L.nomPropre === "function" ? L.nomPropre(l) : String(l || "").replace(/[^\p{L}\p{N}&'’ .,-]/gu, " ").replace(/\s+/g, " ").trim();
  }
  // Un nom de fournisseur : du texte, au moins un vrai mot, jamais un message ni un mot lu dans un logo (« Error »).
  function nomSur(n) {
    if (typeof n !== "string") return "";
    n = n.replace(/\s+/g, " ").replace(/^[\s.,;:|_-]+|[\s.,;:|_-]+$/g, "").trim();
    if (n.length < 2 || n.length > 80 || !/\p{L}{2}/u.test(n)) return "";
    if (PAS_UN_NOM.test(bas(n))) return "";
    var L = global.OrigamiLecture;
    if (L && typeof L.nomPlausible === "function" && !L.nomPlausible(n)) return "";
    return n.slice(0, 60).trim();
  }
  function motsDe(n) { return bas(n).split(/[^a-z0-9]+/).filter(function (m) { return m.length >= 4 && !COMMUN.test(m); }); }
  function accord(a, b) { var mb = motsDe(b); return !!a && !!b && motsDe(a).some(function (m) { return mb.indexOf(m) >= 0; }); }
  // Les noms de société d'une ligne : une suite de mots propres qui finit par SA, AG, Sàrl, GmbH…
  function societesDe(ligne) {
    if (POSTE.test(sansAccents(ligne))) return [];
    var mots = String(ligne || "").replace(/[|]/g, " ").split(/\s+/).filter(String), res = [];
    for (var i = 1; i < mots.length; i++) {
      if (!FORME.test(mots[i].replace(/[,;]$/, ""))) continue;
      var d = i, vrais = 0;
      while (d > 0 && i - d < 6) {
        var m = mots[d - 1], liaison = LIAISON.test(m);
        if (!liaison && !/^\p{Lu}[\p{L}\p{N}&'’.-]*$/u.test(m)) break;
        if (!liaison && (m.match(/\p{L}/gu) || []).length >= 3) vrais++;
        d--;
      }
      while (d < i && LIAISON.test(mots[d])) d++;
      if (vrais) res.push(mots.slice(d, i + 1).join(" ").replace(/[,;]$/, ""));
    }
    return res;
  }

  // ---------------------------------------------------------------- Le classement
  function classer(entree, ctx) {
    entree = entree || {}; ctx = ctx || {};
    var donnees = entree.infos && typeof entree.infos === "object" ? entree.infos : {}, qr = entree.qr || null, L = global.OrigamiLecture;
    var texte = String(entree.texte || (typeof donnees.texte === "string" ? donnees.texte : "") || ""), infos = donnees;
    // Le texte est toujours relu par la lecture en place (la dernière) : des « infos » venues d'une copie plus ancienne ne passent pas.
    if (texte && L && typeof L.analyser === "function") {
      try { infos = L.analyser(texte) || {}; if (!infos.date && donnees.date) infos.date = donnees.date; } catch (e) { infos = donnees; }
    }
    // La confiance du lecteur pour cette photo (0 à 100). Sous 45, le texte n'est que du bruit : on ne propose rien qui en vienne.
    var confiance = typeof donnees.confiance === "number" && isFinite(donnees.confiance) ? donnees.confiance : null, illisible = confiance !== null && confiance < CONFIANCE_MIN;
    if (illisible) { texte = ""; infos = {}; }
    var b = bas(texte), raisons = [], avis = [], douteux = [], nosIbans = (ctx.ibans || []).map(ibanNet).filter(String);
    var lignes = texte.split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(String);
    var champs = { montant: nombreSur(infos.montant), devise: deviseSure(infos.devise), date: dateSure(infos.date), echeance: "", fournisseur: "",
      numero: "", iban: "", reference: "", message: "", tva: Array.isArray(infos.tva) ? infos.tva : [] };
    var p = { type: "depense", categorie: "", champs: champs, document: null, certitude: "a-verifier", raisons: raisons, avis: avis, douteux: douteux,
      source: entree.source || (qr ? "qr" : texte ? "lecture" : "rien"), texte: texte, confiance: confiance, illisible: illisible,
      versions: { classer: VERSION, lecture: (L && L.version) || "" } };
    if (illisible && !qr) p.source = "rien";
    var estNous = function (nom) {
      var n = bas(nom).replace(/\s+/g, " ").trim();
      return !!n && (ctx.noms || []).some(function (x) { x = bas(x).replace(/\s+/g, " ").trim(); return x.length >= 4 && (n.indexOf(x) >= 0 || (n.length >= 4 && x.indexOf(n) >= 0)); });
    };

    // 1. Un document de la Compta, retrouvé par son numéro (« Facture N°20261010 »)
    var docs = ctx.documents || [], trouve = null;
    if (docs.length) {
      var nums = (texte.match(/\b20\d{6}\b/g) || []).concat(qr && qr.numero ? [qr.numero] : []);
      nums.some(function (n) { trouve = docs.filter(function (d) { return String(d.numero) === n; })[0] || null; return !!trouve; });
    }
    var creancierNous = qr && (nosIbans.indexOf(qr.iban) >= 0 || (qr.creancier && contient(qr.creancier.nom, ctx.noms)));
    var compact = texte.toUpperCase().replace(/[\s. ]+/g, ""), ibanNous = nosIbans.some(function (i) { return i.length >= 15 && compact.indexOf(i) >= 0; });
    var ibansLus = ibansDe(texte), ibanAutre = ibansLus.filter(function (x) { return nosIbans.indexOf(x.iban) < 0; })[0] || null;
    var bulletinVu = BULLETIN.test(b);
    if (trouve && (creancierNous || ibanNous || contient(enTete(texte, 10), ctx.noms) || /\b(facture|devis)\s*n/i.test(texte))) {
      p.type = "origami"; p.document = trouve; p.certitude = "sure";
      raisons.push((trouve.type || "Document") + " N°" + trouve.numero + " de la Compta" + (trouve.client ? " (" + trouve.client + ")" : ""));
      champs.numero = String(trouve.numero); if (trouve.montant != null && champs.montant == null) champs.montant = nombreSur(trouve.montant);
    } else if (creancierNous || ibanNous) {
      // 2. Une facture faite par nous, hors de la Compta (le paiement vient vers notre compte)
      p.type = "emise"; p.certitude = qr ? "sure" : "probable";
      raisons.push(qr ? "QR-facture vers ton compte " + (qr.iban || "") : "ton IBAN est sur le document");
    } else if (qr) {
      // 3. Une QR-facture d'un autre : facture à payer, chiffres exacts
      p.type = "apayer"; p.certitude = "sure"; raisons.push("QR-facture suisse lue");
    } else if ((MOTS_A_PAYER.test(b) || ibanAutre || bulletinVu) && !/\b(paye|payee|paid|merci pour votre paiement)\b/.test(b)) {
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
      champs.devise = deviseSure(qr.devise) || champs.devise; champs.iban = qr.iban;
      champs.reference = qr.reference || ""; champs.message = qr.message || "";
      if (qr.numero) champs.numero = champs.numero || qr.numero;
      if (qr.dateFacture && !champs.date) champs.date = dateSure(qr.dateFacture);
    } else if (p.type === "apayer") {
      if (ibanAutre) champs.iban = ibanAutre.iban;
      champs.reference = referenceDe(texte);
    }
    if (!champs.numero && p.type !== "depense") champs.numero = numeroDe(texte);
    if (qr && champs.numero && p.type !== "origami") {   // le texte a pu perdre des chiffres : le numéro entier est dans le message de la QR-facture
      var longs = ((qr.message || "") + " " + (qr.infoFacture || "")).split(/[^A-Za-z0-9._-]+/).filter(function (x) { return x.length > champs.numero.length && x.length <= 25 && x.indexOf(champs.numero) >= 0 && /\d/.test(x); });
      if (longs.length) champs.numero = longs[0];
    }
    if (p.type === "apayer") champs.echeance = dateSure(echeanceDe(texte, champs.date));

    // Le fournisseur (ou le client, pour un document fait par nous) : du plus sûr au moins sûr, jamais nous-mêmes, sinon vide.
    var connu = "";
    (ctx.fournisseurs || []).forEach(function (f) {
      var n = bas(f).replace(/\s+/g, " ").trim();
      if (n.length >= 4 && n.length > bas(connu).length && new RegExp("(^|[^a-z0-9])" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z0-9]|$)").test(b.replace(/\s+/g, " ")) && !estNous(f)) connu = String(f).trim();
    });
    var marque = "", nbMarque = 0;
    MARQUES.forEach(function (m) { var n = (b.match(new RegExp(m[0].source, "g")) || []).length; if (n > nbMarque) { nbMarque = n; marque = m[1]; } });
    var entete = nomSur(infos.fournisseur); if (estNous(entete)) entete = "";
    var creancier = "", signature = "", societe = "";
    if (ibanAutre) for (var c = ibanAutre.ligne; c <= ibanAutre.ligne + 3 && c < texte.split(/\r?\n/).length && !creancier; c++) {
      creancier = societesDe(texte.split(/\r?\n/)[c]).filter(function (s) { return !estNous(s) && nomSur(s); })[0] || "";
    }
    lignes.forEach(function (l, i) {
      if (!societe) societe = societesDe(l).filter(function (s) { return !estNous(s) && nomSur(s); })[0] || "";
      if (!signature && POLITESSE.test(bas(l))) for (var k = i + 1; k <= i + 2 && k < lignes.length && !signature; k++) {
        var s = nomSur(nomPropre(lignes[k]));
        if (s && !estNous(s) && (s.match(/\p{L}/gu) || []).length >= s.length * 0.6) signature = s;
      }
    });
    if (p.type === "origami") champs.fournisseur = nomSur(String(trouve.client || ""));
    else if (p.type === "emise") champs.fournisseur = qr && qr.debiteur ? nomSur(qr.debiteur.nom) : "";
    else if (p.type === "apayer" && qr && qr.creancier && nomSur(qr.creancier.nom)) champs.fournisseur = nomSur(qr.creancier.nom);
    else if (connu) champs.fournisseur = connu;
    else if (p.type === "apayer") {
      champs.fournisseur = creancier || (signature && (accord(signature, entete) || accord(signature, marque)) ? signature : "") || entete || marque || signature || societe;
    } else champs.fournisseur = entete || marque;
    champs.fournisseur = nomSur(champs.fournisseur);

    // La monnaie, quand aucune n'est écrite : un document suisse est en francs ; sinon la monnaie de la Compta, à vérifier.
    if (!champs.devise && texte) {
      var suisse = (ibanAutre && /^(CH|LI)/.test(ibanAutre.iban)) || bulletinVu || /\+41[\s\d]|\bCH-\d{4}\b|\bCHE-\d{3}|post ch ?ag/i.test(texte) || /\b(suisse|schweiz|svizzera|switzerland)\b/.test(b);
      var euro = (ibanAutre && !/^(CH|LI|GB)/.test(ibanAutre.iban)) || /\+3[349][\s\d]|\b(siret|siren)\b/i.test(texte);
      if (suisse && !euro) { champs.devise = "CHF"; raisons.push("monnaie : CHF (document suisse)"); }
      else if (euro && !suisse) { champs.devise = "EUR"; raisons.push("monnaie : EUR (document de la zone euro)"); }
      else if (deviseSure(ctx.devise)) { champs.devise = deviseSure(ctx.devise); douteux.push("devise"); }
    }
    // Ce qu'il faut regarder de près
    var montantDuQr = !!(qr && qr.montant != null);
    if (champs.montant == null) { if (texte) { raisons.push("montant non trouvé"); douteux.push("montant"); } }
    else if (!montantDuQr && p.type !== "origami" && infos.montantPar && infos.montantPar !== "total") {
      douteux.push("montant"); avis.push("Montant à vérifier : aucune ligne « Total » n'a été lue clairement.");
    }
    if (illisible) avis.push(qr ? "Photo trop sombre ou trop floue pour lire le texte : seuls les chiffres de la QR-facture sont proposés."
      : "Photo trop sombre ou trop floue : je n'ai rien pu lire de sûr. Reprends-la avec plus de lumière, ou remplis à la main.");
    else if (confiance !== null && confiance < CONFIANCE_BONNE && !qr) avis.push("Photo peu nette : vérifie bien chaque champ.");
    if (!qr && bulletinVu && p.type === "apayer") {
      avis.push(champs.iban ? "La QR-facture n'a pas pu être lue (photo sombre ou coupée ?) : l'IBAN vient du texte, vérifie-le avec le montant."
        : "La QR-facture n'a pas pu être lue (photo sombre ou coupée ?) : vérifie le montant et ajoute l'IBAN.");
      if (douteux.indexOf("iban") < 0) douteux.push("iban");
    }

    // Catégorie (dépense ou facture reçue) : d'abord le fournisseur, puis tout le texte
    if (p.type === "depense" || p.type === "apayer") {
      var cherche = [bas(champs.fournisseur), b];
      for (var k = 0; k < cherche.length && !p.categorie; k++) {
        for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].mots.test(cherche[k])) { p.categorie = CATEGORIES[i].id; p.libelleCategorie = CATEGORIES[i].lib; p.compte = CATEGORIES[i].compte; break; }
      }
      if (p.categorie) raisons.push("catégorie : " + p.libelleCategorie);
    }
    for (var a = avis.length - 1; a >= 0; a--) raisons.unshift(avis[a]);   // ce qui est à vérifier se lit en premier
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
  function auPlus(promesse, ms) {   // une attente qui ne dure jamais plus que ms
    return new Promise(function (ok, ko) { var t = setTimeout(function () { ko(new Error("trop long")); }, ms); promesse.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); ko(e); }); });
  }
  // La lecture du texte : celle de la page si elle est assez récente, sinon la dernière (à côté de ce fichier) qui prend sa place.
  function lecture() {
    var L = global.OrigamiLecture;
    if (L && String(L.version || "") >= LECTURE_MIN) return Promise.resolve(L);
    return script(ICI + "lecture.js?v=" + LECTURE_MIN).then(function () { return global.OrigamiLecture; }, function (e) { if (L) return L; throw e; });
  }
  function imageDe(src, max) {   // Blob, canvas ou image → canvas d'au plus « max » px (2600 : assez fin pour un QR-code pris de loin)
    max = max || 2600;
    if (src && src.getContext) return Promise.resolve(src);
    return new Promise(function (ok, ko) {
      var url = src instanceof Blob ? URL.createObjectURL(src) : null, img = url ? new Image() : src;
      var fini = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, f = Math.min(1, max / Math.max(w, h));
        var c = document.createElement("canvas"); c.width = Math.round(w * f); c.height = Math.round(h * f);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); if (url) URL.revokeObjectURL(url); ok(c);
      };
      if (!url) return img.complete ? fini() : (img.onload = fini);
      img.onload = fini; img.onerror = function () { URL.revokeObjectURL(url); ko(new Error("Image illisible")); }; img.src = url;
    });
  }
  // Lecteur de QR-codes zxing (WebAssembly) : sur des photos sombres, floues ou penchées, il lit plus du double de jsQR, et bien plus vite.
  var zxAttente = null, OPTS_ZX = { formats: ["QRCode"], tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 4 };
  function zxing() {
    if (zxAttente) return zxAttente;
    zxAttente = auPlus(script(ZXING + "iife/reader/index.js"), 15000).then(function () {
      var Z = global.ZXingWASM;
      if (!Z || typeof Z.readBarcodes !== "function") throw new Error("Lecteur de QR indisponible");
      try { Z.prepareZXingModule({ overrides: { locateFile: function (f) { return ZXING + "reader/" + f; } } }); } catch (e) {}
      return Z;
    });
    zxAttente.catch(function () { zxAttente = null; });
    return zxAttente;
  }
  function zone(c, z, large) {   // z = [x, y, l, h] en parts de l'image, agrandie à « large » px
    var sx = Math.round(c.width * z[0]), sy = Math.round(c.height * z[1]), sw = Math.round(c.width * z[2]), sh = Math.round(c.height * z[3]);
    var f = Math.min(3, large / sw), t = document.createElement("canvas"); t.width = Math.max(1, Math.round(sw * f)); t.height = Math.max(1, Math.round(sh * f));
    var x = t.getContext("2d"); x.imageSmoothingQuality = "high"; x.fillStyle = "#fff"; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, sx, sy, sw, sh, 0, 0, t.width, t.height);
    return t;
  }
  // Où chercher quand la page entière n'a rien donné : la place du QR sur une feuille A4, puis des tuiles agrandies, le bas d'abord.
  var ZONES = (function () {
    var l = [[0.22, 0.6, 0.42, 0.36], [0, 0.5, 1, 0.5]];
    for (var j = 3; j >= 0; j--) for (var i = 0; i < 3; i++) l.push([i * 0.25, j * 0.22, 0.5, 0.34]);
    return l;
  })();
  // Cherche un QR-code dans les images (la QR-facture d'abord). options.profond : cherche aussi zone par zone (plus long).
  function lireQR(images, options) {
    options = options || {};
    var l = (Array.isArray(images) ? images : [images]).filter(Boolean).slice(0, 4), trouves = [], zxMort = false;
    var detect = null;
    try { if (global.BarcodeDetector) detect = new global.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { detect = null; }
    var spc = function (v) { return (v || []).some(function (t) { return /^SPC\r?\n/.test(t); }); };
    function natif(c) { return detect ? auPlus(detect.detect(c), 6000).then(function (r) { return (r || []).map(function (x) { return x.rawValue; }).filter(String); }).catch(function () { return []; }) : Promise.resolve([]); }
    function parZxing(c) {
      if (zxMort) return Promise.reject(new Error("zxing"));
      return zxing().then(function (Z) { return auPlus(Promise.resolve(Z.readBarcodes(c.getContext("2d").getImageData(0, 0, c.width, c.height), OPTS_ZX)), 25000); })
        .then(function (r) { return (r || []).map(function (x) { return x && x.text; }).filter(String); }, function (e) { zxMort = true; throw e; });
    }
    function parJsQR(c) {
      return script(JSQR).then(function () {
        var d = c.getContext("2d").getImageData(0, 0, c.width, c.height), r = global.jsQR(d.data, d.width, d.height, { inversionAttempts: "dontInvert" });
        return r && r.data ? [r.data] : [];
      }).catch(function () { return []; });
    }
    function une(c) {   // une image (ou une zone) : le lecteur de l'appareil, puis zxing ; jsQR seulement si zxing n'a pas pu être chargé
      return natif(c).then(function (v) {
        if (spc(v)) return v;
        return parZxing(c).then(function (z) { return v.concat(z); }, function () { return parJsQR(c).then(function (j) { return v.concat(j); }); });
      });
    }
    return l.reduce(function (p, src) {
      return p.then(function () {
        if (spc(trouves)) return;
        return imageDe(src).then(function (c) {
          if (!options.profond) return une(c).then(function (v) { trouves = trouves.concat(v); });
          // recherche par zones (sans zxing : trois zones seulement, jsQR est lent)
          return ZONES.reduce(function (q, z, n) {
            return q.then(function () { if (spc(trouves) || (zxMort && n > 1)) return; return une(zone(c, z, 1500)).then(function (v) { trouves = trouves.concat(v); }); });
          }, Promise.resolve());
        }).catch(function () {});
      });
    }, Promise.resolve()).then(function () {
      var t = trouves.filter(function (x) { return /^SPC\r?\n/.test(x); })[0];
      return t ? t.replace(/\r/g, "") : null;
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
            var vp = page.getViewport({ scale: 1 }), f = Math.min(3, 2200 / Math.max(vp.width, vp.height)), v2 = page.getViewport({ scale: f });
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
    var infosDonnees = source && source.infos && typeof source.infos === "object" ? source.infos : null;
    var etape = estPdf ? (suivi("Lecture du PDF…"), lirePdf(source)) : Promise.resolve({ texte: "", images: images });
    return etape.then(function (d) {
      var texteExact = (d.texte || "").replace(/\s+/g, " ").trim().length > 40 ? d.texte : "";
      suivi("Recherche d'une QR-facture…");
      return lireQR(d.images).catch(function () { return null; }).then(function (brut) {
        var qr = brut ? qrFacture(brut) : null, pret = lecture().then(function () {}, function () {});
        var texteLu;
        if (texteExact) texteLu = pret.then(function () { return { texte: texteExact, source: "pdf" }; });
        else if (infosDonnees) texteLu = pret.then(function () { return { texte: typeof infosDonnees.texte === "string" ? infosDonnees.texte : "", infos: infosDonnees, source: "lecture" }; });
        else if (!d.images.length || options.lireTexte === false) texteLu = Promise.resolve({ texte: "", source: "rien" });
        else {
          suivi("Lecture du texte…");
          texteLu = lecture().then(function (L) { return L.lire(d.images, { suivi: function (q, x) { suivi((/recogni/.test(q) ? "Lecture du texte… " : "Préparation du lecteur (une seule fois)… ") + Math.round(x * 100) + " %"); } }); })
            .then(function (infos) { return { texte: (infos && infos.texte) || "", infos: infos, source: "lecture" }; }, function (e) { return { texte: "", source: "rien", souci: String((e && e.message) || "Lecture impossible") }; });
        }
        return texteLu.then(function (e) {
          e.qr = qr;
          // Seconde recherche, zone par zone : seulement si le texte montre un bulletin de QR-facture (ou si rien n'a pu être lu)
          var flou = e.infos && typeof e.infos.confiance === "number" && e.infos.confiance < CONFIANCE_MIN;
          if (qr || !d.images.length || (e.texte && !flou && !BULLETIN.test(bas(e.texte)))) return e;
          suivi("Recherche de la QR-facture, de plus près…");
          return lireQR(d.images, { profond: true }).catch(function () { return null; }).then(function (b2) { e.qr = b2 ? qrFacture(b2) : null; return e; });
        });
      });
    }).then(function (e) {
      var p = classer(e, options.contexte);
      if (e.qr) p.source = e.source === "pdf" ? "pdf" : "qr";
      else if (e.source === "rien" && !e.texte) p.source = "rien";
      if (e.souci) p.souci = e.souci;
      return p;
    });
  }

  global.OrigamiClasser = { version: VERSION, lire: lire, classer: classer, qrFacture: qrFacture, lireQR: lireQR, lirePdf: lirePdf,
    categories: CATEGORIES.map(function (c) { return { id: c.id, lib: c.lib, compte: c.compte }; }),
    _interne: { echeanceDe: echeanceDe, numeroDe: numeroDe, ibanDe: ibanDe, ibansDe: ibansDe, ibanValide: ibanValide, referenceDe: referenceDe, referenceValide: referenceValide, societesDe: societesDe, nomSur: nomSur } };
})(typeof window !== "undefined" ? window : this);
