// Spectacle d'Origami (29.11.2026) : les écrans de Spectacle écrits par Origami lui-même, au lieu de l'écran de Diffusion
// dans un cadre. Sévane (29.11) : « Elle doit faire partie intégrante d'Origami. » Choix du même jour : réécrire écran par
// écran, chacun montré et validé avant de remplacer celui de Diffusion.
//
// Premier écran : Suivi des lieux (colonnes par étape, glisser une carte, gestes de chaque carte, bilan), avec la fiche d'un
// lieu (coordonnées, spectacles, groupes, historique) et ses fenêtres (ajouter des contacts, refus, noter au journal).
// Les autres onglets (Candidatures, Dates, Dossier) ouvrent encore l'écran d'avant, en attendant leur tour.
//
// Les données ne bougent pas : elles restent dans le classeur de Diffusion (ou des modules Spectacle et Prospection d'un autre
// compte), lues et écrites par les MÊMES fonctions qu'aujourd'hui, par la même porte et le même jeton que Fichiers
// (pont.porte, liste fermée de demandes dans la page). Chaque écriture renvoie les données à jour, comme dans Diffusion.
// La copie gardée sur l'appareil est la même que celle de Diffusion : l'écran s'ouvre tout de suite, et le tableau de bord
// et Fichiers suivent.
//
// Les mails (écrire, relancer, envoyer le dossier, répondre) partent vers l'appli Boîte mail, avec les mêmes renseignements
// que Diffusion lui donne (destinataire, objet, spectacle, lieu, modèle, documents). Sans Boîte mail sur l'appareil, l'écran
// d'avant s'ouvre pour écrire (il a sa propre fenêtre d'écriture).
//
// La page donne un pont : window.OrigamiSpectacle.montrer(section, pont, compte, onglet).
(function () {
  "use strict";
  var P = null, racine = null, voile = null, menu = null, panneau = null;
  var D = {};   // par compte : { d: données, le, panne, enCours, file: [], tourne, serveur, relire }
  var S = { compte: "", onglet: "pipeline", cherche: "", groupe: "", refus: false, ouvertes: {}, glisse: "", fiche: null, modale: null };
  var ONGLETS = [["pipeline", "Suivi des lieux"], ["candidatures", "Candidatures"], ["sp-dates", "Dates"], ["dossier", "Dossier"]];
  var NATIFS = { pipeline: true };   // écrans déjà refaits ici ; les autres s'ouvrent dans l'écran d'avant
  var ETAPES = ["À contacter", "Dossier envoyé", "À relancer", "Intéressé", "Option", "Confirmé", "Déjà joué", "Refus"];
  var RANG_ETAPES = ["Refus", "À contacter", "Dossier envoyé", "À relancer", "Intéressé", "Option", "Confirmé", "Déjà joué"];
  var COULEURS_ETAPES = { "À contacter": "#9aa0a6", "Dossier envoyé": "#5b8def", "À relancer": "#e8a33a", "Intéressé": "#8e6bd8", "Option": "#2fa3a3", "Confirmé": "#2e9d5b", "Déjà joué": "#1f6e43", "Refus": "#c0504d" };
  var AVATARS = ["#7b3b5f", "#5a4a8a", "#b8763a", "#3a78b0", "#3f8f5a", "#8a5a3a", "#4a6f8a", "#9a4a4a"];
  var MAX_CARTES = 60;

  // ---------- Petits outils ----------
  function texte(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plat(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function message(e) { return String((e && e.message) || e || "").replace(/^Error:\s*/, "").slice(0, 220); }
  function dateFr(iso) { if (!iso) return ""; var p = String(iso).slice(0, 10).split("-"); return p.length === 3 ? p[2] + "." + p[1] + "." + p[0] : String(iso); }
  function pluriel(n, mot, motPluriel) { return n + " " + (n > 1 ? (motPluriel || mot + "s") : mot); }
  function isoJour(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function normaliserCle(t) { return String(t).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); }
  function idClient(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function lireMem(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function garderMem(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function petit() { return window.matchMedia("(max-width: 760px)").matches; }
  function avis(t, souci) { if (P) P.avis(t, souci); }
  function opt(liste, choisi, vide) { return (vide !== undefined ? '<option value="">' + texte(vide) + "</option>" : "") + liste.map(function (x) { return '<option' + (x === choisi ? " selected" : "") + ' value="' + texte(x) + '">' + texte(x) + "</option>"; }).join(""); }
  function initiales(t) { var m = String(t || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/[\s'-]+/).filter(Boolean); return ((m[0] || "?").charAt(0) + (m.length > 1 ? m[m.length - 1].charAt(0) : "")).toUpperCase(); }
  function teinte(t) { var h = 0; String(t || "").split("").forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return AVATARS[h % AVATARS.length]; }
  function formaterTelephone(v, pays) {
    var n = String(v || "").replace(/[^\d+]/g, "");
    if (/^00/.test(n)) n = "+" + n.slice(2);
    if (/^0\d{9}$/.test(n)) n = (pays === "France" ? "+33" : "+41") + n.slice(1);
    var m = n.match(/^\+41(\d{2})(\d{3})(\d{2})(\d{2})$/);
    if (m) return "+41 " + m.slice(1).join(" ");
    m = n.match(/^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/);
    if (m) return "+33 " + m.slice(1).join(" ");
    return String(v || "").trim();
  }
  var ICO = {
    actualiser: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    points: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
    fermer: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    fleche: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    crayon: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>'
  };

  // ---------- Les données du compte affiché ----------
  function etatDe(cid) { return D[cid] || (D[cid] = { d: null, le: 0, panne: "", enCours: false, file: [], tourne: false, serveur: null, relire: false }); }
  function dd() { var e = D[S.compte]; return e ? e.d : null; }
  function contacts() { var d = dd(); return (d && d.contacts) || []; }
  function projets() { var d = dd(); return (d && d.projets) || []; }
  function etapesProjet() { var d = dd(); return (d && d.etapesProjet && d.etapesProjet.length ? d.etapesProjet : ETAPES); }
  function aujourdhui() { var d = dd(); return (d && d.aujourdhui) || isoJour(new Date()); }
  function plusJours(n) { var x = new Date(aujourdhui() + "T12:00:00"); x.setDate(x.getDate() + n); return isoJour(x); }
  function nomComplet(c) { return [c.prenom, c.nom].filter(Boolean).join(" ") || c.email || "(sans nom)"; }
  function nomLieu(c) { return c.structure || nomComplet(c); }
  function cleContact(c) { var e = String((c && c.email) || "").trim().toLowerCase(); return e || (c && c.id ? "id:" + String(c.id).trim().toLowerCase() : "ligne:" + (c && c._ligne)); }
  function contactParCle(cle) { cle = String(cle || "").toLowerCase(); return contacts().filter(function (c) { return cleContact(c) === cle; })[0] || null; }
  function contactParLigne(l) { return contacts().filter(function (c) { return String(c._ligne) === String(l); })[0] || null; }
  function suiviDe() { var d = dd(); return (d && d.suivi) || []; }
  function suiviDuProjet(p) { return suiviDe().filter(function (s) { return s.projet === p; }); }
  function suiviDuContact(c) { var k = cleContact(c); return suiviDe().filter(function (s) { return s.cle === k; }); }
  function suiviDe1(p, cle) { return suiviDuProjet(p).filter(function (s) { return s.cle === cle; })[0] || null; }
  function projetParNom(n) { return projets().filter(function (p) { return p.nom === String(n || "").trim(); })[0] || null; }
  function cleChoix() { return "origami_spectacle_choisi@" + S.compte; }
  function projetCourant() { var n = lireMem(cleChoix()), ps = projets(); if (!n || !projetParNom(n)) n = ps[0] ? ps[0].nom : ""; return n; }
  function choisirSpectacle(n) { garderMem(cleChoix(), n); }
  function groupesDe(c) { return String((c && c.groupes) || "").split(/\s*[,;]\s*/).map(function (g) { return g.trim(); }).filter(Boolean); }
  function estArchive(c) { return !!String((c && c.archive) || "").trim(); }
  function tousLesGroupes() {
    var d = dd(), l = ((d && d.groupes) || []).slice();
    contacts().forEach(function (c) { groupesDe(c).forEach(function (g) { if (l.indexOf(g) < 0) l.push(g); }); });
    return l.sort(function (a, b) { return a.localeCompare(b, "fr"); });
  }
  function anciennesEtapes() { var d = dd(); return Object.keys((d && d.correspondanceEtapes) || {}); }
  function ancienneEtape(c) { return c && c.etape ? "avant : " + c.etape + (c.derniere_action ? " · " + String(c.derniere_action).slice(0, 4) : "") : ""; }
  function etapeContact(c) { var best = -1; suiviDuContact(c).forEach(function (s) { var r = RANG_ETAPES.indexOf(s.etape || "À contacter"); if (r > best) best = r; }); return best < 0 ? "" : RANG_ETAPES[best]; }
  function modeleParNomOuSemblable(nom, motif) { var d = dd(), l = (d && d.modeles) || []; return l.filter(function (m) { return String(m.nom) === nom; })[0] || (motif ? l.filter(function (m) { return motif.test(String(m.nom)); })[0] : null) || null; }
  function listes() { var d = dd(); return (d && d.listes) || {}; }

  // ---------- Lecture ----------
  function charger(cid, forcer) {
    var e = etatDe(cid);
    if (e.enCours) return;
    e.enCours = true;
    var avant = e.d ? Promise.resolve() : P.copie(cid).then(function (c) { if (c && c.donnees && c.donnees.contacts && !e.d) { e.d = c.donnees; e.le = c.le || 0; if (cid === S.compte) dessiner(); } }, function () {});
    avant.then(function () { return P.porte(cid, "donneesTableauDeBord", [!!forcer]); }).then(function (r) {
      e.enCours = false;
      if (!r || !r.contacts) { e.panne = "Réponse vide de l'appli du compte."; if (cid === S.compte) dessiner(); return; }
      if (e.tourne || e.file.length) { e.serveur = r; return; }   // un geste est en route : ses données arrivent avec lui
      e.d = r; e.le = Date.now(); e.panne = ""; P.garder(cid, r);
      if (cid === S.compte) { dessiner(); if (S.fiche) dessinerFiche(); }
    }, function (er) {
      e.enCours = false; e.panne = message(er) || "L'appli du compte ne répond pas.";
      if (cid === S.compte) dessiner();
    });
  }

  // ---------- Écritures : une à la fois, dans l'ordre, l'écran suit tout de suite ----------
  // Comme dans Diffusion : le geste s'affiche aussitôt (optimiste) ; les données du serveur ne remplacent l'écran que lorsque
  // la file est vide (sinon elles effaceraient les gestes pas encore faits).
  function ecrire(libelle, f, args, o) {
    var cid = S.compte, e = etatDe(cid);
    o = o || {};
    if (!e.d) { avis("Les données ne sont pas encore là.", true); return; }
    if (o.optimiste) { try { o.optimiste(e.d); } catch (x) {} }
    e.file.push({ libelle: libelle, f: f, args: args, o: o });
    dessiner(); if (S.fiche) dessinerFiche();
    suivante(cid);
  }
  function suivante(cid) {
    var e = etatDe(cid);
    if (e.tourne || !e.file.length) return;
    var t = e.file.shift();
    e.tourne = true; majOccupe();
    P.porte(cid, t.f, t.args).then(function (r) {
      e.tourne = false;
      if (r && r.contacts) e.serveur = r;
      if (t.o.apres) { try { t.o.apres(r); } catch (x) {} }
      else if (t.o.dire !== false) avis(t.libelle);
      fini(cid);
    }, function (er) {
      e.tourne = false;
      var m = message(er);
      if (/MODIFIE_ENTRE_TEMPS/.test(m) && t.o.forcer) conflit(cid, t);
      else { avis(t.libelle + " : pas enregistré. " + m.replace(/^MODIFIE_ENTRE_TEMPS\s*:\s*/, ""), true); e.relire = true; }
      fini(cid);
    });
  }
  function fini(cid) {
    var e = etatDe(cid);
    if (e.file.length) { majOccupe(); suivante(cid); return; }
    if (e.serveur) { e.d = e.serveur; e.serveur = null; e.le = Date.now(); e.panne = ""; P.garder(cid, e.d); }
    majOccupe();
    if (cid === S.compte) { dessiner(); if (S.fiche) dessinerFiche(); }
    if (e.relire) { e.relire = false; charger(cid, true); }   // un geste refusé : l'écran revient à ce que dit le classeur
  }
  function conflit(cid, t) {
    demander("Modifié ailleurs entre-temps", "Cette fiche a été modifiée sur un autre appareil depuis que tu l'as ouverte. Tu peux garder ce qui est dans le classeur, ou enregistrer quand même ce que tu viens de faire.", [
      { nom: "Garder le classeur", faire: function () { charger(cid, true); } },
      { nom: "Enregistrer quand même", fort: true, faire: function () { var e = etatDe(cid); e.file.unshift({ libelle: t.libelle, f: t.f, args: t.o.forcer(t.args), o: Object.assign({}, t.o, { forcer: null }) }); suivante(cid); } }
    ]);
  }
  function majOccupe() {
    if (!racine) return;
    var e = D[S.compte], n = e ? e.file.length + (e.tourne ? 1 : 0) : 0, z = racine.querySelector(".sp-occupe");
    if (z) { z.hidden = !n; z.textContent = n > 1 ? n + " enregistrements en cours…" : "Enregistrement…"; }
  }

  // ---------- Gestes sur le suivi ----------
  function changerEtape(projet, cle, etape, refus) {
    var s = suiviDe1(projet, cle), c = contactParCle(cle);
    if (s && s.etape === etape) return;
    if (etape === "Refus" && !refus) { demanderRefus(c, projet, function (r) { changerEtape(projet, cle, etape, r); }); return; }
    ecrire("« " + projet + " » · " + etape + " : " + (c ? nomLieu(c) : cle), "changerEtapeSuivi", [projet, cle, etape, refus || null, { modifie: s ? s.modifie : undefined }], {
      forcer: function (a) { a = a.slice(); a[4] = Object.assign({}, a[4] || {}, { forcer: true }); return a; },
      optimiste: function (d) {
        var x = (d.suivi || []).filter(function (y) { return y.projet === projet && y.cle === cle; })[0];
        if (x) { x.etape = etape; x.date = d.aujourdhui; if (refus) { x.motifRefus = refus.motif || ""; x.recontacter = refus.recontacter || ""; } }
        else (d.suivi = d.suivi || []).push({ _ligne: -Date.now(), cle: cle, contact: c ? nomComplet(c) : cle, structure: c ? c.structure || "" : "", projet: projet, etape: etape, date: d.aujourdhui });
      }
    });
  }
  function retirerDuSuivi(projet, cle) {
    var c = contactParCle(cle), nom = c ? nomLieu(c) : cle;
    demander("Retirer du spectacle ?", "« " + nom + " » ne sera plus suivi pour « " + projet + " ». Sa fiche reste dans Contacts.", [
      { nom: "Annuler" },
      { nom: "Retirer", fort: true, faire: function () { ecrire("Retiré de « " + projet + " » : " + nom, "retirerDuSuivi", [projet, cle], { optimiste: function (d) { d.suivi = (d.suivi || []).filter(function (x) { return !(x.projet === projet && x.cle === cle); }); } }); } }
    ]);
  }

  // ---------- Mails : par l'appli Boîte mail ----------
  function ecrireMail(c, o) {
    o = o || {};
    if (o.mode !== "relancer" && (!c || !c.email)) { avis("Ce lieu n'a pas d'adresse e-mail.", true); return; }
    var demande = { geste: "ecrire", mode: o.mode === "relancer" ? "relancer" : "nouveau", a: c && c.email ? String(c.email) : "", objet: o.objet || "", spectacle: o.projet || "", lieu: c && c.structure ? String(c.structure) : "",
      conversation: o.conversation || "", modele: o.modele || "", pieces: (o.pieces || []).filter(Boolean) };
    P.mail(S.compte, demande).then(function (ok) { if (!ok) sansBoite(); });
  }
  function sansBoite() {
    demander("Écrire depuis l'écran d'avant", "La Boîte mail n'est pas ouverte sur cet appareil. Pour écrire ce mail avec le modèle et les documents du spectacle, ouvre l'écran d'avant de Spectacle : il a sa propre fenêtre d'écriture.", [
      { nom: "Annuler" }, { nom: "Ouvrir l'écran d'avant", fort: true, faire: function () { P.ancien(S.compte, "pipeline"); } }
    ]);
  }
  function relancer(c, projet) {
    if (!c || !c.email) { avis("Ce lieu n'a pas d'adresse e-mail.", true); return; }
    var m = modeleParNomOuSemblable("", /relance/i);
    avis("Recherche du dernier mail envoyé à " + c.email + "…");
    P.porte(S.compte, "filDeRelance", [c.email, projet || ""]).then(function (r) {
      if (r && r.fil) ecrireMail(c, { mode: "relancer", conversation: String(r.fil), objet: "Re: " + String(r.objet || "").replace(/^(re|tr|fwd?)\s*:\s*/i, ""), projet: projet || "", modele: m ? m.nom : "" });
      else { ecrireMail(c, { projet: projet || "", objet: m ? m.objet : "", modele: m ? m.nom : "" }); avis("Aucun mail précédent trouvé dans l'historique : nouveau mail."); }
    }, function (er) { avis("Relance : " + message(er), true); });
  }
  function repondre(fil) { if (fil) P.conversation(S.compte, String(fil)); }

  // Action suggérée sur chaque carte (la même que dans Diffusion)
  function reponseDe(s) { var d = dd(); return ((d && d.reponsesATraiter) || []).filter(function (r) { return String(r.email || "").toLowerCase() === s.cle; })[0] || null; }
  function suggestionPour(s) {
    var auj = aujourdhui(), rep = reponseDe(s);
    if (rep) return { texte: "Répondre", faire: "repondre", fil: rep.filReponse || rep.fil || "" };
    if (s.etape === "À contacter") return { texte: "Envoyer le dossier", faire: "dossier" };
    if ((s.etape === "Dossier envoyé" || s.etape === "À relancer") && s.relance && s.relance <= auj) return { texte: "Relancer", faire: "relancer" };
    if (s.etape === "Intéressé") return { texte: "Proposer des dates", faire: "ecrire" };
    if (s.etape === "Option") return { texte: "Confirmer l'option", faire: "ecrire" };
    if (s.etape === "Confirmé") return { texte: "Envoyer la fiche technique", faire: "technique" };
    if (s.etape === "Refus" && s.recontacter) return { texte: "À recontacter le " + dateFr(s.recontacter), faire: null };
    return null;
  }
  function faireSuggestion(cle) {
    var p = projetCourant(), s = suiviDe1(p, cle), c = contactParCle(cle), g = s && suggestionPour(s);
    if (!g || !c) { avis("Contact introuvable.", true); return; }
    if (g.faire === "repondre") return repondre(g.fil);
    if (g.faire === "relancer") return relancer(c, p);
    var sp = projetParNom(p), m = sp && sp.modele ? modeleParNomOuSemblable(sp.modele) : null, docs = (sp && sp.documents) || [];
    if (g.faire === "dossier") return ecrireMail(c, { projet: p, objet: m ? m.objet : "", modele: m ? m.nom : "", pieces: docs.filter(function (x) { return x.parDefaut; }).map(function (x) { return x.nom; }) });
    if (g.faire === "technique") { var ft = docs.filter(function (x) { return /technique/i.test(x.nom); })[0]; return ecrireMail(c, { projet: p, pieces: ft ? [ft.nom] : [] }); }
    ecrireMail(c, { projet: p });
  }

  // ---------- Dessin ----------
  function dessiner() {
    if (!racine || racine.hidden || !P) return;
    var cid = S.compte, e = D[cid], d = e && e.d;
    if (!cid) { racine.innerHTML = '<div class="sp"><div class="sp-info"><h1>Spectacle</h1><p>Choisis un compte dans le volet.</p></div></div>'; return; }
    if (!d) {
      var acces = e && /ACCES/.test(e.panne);
      racine.innerHTML = '<div class="sp"><div class="sp-info"><h1>Spectacle</h1><p>' + (e && e.panne ? (acces ? "Spectacle n'est pas encore ouvert sur cet appareil pour ce compte." : "Pas lu : " + texte(e.panne)) : "Lecture des spectacles…") + "</p>" +
        (e && e.panne ? '<div class="sp-actions"><button class="bouton" data-sp="relire">Réessayer</button><button class="bouton" data-sp="ancien">Ouvrir l\'écran d\'avant</button></div>' : "") + "</div></div>";
      return;
    }
    var defX = 0, defY = racine.scrollTop, k = racine.querySelector(".sp-kanban"), foyer = document.activeElement && document.activeElement.id === "spCherche";
    if (k) defX = k.scrollLeft;
    var ps = projets(), p = projetCourant();
    var h = '<div class="sp">';
    h += '<header class="sp-tete"><div class="sp-titre"><h1>Spectacle</h1>' + (d.aujourdhui ? '<span class="sp-au">au ' + dateFr(d.aujourdhui) + "</span>" : "") + '<span class="sp-occupe" hidden></span></div>' +
      '<button class="bouton" data-sp="actualiser" title="Relire le classeur">' + ICO.actualiser + "<span>Actualiser</span></button></header>";
    h += '<div class="sp-choix">' + (ps.length ? '<select id="spChoix" aria-label="Spectacle">' + opt(ps.map(function (x) { return x.nom; }), p) + "</select>" : "<b>Aucun spectacle</b>") +
      (ps.length ? '<button class="bouton fort" data-sp="infos">Gérer les infos</button>' : '<button class="bouton fort" data-sp="nouveau">+ Nouveau spectacle</button>') +
      '<button class="bouton" data-sp="actions" aria-haspopup="menu">' + ICO.points + "<span>Actions</span></button></div>";
    h += '<nav class="sp-onglets" role="tablist">' + ONGLETS.map(function (o) { return '<button role="tab" data-onglet="' + o[0] + '" aria-selected="' + (S.onglet === o[0]) + '">' + texte(o[1]) + "</button>"; }).join("") + "</nav>";
    h += '<div class="sp-corps">' + corpsPipeline(p) + "</div></div>";
    racine.innerHTML = h;
    majOccupe();
    var k2 = racine.querySelector(".sp-kanban"); if (k2) k2.scrollLeft = defX;
    racine.scrollTop = defY;
    if (foyer) { var c = document.getElementById("spCherche"); if (c) { c.focus(); try { c.setSelectionRange(c.value.length, c.value.length); } catch (x) {} } }
  }

  function bilanHtml(p) {
    var d = dd(), b = ((d && d.bilans) || {})[p];
    if (!p || !b) return "";
    var pe = b.parEtape || {};
    return '<div class="sp-bilan">' + [[b.lieux, "lieux suivis"], [b.contactes, "contactés"], [b.relances, "relancés"], [b.reponses, "ont répondu"], [pe["Intéressé"] || 0, "intéressés"], [pe["Option"] || 0, "options"], [pe["Confirmé"] || 0, "confirmés"], [pe["Déjà joué"] || 0, "déjà joué"]]
      .map(function (x) { return "<span><b>" + (Number(x[0]) || 0) + "</b> " + x[1] + "</span>"; }).join("") + "</div>";
  }
  function lignesKanban(p) {
    var g = S.groupe, q = plat(S.cherche.trim());
    return suiviDuProjet(p).map(function (s) { return { s: s, c: contactParCle(s.cle) }; }).filter(function (x) {
      if (g && (!x.c || groupesDe(x.c).indexOf(g) < 0)) return false;
      if (q && plat([x.s.contact, x.s.structure, x.c ? x.c.ville : "", x.s.cle].join(" ")).indexOf(q) < 0) return false;
      return true;
    });
  }
  function carteHtml(x, e, relances) {
    var c = x.c, s = x.s, relancer = relances[s.cle] && /envoy|relancer/i.test(e), g = suggestionPour(s);
    var sous = [s.structure ? s.contact : "", c && c.ville].filter(Boolean).join(" · ");
    return '<article class="sp-carte' + (relancer ? " a-relancer" : "") + (s._ligne < 0 ? " en-route" : "") + '" draggable="true" data-cle="' + texte(s.cle) + '" tabindex="0">' +
      '<div class="sp-carte-haut"><b>' + texte(s.structure || s.contact || s.cle) + '</b><button class="sp-rond" data-rond="' + texte(s.cle) + '" aria-label="Actions" draggable="false">' + ICO.points + "</button></div>" +
      (sous ? "<small>" + texte(sous) + "</small>" : "") +
      (s.dernierMail ? "<small>Dernier mail : " + dateFr(s.dernierMail) + "</small>" : "") +
      (relancer ? '<small class="sp-alerte">À relancer</small>' : "") +
      (c && c.etape ? '<small class="sp-avant">' + texte(ancienneEtape(c)) + "</small>" : "") +
      (g ? (g.faire ? '<button class="sp-suggestion" data-suggestion="' + texte(s.cle) + '" draggable="false">' + ICO.fleche + texte(g.texte) + "</button>" : '<small class="sp-doux">' + texte(g.texte) + "</small>") : "") +
      "</article>";
  }
  function corpsPipeline(p) {
    if (!NATIFS.pipeline) return "";
    var d = dd(), tous = suiviDuProjet(p);
    var h = '<div class="sp-barre"><button class="bouton fort" data-sp="ajouter">' + ICO.plus + "<span>Ajouter des contacts</span></button>" +
      '<input type="search" id="spCherche" placeholder="Filtrer les cartes" value="' + texte(S.cherche) + '">' +
      '<select id="spGroupe" aria-label="Groupe">' + opt(tousLesGroupes(), S.groupe, "Tous les groupes") + "</select>" +
      '<label class="sp-case"><input type="checkbox" id="spRefus"' + (S.refus ? " checked" : "") + "> Afficher « Refus »</label></div>";
    if (!p) return h.replace('data-sp="ajouter"', 'data-sp="ajouter" disabled') + '<div class="sp-vide"><b>Aucun spectacle.</b><span>Crée ton spectacle avec « Gérer les infos », puis ajoute-y des lieux à suivre.</span></div>';
    h += (petit() ? "" : '<p class="sp-aide">Glisse une carte pour changer son étape dans ce spectacle.</p>') +
      '<p class="sp-compte">' + pluriel(tous.length, "lieu suivi", "lieux suivis") + " pour « " + texte(p) + " »</p>" + bilanHtml(p);
    if (!tous.length) return h + '<div class="sp-vide"><b>Le suivi de « ' + texte(p) + ' » est vide.</b><span>Ajoute les lieux que tu veux démarcher pour ce spectacle : ils arrivent dans « À contacter ». L\'ancienne étape de chaque contact reste visible en petit.</span><button class="bouton fort" data-sp="ajouter">' + ICO.plus + "<span>Ajouter des contacts</span></button></div>";
    var lignes = lignesKanban(p), relances = {};
    ((d && d.relances) || []).forEach(function (r) { if (r.jours <= 0) relances[cleContact(r.contact || {})] = true; });
    var colonnes = etapesProjet().filter(function (e) { return S.refus || e !== "Refus"; });
    var par = colonnes.map(function (e) { return { nom: e, liste: lignes.filter(function (x) { return (x.s.etape || "À contacter") === e; }) }; });
    if (petit()) {
      var total = par.reduce(function (n, e) { return n + e.liste.length; }, 0);
      h += '<div class="sp-liste-etapes">' + (total ? '<div class="sp-repartition" role="list">' + par.filter(function (e) { return e.liste.length; }).map(function (e) { return '<button role="listitem" data-aller="' + texte(e.nom) + '" style="flex:' + e.liste.length + ";background:" + (COULEURS_ETAPES[e.nom] || "#999") + '" title="' + texte(e.nom + " : " + e.liste.length) + '" aria-label="' + texte(e.nom + " : " + e.liste.length) + '"></button>'; }).join("") + "</div>" : "");
      h += par.map(function (e) {
        var n = e.liste.length, ouvert = !!S.ouvertes[e.nom] && n;
        return '<section class="sp-etape' + (n ? "" : " sp-nul") + (ouvert ? " ouverte" : "") + '" data-colonne="' + texte(e.nom) + '"><button class="sp-etape-tete" data-plier="' + texte(e.nom) + '"' + (n ? "" : " disabled") + ' aria-expanded="' + !!ouvert + '"><span class="sp-pastille" style="background:' + (COULEURS_ETAPES[e.nom] || "#999") + '"></span><b>' + texte(e.nom) + '</b><span class="sp-nb">' + n + '</span><span class="sp-chevron" aria-hidden="true">' + (ouvert ? "▾" : "▸") + "</span></button>" +
          (ouvert ? '<div class="sp-cartes">' + e.liste.slice(0, MAX_CARTES).map(function (x) { return carteHtml(x, e.nom, relances); }).join("") + (n > MAX_CARTES ? '<small class="sp-doux">+ ' + (n - MAX_CARTES) + " autres (utilise le filtre)</small>" : "") + "</div>" : "") + "</section>";
      }).join("") + "</div>";
      return h;
    }
    h += '<div class="sp-kanban">' + par.map(function (e) {
      return '<section class="sp-colonne' + (/jou|confirm/i.test(e.nom) ? " sombre" : "") + '" data-colonne="' + texte(e.nom) + '"><header><span class="sp-pastille" style="background:' + (COULEURS_ETAPES[e.nom] || "#999") + '"></span><b>' + texte(e.nom) + "</b><span>" + e.liste.length + '</span></header><div class="sp-cartes">' +
        e.liste.slice(0, MAX_CARTES).map(function (x) { return carteHtml(x, e.nom, relances); }).join("") +
        (e.liste.length > MAX_CARTES ? '<small class="sp-doux">+ ' + (e.liste.length - MAX_CARTES) + " autres (utilise le filtre)</small>" : "") +
        (e.liste.length ? "" : '<p class="sp-col-vide">Aucun lieu</p>') + "</div></section>";
    }).join("") + "</div>";
    return h;
  }

  // ---------- Menus ----------
  function fermerMenu() { if (menu) { menu.remove(); menu = null; } }
  function ouvrirMenu(actions, ancre, titre) {
    fermerMenu();
    var groupe = "", h = titre ? '<p class="sp-menu-titre">' + texte(titre) + "</p>" : "";
    actions.filter(Boolean).forEach(function (a, i) {
      if (groupe && a.groupe !== groupe) h += '<hr class="sp-menu-trait">';
      groupe = a.groupe || groupe;
      h += '<button role="menuitem" data-menu="' + i + '"' + (a.raison ? " disabled" : "") + (a.danger ? ' class="danger"' : "") + "><span>" + texte(a.texte) + "</span>" + (a.raison || a.aide ? "<small>" + texte(a.raison || a.aide) + "</small>" : "") + "</button>";
    });
    menu = document.createElement("div");
    menu.className = "sp-menu"; menu.setAttribute("role", "menu"); menu.innerHTML = h;
    var liste = actions.filter(Boolean);
    menu.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-menu]"); if (!b || b.disabled) return;
      ev.stopPropagation();
      var a = liste[Number(b.getAttribute("data-menu"))];
      fermerMenu();
      if (a && a.action) a.action();
    });
    document.body.appendChild(menu);
    var r = ancre.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    var x = Math.min(Math.max(8, r.right - mw), vw - mw - 8), y = r.bottom + 4;
    if (y + mh > vh - 8) y = Math.max(8, r.top - mh - 4);
    if (petit()) { menu.classList.add("sp-menu-bas"); }
    else { menu.style.left = x + "px"; menu.style.top = y + "px"; }
    var premier = menu.querySelector("button:not([disabled])"); if (premier) try { premier.focus(); } catch (e) {}
  }
  document.addEventListener("click", function (ev) { if (menu && !menu.contains(ev.target)) fermerMenu(); }, true);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") { if (menu) fermerMenu(); else if (S.modale) fermerModale(); else if (S.fiche && panneau && !panneau.hidden) fermerFiche(); } });

  function actionsCarte(cle) {
    var c = contactParCle(cle), projet = projetCourant(), s = suiviDe1(projet, cle);
    if (!c) return [{ texte: "Ce contact n'est plus dans Contacts", groupe: "voir", raison: "actualise la page" }];
    return [
      { texte: "Ouvrir la fiche", groupe: "voir", action: function () { ouvrirFiche(c); } },
      { texte: "Relancer", groupe: "agir", raison: c.email ? "" : "pas d'adresse e-mail", action: function () { relancer(c, projet); } },
      { texte: "Écrire", groupe: "agir", raison: c.email ? "" : "pas d'adresse e-mail", action: function () { ecrireMail(c, { projet: projet }); } },
      { texte: "Noter au Journal", groupe: "agir", action: function () { noterJournal(c, projet); } },
      { texte: "Changer l'étape", groupe: "agir", aide: s ? "actuelle : " + s.etape : "", action: function () {
        var ancre = racine.querySelector('[data-rond="' + cssEsc(cle) + '"]') || racine;
        setTimeout(function () { ouvrirMenu(etapesProjet().map(function (x) { return { texte: x, groupe: "agir", raison: s && s.etape === x ? "étape actuelle" : "", action: function () { changerEtape(projet, cle, x); } }; }), ancre, "Étape"); }, 0);
      } },
      { texte: "Retirer de « " + projet + " »", groupe: "ranger", aide: "la fiche du lieu reste", action: function () { retirerDuSuivi(projet, cle); } }
    ];
  }
  function cssEsc(s) { return String(s).replace(/["\\]/g, "\\$&"); }
  function actionsSpectacle() {
    var p = projetParNom(projetCourant()), r = p ? "" : "aucun spectacle", cid = S.compte;
    return [
      { texte: "Gérer les infos", groupe: "agir", raison: r, aide: "dans l'écran d'avant", action: function () { P.ancien(cid, "dossier"); } },
      { texte: "Gérer les fichiers", groupe: "agir", raison: r, aide: "aperçu, versions, variantes", action: function () { P.fichiers(cid, p.id || p.nom); } },
      { texte: "+ Nouveau spectacle", groupe: "agir", aide: "dans l'écran d'avant", action: function () { P.ancien(cid, "dossier"); } },
      { texte: "Importer de la compta", groupe: "agir", aide: "dans l'écran d'avant", action: function () { P.ancien(cid, "dossier"); } },
      { texte: "Renommer", groupe: "agir", raison: r, aide: "dans l'écran d'avant", action: function () { P.ancien(cid, "dossier"); } },
      { texte: "Exporter (CSV)", groupe: "ranger", raison: p && suiviDuProjet(p.nom).length ? "" : "aucun lieu suivi", aide: "suivi des lieux", action: function () { exporterCsv(p.nom); } },
      { texte: "Dans le classeur", groupe: "ranger", raison: r, aide: "onglet « Bilan »", action: function () { bilanClasseur(p.nom); } },
      { texte: "Supprimer", groupe: "supprimer", raison: r, aide: "dans l'écran d'avant", action: function () { P.ancien(cid, "dossier"); } }
    ];
  }
  function exporterCsv(p) {
    var lignes = [["Lieu", "Contact", "Étape", "Depuis le", "Dernier mail", "Prochaine relance", "Motif refus", "Recontacter le"]].concat(suiviDuProjet(p).map(function (s) {
      return [s.structure, s.contact, s.etape, s.date, s.dernierMail, s.relance, s.motifRefus || "", s.recontacter || ""];
    }));
    var csv = "\ufeff" + lignes.map(function (l) { return l.map(function (v) { v = String(v == null ? "" : v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(";"); }).join("\r\n");
    try {
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = "Bilan " + p + ".csv";
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      avis("Bilan téléchargé (si rien ne se passe, utilise « Dans le classeur »).");
    } catch (x) { avis("Téléchargement impossible ici : utilise « Dans le classeur ».", true); }
  }
  function bilanClasseur(p) {
    avis("Bilan de « " + p + " » : écriture dans le classeur…");
    P.porte(S.compte, "exporterBilan", [p]).then(function (r) {
      if (r && r.url) { avis("Bilan écrit dans l'onglet « Bilan » (" + pluriel(Number(r.lignes) || 0, "lieu") + ")."); P.dehors(r.url); }
      else avis("Bilan écrit dans l'onglet « Bilan ».");
    }, function (er) { avis("Bilan : " + message(er), true); });
  }

  // ---------- Fenêtres (modales) ----------
  function ouvrirModale(titre, corps, boutons, large) {
    fermerModale();
    if (!voile) { voile = document.createElement("div"); voile.className = "sp-voile"; voile.hidden = true; document.body.appendChild(voile); voile.addEventListener("click", function (ev) { if (ev.target === voile) fermerModale(); }); }
    S.modale = { boutons: boutons };
    voile.innerHTML = '<div class="sp-feuille' + (large ? " large" : "") + '" role="dialog" aria-modal="true" aria-label="' + texte(titre) + '"><header><h2>' + texte(titre) + '</h2><button class="sp-pic" data-modale="fermer" aria-label="Fermer">' + ICO.fermer + '</button></header><div class="sp-feuille-corps">' + corps + '</div><footer>' +
      boutons.map(function (b, i) { return '<button class="bouton' + (b.fort ? " fort" : "") + (b.danger ? " danger" : "") + '" data-modale="' + i + '"' + (b.id ? ' id="' + b.id + '"' : "") + ">" + texte(b.nom) + "</button>"; }).join("") + "</footer></div>";
    voile.hidden = false;
    voile.onclick = function (ev) {
      var b = ev.target.closest("[data-modale]"); if (!b) return;
      var k = b.getAttribute("data-modale");
      if (k === "fermer") { fermerModale(); return; }
      var x = S.modale && S.modale.boutons[Number(k)]; if (!x) return;
      if (x.faire) { if (x.faire() === false) return; }
      fermerModale();
    };
    var f = voile.querySelector(".sp-feuille-corps input, .sp-feuille-corps textarea, .sp-feuille-corps select"); if (f) setTimeout(function () { try { f.focus(); } catch (e) {} }, 30);
    return voile.querySelector(".sp-feuille-corps");
  }
  function fermerModale() { if (voile) { voile.hidden = true; voile.innerHTML = ""; voile.onclick = null; } S.modale = null; }
  function demander(titre, msg, boutons) {
    ouvrirModale(titre, "<p>" + texte(msg) + "</p>", boutons.map(function (b) { return { nom: b.nom, fort: b.fort, danger: b.danger, faire: b.faire }; }));
  }
  function el(id) { return document.getElementById(id); }

  // Refus : motif et date à laquelle recontacter (« saison prochaine »)
  function demanderRefus(c, projet, suite) {
    var corps = ouvrirModale("Refus" + (c ? " : " + nomLieu(c) : ""), '<p class="sp-aide-f">Pour « ' + texte(projet) + ' ». Le lieu revient dans le tableau de bord à la date choisie.</p>' +
      '<label class="sp-champ">Motif (facultatif)<input type="text" id="rfMotif" placeholder="ex. programmation complète, pas de jeune public…"></label>' +
      '<div class="sp-barre-f"><button class="bouton" data-rf="180">Dans 6 mois</button><button class="bouton" data-rf="365">Saison prochaine</button><button class="bouton" data-rf="">Jamais</button></div>' +
      '<label class="sp-champ">Recontacter le<input type="date" id="rfDate" value="' + plusJours(365) + '"></label>',
      [{ nom: "Annuler", faire: function () { dessiner(); } }, { nom: "Noter le refus", fort: true, faire: function () { var r = { motif: el("rfMotif").value.trim(), recontacter: el("rfDate").value }; setTimeout(function () { suite(r); }, 0); } }]);
    corps.addEventListener("click", function (ev) { var b = ev.target.closest("[data-rf]"); if (b) el("rfDate").value = b.getAttribute("data-rf") ? plusJours(Number(b.getAttribute("data-rf"))) : ""; });
  }

  // « + Ajouter des contacts » : recherche, groupe, ancienne étape, sélection ; ils arrivent en « À contacter ».
  function ajouterContacts() {
    var projet = projetCourant();
    if (!projet) { avis("Crée d'abord un spectacle.", true); return; }
    var deja = {}, coches = {};
    suiviDuProjet(projet).forEach(function (s) { deja[s.cle] = true; });
    var corps = ouvrirModale("Ajouter des contacts à « " + projet + " »",
      '<div class="sp-barre-f"><input type="search" id="acCherche" placeholder="Nom, structure, ville, email"><select id="acGroupe" aria-label="Groupe">' + opt(tousLesGroupes(), "", "Tous les groupes") + "</select>" +
      '<select id="acEtape" aria-label="Ancienne étape">' + opt(anciennesEtapes(), "", "Toutes les anciennes étapes") + "</select></div>" +
      '<div class="sp-barre-f"><button class="bouton" id="acTout">Cocher les contacts affichés</button><span class="sp-doux" id="acCompte"></span></div><div class="sp-liste-f" id="acListe"></div>',
      [{ nom: "Annuler" }, { nom: "Ajouter", fort: true, faire: function () {
        var cibles = Object.keys(coches).map(contactParLigne).filter(function (c) { return c && c._ligne > 0; });
        if (!cibles.length) { avis("Coche au moins un contact.", true); return false; }
        ecrire(pluriel(cibles.length, "contact ajouté", "contacts ajoutés") + " à « " + projet + " »", "ajouterAuSuivi", [projet, cibles.map(function (c) { return { ligne: c._ligne, email: c.email || "" }; })], {
          optimiste: function (d) { cibles.forEach(function (c) { (d.suivi = d.suivi || []).push({ _ligne: -Date.now(), cle: cleContact(c), contact: nomComplet(c), structure: c.structure || "", projet: projet, etape: "À contacter", date: d.aujourdhui }); }); },
          apres: function (r) { if (r && r.ajoutes !== undefined) avis(pluriel(r.ajoutes, "contact ajouté", "contacts ajoutés") + " au suivi de « " + projet + " »."); }
        });
      } }], true);
    function liste() {
      var q = plat(el("acCherche").value.trim()), g = el("acGroupe").value, e = el("acEtape").value;
      return contacts().filter(function (c) {
        if (c._ligne < 0 || estArchive(c)) return false;
        if (g && groupesDe(c).indexOf(g) < 0) return false;
        if (e && c.etape !== e) return false;
        if (q && plat([c.prenom, c.nom, c.structure, c.ville, c.email].join(" ")).indexOf(q) < 0) return false;
        return true;
      });
    }
    function rendre() {
      var l = liste();
      el("acListe").innerHTML = l.length ? l.slice(0, 400).map(function (c) {
        var dans = deja[cleContact(c)];
        return '<label class="sp-ligne-f' + (dans ? " bloque" : "") + '"><input type="checkbox" data-ac="' + c._ligne + '"' + (dans || coches[c._ligne] ? " checked" : "") + (dans ? " disabled" : "") + ">" +
          '<span class="sp-ligne-nom"><b>' + texte(nomLieu(c)) + "</b><small>" + texte([c.structure ? nomComplet(c) : "", c.ville].filter(Boolean).join(" · ") + (dans ? " · déjà dans le spectacle" : "")) + "</small></span>" +
          (c.etape ? '<span class="sp-badge">avant : ' + texte(c.etape) + "</span>" : "") + "</label>";
      }).join("") : '<p class="sp-doux" style="padding:10px">Aucun contact ne correspond.</p>';
      el("acCompte").textContent = pluriel(Object.keys(coches).length, "contact coché", "contacts cochés") + " · " + pluriel(l.length, "affiché", "affichés");
    }
    corps.addEventListener("input", function (ev) { if (/^ac(Cherche|Groupe|Etape)$/.test(ev.target.id)) rendre(); });
    corps.addEventListener("change", function (ev) {
      var x = ev.target.getAttribute && ev.target.getAttribute("data-ac");
      if (x) { if (ev.target.checked) coches[x] = true; else delete coches[x]; rendre(); }
      else if (/^ac(Groupe|Etape)$/.test(ev.target.id)) rendre();
    });
    corps.addEventListener("click", function (ev) { if (ev.target.id !== "acTout") return; liste().slice(0, 400).forEach(function (c) { if (!deja[cleContact(c)]) coches[c._ligne] = true; }); rendre(); });
    rendre();
  }

  // Noter au Journal : un appel, une note, une rencontre ; et, si on veut, la prochaine étape.
  function momentDansTexte(t) {
    t = String(t || "").toLowerCase();
    var auj = new Date(aujourdhui() + "T12:00:00"), mois = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    var d = null, mot = "", m;
    if ((m = t.match(/dans\s+(\d+|un|une|deux|trois|quatre|six)\s+(jours?|semaines?|mois)/))) {
      var n = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, six: 6 }[m[1]] || Number(m[1]); d = new Date(auj);
      if (/^jour/.test(m[2])) d.setDate(d.getDate() + n); else if (/^semaine/.test(m[2])) d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n);
      mot = m[0];
    } else if ((m = t.match(/(la semaine|le mois) prochaine?/))) {
      d = new Date(auj); if (/semaine/.test(m[1])) d.setDate(d.getDate() + 7); else { d.setMonth(d.getMonth() + 1); d.setDate(1); } mot = m[0];
    } else if ((m = t.match(new RegExp("(début|mi|fin|courant|en)[ -]+(" + mois.join("|") + ")|(" + mois.join("|") + ")\\b")))) {
      var nom = m[2] || m[3], i = mois.indexOf(nom), an = auj.getFullYear();
      if (i < auj.getMonth() || (i === auj.getMonth() && !/fin|mi/.test(m[1] || ""))) an++;
      var jour = /^fin/.test(m[1] || "") ? 25 : (/^mi/.test(m[1] || "") ? 15 : 1);
      d = new Date(an, i, jour, 12); mot = m[0];
    }
    return d ? { date: isoJour(d), texte: mot.trim() } : null;
  }
  function noterJournal(c, projet) {
    var noms = projets().map(function (p) { return p.nom; });
    var corps = ouvrirModale("Noter : " + nomLieu(c), '<div class="sp-champs"><label class="sp-champ">Quoi<select id="jnType"><option>Appel téléphonique</option><option>Note</option><option>Rencontre</option><option>Mail (hors appli)</option></select></label>' +
      '<label class="sp-champ">Spectacle<select id="jnProjet">' + opt(noms, projet || projetCourant(), "Aucun en particulier") + "</select></label>" +
      '<label class="sp-champ">Date<input type="date" id="jnDate" value="' + aujourdhui() + '"></label></div>' +
      '<label class="sp-champ">Ce qui s\'est dit<textarea id="jnTexte" rows="4" placeholder="ex. intéressé·e pour 2027, rappeler en janvier ; demande la fiche technique"></textarea></label>' +
      '<details class="sp-prochaine" id="jnProchaine"><summary>Prochaine étape (facultatif)</summary><div class="sp-champs"><label class="sp-champ large">À faire<input type="text" id="jnAfaire" placeholder="ex. envoyer la fiche technique, rappeler la programmatrice"></label>' +
      '<label class="sp-champ">Le<input type="date" id="jnLe" value="' + plusJours(7) + '"></label>' +
      '<div class="sp-champ">Où<label class="sp-case"><input type="radio" name="jnOu" value="Aujourd\'hui" checked> Rappel sur le tableau de bord</label><label class="sp-case"><input type="radio" name="jnOu" value="Agenda"> Dans l\'Agenda</label></div></div><small class="sp-doux" id="jnAide"></small></details>',
      [{ nom: "Annuler" }, { nom: "Noter", fort: true, faire: function () {
        var e = { id: idClient("J"), cle: cleContact(c), projet: el("jnProjet").value, type: el("jnType").value, date: el("jnDate").value, texte: el("jnTexte").value.trim() };
        var af = el("jnAfaire").value.trim();
        if (af) { if (!el("jnLe").value) { avis("Choisis la date de la prochaine étape.", true); return false; } e.afaire = af; e.le = el("jnLe").value; e.ou = (document.querySelector('[name="jnOu"]:checked') || {}).value || "Aujourd'hui"; }
        if (!e.texte) { el("jnTexte").focus(); avis("Écris quelques mots.", true); return false; }
        ecrire("Noté : " + nomLieu(c), "ajouterJournal", [e], { optimiste: function (d) { (d.journal = d.journal || []).push({ id: e.id, date: e.date, cle: e.cle, projet: e.projet, type: e.type, texte: e.texte, afaire: e.afaire || "", le: e.le || "", ou: e.ou || "", fait: "" }); } });
      } }]);
    var touche = false;
    corps.addEventListener("input", function (ev) {
      if (ev.target.id === "jnAfaire" || ev.target.id === "jnLe") { touche = true; return; }
      if (ev.target.id !== "jnTexte" || touche) return;
      var m = momentDansTexte(ev.target.value); if (!m) return;
      el("jnLe").value = m.date; if (!el("jnAfaire").value.trim()) el("jnAfaire").value = "Rappeler";
      el("jnProchaine").open = true;
      el("jnAide").textContent = "Proposé d'après « " + m.texte + " » : vérifie ou change avant de noter.";
    });
    setTimeout(function () { var t = el("jnTexte"); if (t) t.focus(); }, 60);
  }

  // ---------- La fiche d'un lieu (panneau à droite ; plein écran sur un téléphone) ----------
  function typeChamp(cle) {
    // Cachés dans la fiche (jamais écrits d'ici) : ce que Diffusion tient elle-même, plus l'identifiant, l'archivage (menu « Retirer
    // de la liste ») et les anciens groupes, qui ne se tapent pas à la main.
    if (cle === "spectacle" || cle === "etape" || cle === "etape_spectacles" || cle === "derniere_action" || cle === "prochaine_relance" || cle === "modifie_le" || cle === "id" || cle === "archive" || cle === "anciens_groupes") return "cache";
    if (cle === "pays") return "pays";
    if (cle === "canton") return "canton";
    if (cle === "npa") return "npa";
    if (cle === "telephone") return "tel";
    if (cle === "groupes") return "groupes";
    if (cle === "historique") return "historique";
    if (cle === "desinscrit") return "oui";
    if (cle === "region") return "region";
    if (cle === "type_de_structure") return "type";
    if (cle === "email") return "email";
    if (cle === "notes") return "notes";
    if (/date|relance|derniere_action|echeance/.test(cle)) return "date";
    return "texte";
  }
  function ficheContact() { var f = S.fiche; return f ? contactParLigne(f.ligne) : null; }
  function ouvrirFiche(c) {
    if (!c) return;
    if (c._ligne < 0) { avis("Ce contact est en cours d'enregistrement.", true); return; }
    if (S.fiche && S.fiche.modif && S.fiche.ligne !== c._ligne) { avis("Enregistre ou annule d'abord les changements de la fiche ouverte.", true); return; }
    S.fiche = { ligne: c._ligne, modif: false, tout: false, h: null, hCle: "", groupes: groupesDe(c) };
    dessinerFiche();
    chargerHistorique(c);
  }
  function fermerFiche() {
    if (S.fiche && S.fiche.modif) { demander("Fermer sans enregistrer ?", "Les changements de la fiche seront perdus.", [{ nom: "Continuer la fiche" }, { nom: "Fermer sans enregistrer", danger: true, faire: function () { S.fiche = null; dessinerFiche(); } }]); return; }
    S.fiche = null; dessinerFiche();
  }
  function chargerHistorique(c) {
    var f = S.fiche; if (!f || !c.email) return;
    var cid = S.compte, cle = cleContact(c);
    f.h = null; f.hCle = cle;
    P.porte(cid, "historiqueContact", [c.email]).then(function (h) { if (S.fiche && S.fiche.hCle === cle && S.compte === cid) { S.fiche.h = h || { projets: [], envois: [] }; majHistorique(); } }, function () { if (S.fiche && S.fiche.hCle === cle) { S.fiche.h = { projets: [], envois: [], panne: true }; majHistorique(); } });
  }
  function texteRemise(r) {
    if (!r) return "";
    var q = function (iso) { return iso ? "le " + dateFr(String(iso).slice(0, 10)) + " à " + String(iso).slice(11, 16).replace(":", "h") : ""; };
    if (r.etat === "non-remis") return "Revenu : message d'erreur de remise reçu " + q(r.nonRemis) + ". Vérifie l'adresse.";
    var t = [];
    if (r.etat === "parti") t.push("Parti " + q(r.envoye) + (r.actif ? " · pas encore ouvert" : " · sans suivi d'ouverture"));
    else { if (r.premiere) t.push("Ouvert " + q(r.premiere)); if (r.nb) t.push(r.nb > 1 ? r.nb + " ouvertures (dernière " + q(r.derniere) + ")" : "1 ouverture"); if (r.etat === "auto") t.push("juste après l'envoi : peut-être automatique"); if (r.reponse) t.push("a répondu " + q(r.reponse)); }
    return t.join(" · ");
  }
  function coches(r) { if (!r) return ""; var s = r.etat === "non-remis" ? "✗" : (r.etat === "parti" ? "✓" : "✓✓"); return ' <span class="sp-coches ' + (r.etat === "non-remis" ? "revenu" : r.etat === "parti" ? "" : "ouvert") + '" title="' + texte(texteRemise(r)) + '">' + s + "</span>"; }
  function historiqueHtml(c, h) {
    var d = dd(), items = [];
    (h ? h.envois || [] : []).forEach(function (e) {
      items.push({ date: e.date, projet: e.projet, quoi: (/^Envoy/i.test(e.statut) ? (e.source === "Gmail" ? "Mail envoyé depuis Gmail" : (/relance/i.test(e.modele || "") ? "Relance" : "Mail envoyé")) : e.statut) + (e.par ? " · par " + e.par : ""), detail: [e.objet || e.modele, e.campagne].filter(Boolean).join(" · ") + (e.ouvert && !e.remise ? " · ouvert" : ""), remise: e.remise, fil: e.fil });
      if (e.reponse) items.push({ date: e.reponse, projet: e.projet, quoi: "Réponse reçue", detail: e.objet || "", ok: true, fil: e.fil });
    });
    ((d && d.journal) || []).filter(function (j) { return j.cle === cleContact(c); }).forEach(function (j) { items.push({ date: j.date, projet: j.projet, quoi: j.type + (j.par ? " · par " + j.par : ""), detail: j.texte, note: true }); });
    items.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    return '<div class="sp-f-titre"><h3>Historique</h3><button class="bouton" data-f="noter">+ Noter un appel / une note</button></div>' +
      (items.length ? '<ul class="sp-journal">' + items.map(function (x) {
        return '<li class="' + (x.note ? "note" : (x.ok ? "ok" : "")) + '"><small>' + dateFr(String(x.date).slice(0, 10)) + (x.projet ? " · " + texte(x.projet) : "") + "</small><b>" + texte(x.quoi) + coches(x.remise) + "</b>" + (x.detail ? "<span>" + texte(x.detail) + "</span>" : "") +
          (x.fil ? '<span><button class="sp-lien" data-f-fil="' + texte(x.fil) + '">Répondre</button></span>' : "") + "</li>";
      }).join("") + "</ul>" : (h === null && c.email ? '<p class="sp-doux">Chargement…</p>' : '<p class="sp-doux">Rien pour l\'instant.</p>')) +
      (h === null && c.email && items.length ? '<p class="sp-doux">Chargement des envois…</p>' : "") + (h && h.panne ? '<p class="sp-doux">Les envois n\'ont pas pu être lus.</p>' : "");
  }
  function majHistorique() { var c = ficheContact(), z = panneau && panneau.querySelector("#spfHistorique"); if (c && z) z.innerHTML = historiqueHtml(c, S.fiche.h); }
  function champListe(id, liste, v, attr) {
    var connue = !v || liste.indexOf(v) >= 0;
    return '<select id="' + id + '" data-liste' + (attr || "") + '><option value="">—</option>' + opt(liste, v) + (!connue ? "<option selected>" + texte(v) + "</option>" : "") + '<option value="__autre__">Autre…</option></select>' +
      '<input type="text" id="' + id + '-autre" class="sp-autre" hidden placeholder="Saisir une autre valeur">';
  }
  function champsHtml(c) {
    var d = dd(), L = listes(), h = "", vides = 0, tout = S.fiche.tout, notes = "";
    (d.colonnesContacts || []).forEach(function (entete, i) {
      var cle = normaliserCle(entete), type = typeChamp(cle);
      if (type === "cache" || type === "groupes") return;
      var id = "spf-" + i, v = c[cle]; v = v === undefined || v === null ? "" : String(v);
      var champ;
      if (type === "pays") champ = champListe(id, L.pays || [], v, " data-pays");
      else if (type === "region") champ = champListe(id, L.regions || [], v);
      else if (type === "canton") champ = champListe(id, L.cantons || [], v);
      else if (type === "type") champ = champListe(id, L.types || [], v);
      else if (type === "npa") champ = '<input type="text" id="' + id + '" value="' + texte(v) + '" inputmode="numeric" placeholder="ex. 1205" data-npa>';
      else if (type === "tel") champ = '<input type="tel" id="' + id + '" value="' + texte(v) + '" placeholder="+41 22 123 45 67" data-tel>';
      else if (type === "oui") champ = '<select id="' + id + '"><option value="">Non</option><option' + (/^(oui|x|vrai|true|1)$/i.test(v) ? " selected" : "") + ">Oui</option></select>";
      else if (type === "date") champ = '<input type="date" id="' + id + '" value="' + texte(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "") + '">' + (v && !/^\d{4}-\d{2}-\d{2}$/.test(v) ? '<small class="sp-avert">Valeur actuelle non reconnue comme date : ' + texte(v) + "</small>" : "");
      else if (type === "notes") champ = '<textarea id="' + id + '" rows="4" placeholder="Ajouter une note">' + texte(v) + "</textarea>";
      else if (type === "historique") champ = '<textarea id="' + id + '" rows="3" placeholder="Une ligne par date : 12.05.2026 · Spectacle · lieu · prix de cession">' + texte(v) + '</textarea><small class="sp-doux">Rempli tout seul quand une date de spectacle est marquée « Jouée ».</small>';
      else champ = '<input type="' + (type === "email" ? "email" : "text") + '" id="' + id + '" value="' + texte(v) + '">';
      var siPays = type === "canton" || type === "npa" ? ' data-si-suisse="1"' : (type === "region" ? ' data-si-suisse="0"' : "");
      var vide = !v.trim();
      var ligne = '<label class="sp-f-champ' + (type === "notes" || type === "historique" ? " large" : "") + (vide && type !== "notes" ? " sp-nul" : "") + '"' + siPays + ' data-entete="' + i + '"><span>' + texte(entete) + (type === "historique" ? " (spectacles achetés)" : "") + "</span>" + champ + "</label>";
      if (type === "notes") { notes = ligne; return; }
      if (vide) vides++;
      h += ligne;
    });
    return '<div class="sp-f-champs' + (tout ? " tout" : "") + '">' + h + "</div>" + (vides ? '<button class="sp-lien" data-f="tout" aria-expanded="' + tout + '">' + (tout ? "Masquer les champs vides" : "+ " + pluriel(vides, "autre champ", "autres champs") + " à remplir") + "</button>" : "") + (notes ? '<div class="sp-f-champs tout">' + notes + "</div>" : "");
  }
  function groupesHtml() {
    var f = S.fiche, autres = tousLesGroupes().filter(function (g) { return f.groupes.indexOf(g) < 0; });
    return '<div class="sp-f-titre"><h3>Mes groupes</h3></div><div class="sp-puces">' + f.groupes.map(function (g, i) { return '<span class="sp-puce">' + texte(g) + '<button data-f-sans="' + i + '" aria-label="Retirer du groupe ' + texte(g) + '">×</button></span>'; }).join("") +
      (f.groupes.length ? "" : '<span class="sp-doux">Dans aucun groupe.</span>') + "</div>" +
      '<div class="sp-f-groupe"><select id="spfGroupe" aria-label="Ajouter à un groupe">' + opt(autres, "", "+ Ajouter à un groupe…") + '</select><input type="text" id="spfNouveau" placeholder="ou un nouveau groupe"></div>';
  }
  function spectaclesHtml(c) {
    var suivis = suiviDuContact(c), autres = projets().map(function (p) { return p.nom; }).filter(function (n) { return !suivis.some(function (s) { return s.projet === n; }); });
    return '<div class="sp-f-titre"><h3>Spectacles</h3></div>' + (suivis.length ? suivis.map(function (s) {
      return '<div class="sp-f-spectacle"><b>' + texte(s.projet) + '</b><select data-f-projet="' + texte(s.projet) + '" aria-label="Étape pour ' + texte(s.projet) + '">' + opt(etapesProjet(), s.etape || "À contacter") + "</select>" + (s.dernierMail ? '<small class="sp-doux">dernier mail : ' + dateFr(s.dernierMail) + "</small>" : "") + "</div>";
    }).join("") : '<p class="sp-doux">Suivi dans aucun spectacle pour l\'instant.</p>') +
      (autres.length ? '<div class="sp-f-spectacle"><select id="spfAjouter" aria-label="Ajouter à un spectacle">' + opt(autres, "", "+ Ajouter à un spectacle…") + "</select></div>" : "") +
      (c.etape ? '<p class="sp-doux">' + texte(ancienneEtape(c)) + " (étape d'avant les spectacles, gardée pour mémoire)</p>" : "");
  }
  function dessinerFiche() {
    if (!panneau) {
      panneau = document.createElement("div"); panneau.className = "sp-fiche-fond"; panneau.hidden = true; document.body.appendChild(panneau);
      panneau.addEventListener("click", clicFiche); panneau.addEventListener("input", saisieFiche); panneau.addEventListener("change", changeFiche);
      panneau.addEventListener("focusout", function (ev) {
        var t = ev.target;
        if (t.hasAttribute && t.hasAttribute("data-tel")) { var pays = paysFiche(); var v = formaterTelephone(t.value, pays); if (v !== t.value) { t.value = v; marquer(); } }
        if (t.hasAttribute && t.hasAttribute("data-npa") && t.value && paysFiche() === "Suisse" && !/^\d{4}$/.test(t.value.trim())) avis("Un NPA suisse compte 4 chiffres (ex. 1205).", true);
      });
    }
    var f = S.fiche, c = ficheContact();
    if (!f || !c || !racine || racine.hidden) { panneau.hidden = true; panneau.innerHTML = ""; if (f && !c && dd()) { S.fiche = null; avis("Ce contact n'est plus dans Contacts.", true); } return; }
    if (f.modif && panneau.querySelector(".sp-fiche")) { var zs = panneau.querySelector("#spfSpectacles"); if (zs) zs.innerHTML = spectaclesHtml(c); majHistorique(); panneau.hidden = false; return; }   // on garde ce qui est en train d'être tapé
    var sous = [c.structure ? nomComplet(c) : "", c.role, c.ville].filter(Boolean).join(" · "), tel = String(c.telephone || "").replace(/[^+0-9]/g, "");
    var h = '<aside class="sp-fiche" role="dialog" aria-label="Fiche ' + texte(nomLieu(c)) + '">' +
      '<header class="sp-f-tete"><span class="sp-avatar" style="background:' + teinte(nomLieu(c)) + '">' + texte(initiales(nomLieu(c))) + '</span><div class="sp-f-nom"><h2>' + texte(nomLieu(c)) + "</h2>" + (sous ? "<small>" + texte(sous) + "</small>" : "") + (estArchive(c) ? '<small class="sp-alerte">Retiré de la liste</small>' : "") + "</div>" +
      '<button class="sp-pic" data-f="plus" aria-label="Plus d\'actions">' + ICO.points + '</button><button class="sp-pic" data-f="fermer" aria-label="Fermer la fiche">' + ICO.fermer + "</button></header>" +
      '<div class="sp-f-actions">' + (c.email ? '<button class="bouton fort" data-f="ecrire">' + ICO.crayon + '<span>Écrire</span></button><button class="bouton" data-f="relancer">Relancer</button>' : '<button class="bouton" disabled title="Pas d\'adresse e-mail">Écrire</button>') +
      (tel ? '<a class="bouton" href="tel:' + texte(tel) + '">Appeler</a>' : '<button class="bouton" disabled title="Pas de numéro">Appeler</button>') + '<button class="bouton" data-f="noter">Noter</button></div>' +
      '<div class="sp-f-corps"><section id="spfSpectacles">' + spectaclesHtml(c) + "</section>" +
      '<section><div class="sp-f-titre"><h3>Coordonnées</h3></div>' + champsHtml(c) + "</section>" +
      '<section id="spfGroupes">' + groupesHtml() + "</section>" +
      '<section id="spfHistorique">' + historiqueHtml(c, f.h) + "</section></div>" +
      '<footer class="sp-f-pied" hidden><span class="sp-doux">Changements pas encore enregistrés</span><button class="bouton" data-f="annuler">Annuler</button><button class="bouton fort" data-f="enregistrer">Enregistrer</button></footer></aside>';
    panneau.innerHTML = h; panneau.hidden = false;
    majPays();
  }
  function paysFiche() { var s = panneau && panneau.querySelector("[data-pays]"); if (!s) return "Suisse"; return s.value === "__autre__" ? (el(s.id + "-autre").value || "Autre") : s.value; }
  function majPays() {
    if (!panneau) return;
    var p = paysFiche(), suisse = p === "Suisse" || p === "";
    panneau.querySelectorAll("[data-si-suisse]").forEach(function (x) { x.hidden = (x.getAttribute("data-si-suisse") === "1") !== suisse; });
  }
  function marquer() { if (!S.fiche) return; S.fiche.modif = true; var p = panneau.querySelector(".sp-f-pied"); if (p) p.hidden = false; }
  function saisieFiche(ev) { if (ev.target.closest(".sp-f-champs") || ev.target.id === "spfNouveau") marquer(); }
  function changeFiche(ev) {
    var t = ev.target, c = ficheContact(); if (!c) return;
    if (t.getAttribute("data-f-projet")) { changerEtape(t.getAttribute("data-f-projet"), cleContact(c), t.value); return; }
    if (t.id === "spfAjouter" && t.value) { var p = t.value; changerEtape(p, cleContact(c), "À contacter"); t.disabled = true; avis("Ajouté au suivi de « " + p + " »."); return; }
    if (t.id === "spfGroupe" && t.value) { if (S.fiche.groupes.indexOf(t.value) < 0) S.fiche.groupes.push(t.value); marquer(); el("spfGroupes").innerHTML = groupesHtml(); return; }
    if (t.hasAttribute("data-liste")) { var a = el(t.id + "-autre"); if (a) { a.hidden = t.value !== "__autre__"; if (!a.hidden) a.focus(); } }
    if (t.hasAttribute("data-pays")) majPays();
    if (t.closest(".sp-f-champs")) marquer();
  }
  function clicFiche(ev) {
    if (ev.target === panneau) { fermerFiche(); return; }
    var c = ficheContact(); if (!c) return;
    var sans = ev.target.closest("[data-f-sans]");
    if (sans) { S.fiche.groupes.splice(Number(sans.getAttribute("data-f-sans")), 1); marquer(); el("spfGroupes").innerHTML = groupesHtml(); return; }
    var fil = ev.target.closest("[data-f-fil]"); if (fil) { repondre(fil.getAttribute("data-f-fil")); return; }
    var b = ev.target.closest("[data-f]"); if (!b) return;
    var k = b.getAttribute("data-f"), projet = projetCourant();
    if (k === "fermer") fermerFiche();
    else if (k === "ecrire") ecrireMail(c, { projet: projet });
    else if (k === "relancer") relancer(c, projet);
    else if (k === "noter") noterJournal(c, projet);
    else if (k === "tout") { S.fiche.tout = !S.fiche.tout; var z = panneau.querySelector(".sp-f-champs"); if (z) z.classList.toggle("tout", S.fiche.tout); var n = panneau.querySelectorAll(".sp-f-champs:not(.tout) .sp-f-champ.sp-nul").length; b.setAttribute("aria-expanded", String(S.fiche.tout)); b.textContent = S.fiche.tout ? "Masquer les champs vides" : "+ " + pluriel(panneau.querySelectorAll(".sp-f-champ.sp-nul").length, "autre champ", "autres champs") + " à remplir"; void n; }
    else if (k === "annuler") { S.fiche.modif = false; S.fiche.groupes = groupesDe(c); panneau.innerHTML = ""; dessinerFiche(); }
    else if (k === "enregistrer") enregistrerFiche();
    else if (k === "plus") ouvrirMenu([
      { texte: "+ Candidature spontanée", groupe: "agir", aide: "dans l'écran d'avant", action: function () { P.ancien(S.compte, "candidatures"); } },
      estArchive(c) ? { texte: "Restaurer", groupe: "ranger", action: function () { archiver(c, false); } } : { texte: "Retirer de la liste", groupe: "ranger", aide: "sans le supprimer", action: function () { archiver(c, true); } },
      estArchive(c) ? { texte: "Supprimer définitivement", groupe: "supprimer", danger: true, action: function () { supprimerPourDeBon(c); } } : null
    ], b);
  }
  function valeur(id) { var x = el(id); if (!x) return ""; if (x.tagName === "SELECT" && x.value === "__autre__") return el(id + "-autre").value.trim(); return x.value.trim(); }
  function enregistrerFiche() {
    var c = ficheContact(), d = dd(); if (!c || !d) return;
    var champs = {};
    (d.colonnesContacts || []).forEach(function (entete, i) {
      var cle = normaliserCle(entete), type = typeChamp(cle);
      if (type === "cache") return;
      var nouveau;
      if (type === "groupes") {
        var neuf = groupesDe({ groupes: (el("spfNouveau") || {}).value || "" });
        nouveau = S.fiche.groupes.concat(neuf).filter(function (g, k, t) { return t.indexOf(g) === k; }).join(", ");
      } else { if (!el("spf-" + i)) return; nouveau = valeur("spf-" + i); }
      var ancien = c[cle]; ancien = ancien === undefined || ancien === null ? "" : String(ancien).trim();
      if (type === "oui" && /^(oui|x|vrai|true|1)$/i.test(ancien) && nouveau === "Oui") return;
      if (type === "date" && nouveau === "" && ancien && !/^\d{4}-\d{2}-\d{2}$/.test(ancien)) return;
      if (nouveau !== ancien) champs[entete] = nouveau;
    });
    if (!Object.keys(champs).length) { S.fiche.modif = false; dessinerFiche(); avis("Aucune modification."); return; }
    var enteteEmail = (d.colonnesContacts || []).filter(function (e) { return normaliserCle(e) === "email"; })[0];
    var email = enteteEmail && champs[enteteEmail] !== undefined ? champs[enteteEmail] : c.email;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { avis("L'adresse e-mail ne semble pas valide.", true); return; }
    var meme = email ? contacts().filter(function (x) { return x._ligne !== c._ligne && String(x.email || "").trim().toLowerCase() === String(email).trim().toLowerCase(); })[0] : null;
    var ligne = c._ligne;
    S.fiche.modif = false;
    ecrire("Contact enregistré : " + nomComplet(c), "enregistrerContact", [{ ligne: ligne, controle: { email: c.email || "", nom: c.nom || "", modifie: c.modifie_le || "" }, champs: champs, idClient: null }], {
      forcer: function (a) { return [Object.assign({}, a[0], { forcer: true })]; },
      optimiste: function (dx) { var x = (dx.contacts || []).filter(function (y) { return y._ligne === ligne; })[0]; if (x) Object.keys(champs).forEach(function (h) { x[normaliserCle(h)] = champs[h]; }); }
    });
    if (meme) setTimeout(function () { avis("Attention : la fiche « " + (nomComplet(meme) || meme.structure) + " » a déjà l'adresse " + email + ". Une campagne n'écrira qu'une fois à cette adresse.", true); }, 1200);
  }
  function archiver(c, oui) {
    function faire() {
      ecrire(oui ? "Retiré de la liste : " + nomLieu(c) : "Restauré : " + nomLieu(c), "archiverContacts", [[{ ligne: c._ligne, email: c.email || "" }], oui], {
        optimiste: function (d) { var x = (d.contacts || []).filter(function (y) { return y._ligne === c._ligne; })[0]; if (x) x.archive = oui ? "Oui" : ""; },
        apres: function () { avis(oui ? "Retiré de la liste. Il reste dans « Archivés », d'où tu peux le restaurer." : "Restauré."); }
      });
    }
    if (!oui) { faire(); return; }
    demander("Retirer de la liste ?", "« " + nomLieu(c) + " » quittera la liste (et les campagnes), sans être supprimé. Tu pourras le restaurer depuis « Archivés ».", [{ nom: "Annuler" }, { nom: "Retirer", fort: true, faire: faire }]);
  }
  function supprimerPourDeBon(c) {
    var nom = nomComplet(c) || c.email || "ce contact";
    ouvrirModale("Suppression définitive", "<p>Supprimer définitivement « " + texte(nom) + " » (et son suivi) ? Les envois passés et le journal restent. Tape son nom pour confirmer : <b>" + texte(nom) + '</b></p><label class="sp-champ"><input type="text" id="sdNom" autocomplete="off"></label>', [
      { nom: "Annuler" },
      { nom: "Supprimer pour de bon", danger: true, faire: function () {
        if (el("sdNom").value.trim().toLowerCase() !== String(nom).trim().toLowerCase()) { avis("Nom différent : rien n'a été supprimé.", true); return; }
        S.fiche = null; dessinerFiche();
        ecrire("Supprimé : " + nom, "supprimerContactDefinitif", [c._ligne, c.email || "", c.nom || ""], { optimiste: function (d) { d.contacts = (d.contacts || []).filter(function (x) { return x._ligne !== c._ligne; }); } });
      } }
    ]);
  }

  // ---------- Événements de l'écran ----------
  function clic(ev) {
    var t = ev.target;
    var o = t.closest("[data-onglet]");
    if (o) { var v = o.getAttribute("data-onglet"); if (NATIFS[v]) { S.onglet = v; dessiner(); } else P.ancien(S.compte, v); return; }
    var r = t.closest("[data-rond]");
    if (r) { ev.stopPropagation(); ouvrirMenu(actionsCarte(r.getAttribute("data-rond")), r); return; }
    var sg = t.closest("[data-suggestion]");
    if (sg) { ev.stopPropagation(); faireSuggestion(sg.getAttribute("data-suggestion")); return; }
    var pl = t.closest("[data-plier]");
    if (pl) { var n = pl.getAttribute("data-plier"); S.ouvertes[n] = !S.ouvertes[n]; dessiner(); return; }
    var al = t.closest("[data-aller]");
    if (al) { var nom = al.getAttribute("data-aller"); S.ouvertes[nom] = true; dessiner(); var s = racine.querySelector('.sp-etape[data-colonne="' + cssEsc(nom) + '"]'); if (s) s.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    var b = t.closest("[data-sp]");
    if (b) {
      var k = b.getAttribute("data-sp");
      if (k === "actualiser") { avis("Lecture du classeur…"); charger(S.compte, true); }
      else if (k === "relire") { etatDe(S.compte).panne = ""; dessiner(); charger(S.compte, false); }
      else if (k === "ancien") P.ancien(S.compte, S.onglet);
      else if (k === "infos" || k === "nouveau") P.ancien(S.compte, "dossier");
      else if (k === "actions") { ev.stopPropagation(); ouvrirMenu(actionsSpectacle(), b); }
      else if (k === "ajouter") ajouterContacts();
      return;
    }
    var carte = t.closest(".sp-carte[data-cle]");
    if (carte) { var c = contactParCle(carte.getAttribute("data-cle")); if (c) ouvrirFiche(c); else avis("Ce contact n'est plus dans l'onglet Contacts.", true); }
  }
  function saisie(ev) { if (ev.target.id === "spCherche") { S.cherche = ev.target.value; dessiner(); } }
  function changement(ev) {
    var t = ev.target;
    if (t.id === "spChoix") { choisirSpectacle(t.value); dessiner(); }
    else if (t.id === "spGroupe") { S.groupe = t.value; dessiner(); }
    else if (t.id === "spRefus") { S.refus = t.checked; dessiner(); }
  }
  function touche(ev) { if (ev.key === "Enter" && ev.target.classList && ev.target.classList.contains("sp-carte")) { ev.preventDefault(); ev.target.click(); } }
  function debutGlisse(ev) {
    var c = ev.target.closest && ev.target.closest(".sp-carte[data-cle]"); if (!c) return;
    S.glisse = c.getAttribute("data-cle"); c.classList.add("glisse");
    try { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", S.glisse); } catch (x) {}
  }
  function finGlisse() { S.glisse = ""; racine.querySelectorAll(".sp-colonne.survol, .sp-carte.glisse").forEach(function (x) { x.classList.remove("survol"); x.classList.remove("glisse"); }); }
  function dessusGlisse(ev) {
    var col = ev.target.closest && ev.target.closest(".sp-colonne[data-colonne]"); if (!col || !S.glisse) return;
    ev.preventDefault();
    racine.querySelectorAll(".sp-colonne.survol").forEach(function (x) { if (x !== col) x.classList.remove("survol"); });
    col.classList.add("survol");
  }
  function depotGlisse(ev) {
    var col = ev.target.closest && ev.target.closest(".sp-colonne[data-colonne]"); if (!col || !S.glisse) return;
    ev.preventDefault();
    var cle = S.glisse; finGlisse();
    changerEtape(projetCourant(), cle, col.getAttribute("data-colonne"));
  }

  // ---------- Style ----------
  var css = document.createElement("style");
  css.textContent = [
    "#scene > #spectacle{padding:22px 26px 40px}",
    "#spectacle svg,.sp-menu svg,.sp-fiche-fond svg,.sp-voile svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}",
    ".sp{display:flex;flex-direction:column;gap:12px;min-width:0}",
    ".sp-info{max-width:560px;display:flex;flex-direction:column;gap:10px}.sp-info h1{font-size:24px}.sp-info p{color:var(--doux)}",
    ".sp-actions{display:flex;gap:8px;flex-wrap:wrap}",
    ".sp-tete{display:flex;align-items:center;justify-content:space-between;gap:12px}",
    ".sp-titre{display:flex;align-items:baseline;gap:10px;min-width:0;flex-wrap:wrap}.sp-titre h1{font-size:24px;letter-spacing:-.01em}",
    ".sp-au,.sp-occupe{color:var(--doux);font-size:13px}.sp-occupe{font-style:italic}",
    ".sp .bouton{min-height:34px;padding:0 13px;border-radius:9px;font-size:14px}",
    ".sp-choix{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
    ".sp-choix select,.sp-barre select,.sp-barre input[type=search]{min-height:36px;padding:0 10px;border:1px solid var(--ligne);border-radius:9px;background:var(--carte);color:var(--texte);font:inherit;font-size:14px}",
    ".sp-choix select{font-weight:600;font-size:15px;max-width:100%}",
    ".sp-onglets{display:flex;gap:4px;border-bottom:1px solid var(--ligne);overflow-x:auto;scrollbar-width:none}",
    ".sp-onglets button{flex:none;padding:9px 10px 10px;border:0;border-bottom:2px solid transparent;background:none;color:var(--doux);font-size:14.5px;font-weight:500;margin-bottom:-1px}",
    ".sp-onglets button[aria-selected=true]{color:var(--texte);border-bottom-color:var(--accent);font-weight:600}",
    ".sp-onglets button:hover{color:var(--texte)}",
    ".sp-corps{display:flex;flex-direction:column;gap:8px;min-width:0}",
    ".sp-barre{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px}",
    ".sp-barre input[type=search]{flex:1 1 220px;min-width:0;max-width:380px}.sp-barre select{max-width:260px}",
    ".sp-case{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;color:var(--texte);cursor:pointer}",
    ".sp-aide,.sp-compte,.sp-doux{color:var(--doux);font-size:13px}",
    ".sp-bilan{display:flex;flex-wrap:wrap;gap:6px 14px;padding:10px 14px;border-radius:12px;background:var(--carte);box-shadow:0 1px 2px rgba(17,16,20,.06);font-size:13px;color:var(--doux)}",
    ".sp-bilan b{color:var(--texte);font-size:14.5px}",
    ".sp-kanban{display:flex;gap:12px;overflow-x:auto;padding:2px 2px 14px;align-items:flex-start;scroll-snap-type:x proximity}",
    ".sp-colonne{flex:0 0 236px;display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:14px;background:rgba(21,19,26,.045);scroll-snap-align:start;min-height:120px;transition:background .12s}",
    "html.sombre .sp-colonne{background:rgba(255,255,255,.05)}",
    ".sp-colonne.survol{background:var(--accent-clair);outline:2px dashed var(--accent);outline-offset:-2px}",
    "html.sombre .sp-colonne.survol{background:#1e2a4a}",
    ".sp-colonne header{display:flex;align-items:center;gap:7px;padding:2px 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--doux)}",
    ".sp-colonne header b{flex:1;font-weight:600}",
    ".sp-pastille{width:9px;height:9px;border-radius:50%;flex:none;display:inline-block}",
    ".sp-cartes{display:flex;flex-direction:column;gap:8px}",
    ".sp-col-vide{margin:0;padding:18px 8px;border:1.5px dashed var(--ligne);border-radius:10px;text-align:center;font-size:12.5px;color:var(--doux)}",
    ".sp-carte{display:flex;flex-direction:column;gap:3px;padding:10px 11px 11px;border-radius:11px;background:var(--carte);box-shadow:0 1px 2px rgba(17,16,20,.07);cursor:pointer;font-size:13px;border:1px solid transparent;outline:none}",
    ".sp-carte:hover{border-color:var(--ligne)}.sp-carte:focus-visible{border-color:var(--accent)}",
    ".sp-carte.glisse{opacity:.45}.sp-carte.en-route{opacity:.7}",
    ".sp-carte.a-relancer{border-left:3px solid #e8a33a}",
    ".sp-carte-haut{display:flex;align-items:flex-start;gap:6px}.sp-carte-haut b{flex:1;font-size:14px;line-height:1.3;overflow-wrap:anywhere}",
    ".sp-carte small{color:var(--doux);font-size:12.5px;overflow-wrap:anywhere}",
    ".sp-alerte{color:#b42318 !important;font-weight:600}",
    "html.sombre .sp-alerte{color:#ff8a80 !important}",
    ".sp-avant{font-style:italic}",
    ".sp-rond,.sp-pic{flex:none;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--ligne);border-radius:8px;background:var(--carte);color:var(--texte)}",
    ".sp-rond:hover,.sp-pic:hover{background:var(--carte2)}",
    ".sp-pic{width:32px;height:32px}",
    ".sp-suggestion{align-self:flex-start;display:inline-flex;align-items:center;gap:5px;margin-top:5px;padding:3px 10px 3px 8px;border:0;border-radius:999px;background:var(--accent-clair);color:#1a3fb3;font-size:12.5px;font-weight:600}",
    "html.sombre .sp-suggestion{background:#1e2a4a;color:#a9c1ff}",
    ".sp-suggestion svg{width:13px;height:13px}",
    ".sp-vide{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:22px;border-radius:14px;background:var(--carte);box-shadow:0 1px 2px rgba(17,16,20,.06);max-width:620px}",
    ".sp-vide span{color:var(--doux)}",
    ".sp-repartition{display:flex;height:12px;border-radius:999px;overflow:hidden;gap:2px;margin:2px 0 8px}",
    ".sp-repartition button{border:0;padding:0;min-width:6px}",
    ".sp-liste-etapes{display:flex;flex-direction:column;gap:8px}",
    ".sp-etape{border-radius:12px;background:var(--carte);box-shadow:0 1px 2px rgba(17,16,20,.06)}",
    ".sp-etape-tete{display:flex;align-items:center;gap:9px;width:100%;min-height:46px;padding:0 14px;border:0;background:none;text-align:left;font-size:15px}",
    ".sp-etape-tete b{flex:1}.sp-etape.sp-nul .sp-etape-tete{opacity:.5;cursor:default}",
    ".sp-nb{color:var(--doux);font-variant-numeric:tabular-nums}.sp-chevron{color:var(--doux)}",
    ".sp-etape .sp-cartes{padding:0 10px 10px}.sp-etape .sp-carte{box-shadow:none;border-color:var(--ligne)}",
    // menus
    ".sp-menu{position:fixed;z-index:30;min-width:230px;max-width:min(320px,calc(100vw - 16px));max-height:min(70vh,520px);overflow-y:auto;display:flex;flex-direction:column;padding:6px;border:1px solid var(--ligne);border-radius:12px;background:var(--carte);box-shadow:0 12px 32px rgba(17,16,20,.18)}",
    ".sp-menu.sp-menu-bas{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));max-width:none;max-height:70vh}",
    ".sp-menu button{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:8px 10px;border:0;border-radius:8px;background:none;text-align:left;font-size:14px;color:var(--texte)}",
    ".sp-menu button:hover:not([disabled]),.sp-menu button:focus-visible{background:var(--carte2);outline:none}",
    ".sp-menu button[disabled]{opacity:.5;cursor:default}.sp-menu button.danger{color:#b42318}",
    ".sp-menu small{color:var(--doux);font-size:12px}",
    ".sp-menu-titre{padding:6px 10px 4px;font-size:11.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--doux)}",
    ".sp-menu-trait{border:0;border-top:1px solid var(--ligne);margin:4px 6px}",
    // fenêtres
    ".sp-voile{position:fixed;inset:0;z-index:25;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(21,19,26,.35)}",
    ".sp-feuille{display:flex;flex-direction:column;width:100%;max-width:480px;max-height:100%;border-radius:14px;background:var(--carte);box-shadow:0 12px 40px rgba(17,16,20,.25);overflow:hidden}",
    ".sp-feuille.large{max-width:720px}",
    ".sp-feuille header{display:flex;align-items:center;gap:10px;padding:16px 16px 8px 18px}.sp-feuille header h2{flex:1;font-size:17px;min-width:0;overflow-wrap:anywhere}",
    ".sp-feuille-corps{display:flex;flex-direction:column;gap:10px;padding:4px 18px 12px;overflow-y:auto;min-height:0}",
    ".sp-feuille-corps p{color:var(--doux);font-size:14px;overflow-wrap:anywhere}",
    ".sp-feuille footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:10px 16px 16px;border-top:1px solid var(--ligne)}",
    ".sp-feuille .bouton{min-height:34px;padding:0 14px;border-radius:9px;font-size:14px}",
    ".sp-aide-f{font-size:13px !important}",
    ".sp-champs{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}",
    ".sp-champ{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--doux)}.sp-champ.large{grid-column:1/-1}",
    ".sp-champ input,.sp-champ select,.sp-champ textarea,.sp-barre-f input,.sp-barre-f select{min-height:34px;padding:0 10px;border:1px solid var(--ligne);border-radius:9px;background:var(--carte);color:var(--texte);font:inherit;font-size:14px}",
    ".sp-champ textarea{padding:8px 10px;resize:vertical;min-height:84px}",
    ".sp-barre-f{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.sp-barre-f input[type=search]{flex:1 1 200px}",
    ".sp-liste-f{display:flex;flex-direction:column;border:1px solid var(--ligne);border-radius:10px;max-height:46vh;overflow-y:auto}",
    ".sp-ligne-f{display:flex;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid var(--ligne);cursor:pointer;font-size:14px;color:var(--texte)}",
    ".sp-ligne-f:first-child{border-top:0}.sp-ligne-f.bloque{opacity:.55;cursor:default}",
    ".sp-ligne-nom{flex:1;min-width:0;display:flex;flex-direction:column}.sp-ligne-nom small{color:var(--doux);font-size:12.5px}",
    ".sp-badge{flex:none;padding:2px 8px;border-radius:999px;background:var(--carte2);border:1px solid var(--ligne);font-size:12px;color:var(--doux)}",
    ".sp-prochaine summary{cursor:pointer;font-size:14px;color:var(--texte);margin-bottom:8px}",
    ".sp-voile .sp-case{font-size:14px}",
    // fiche
    ".sp-fiche-fond{position:fixed;inset:0;z-index:20;background:rgba(21,19,26,.18);display:flex;justify-content:flex-end}",
    ".sp-fiche{width:min(480px,100vw);height:100%;display:flex;flex-direction:column;background:var(--fond);box-shadow:-12px 0 40px rgba(17,16,20,.18)}",
    ".sp-f-tete{display:flex;align-items:flex-start;gap:12px;padding:18px 16px 10px 18px}",
    ".sp-avatar{flex:none;width:46px;height:46px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:15px}",
    ".sp-f-nom{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.sp-f-nom h2{font-size:18px;overflow-wrap:anywhere}.sp-f-nom small{color:var(--doux);font-size:13px}",
    ".sp-f-actions{display:flex;gap:8px;flex-wrap:wrap;padding:0 18px 12px}",
    ".sp-f-actions .bouton{min-height:34px;padding:0 13px;border-radius:9px;font-size:14px}",
    ".sp-f-corps{flex:1;overflow-y:auto;padding:0 18px 24px;display:flex;flex-direction:column;gap:12px}",
    ".sp-f-corps section{padding:12px 14px;border-radius:14px;background:var(--carte);box-shadow:0 1px 2px rgba(17,16,20,.06);display:flex;flex-direction:column;gap:8px}",
    ".sp-f-titre{display:flex;align-items:center;justify-content:space-between;gap:8px}.sp-f-titre h3{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--doux);font-weight:600}",
    ".sp-f-titre .bouton{min-height:28px;padding:0 10px;font-size:13px}",
    ".sp-f-spectacle{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sp-f-spectacle b{flex:1 1 140px;min-width:0}",
    ".sp-f-spectacle select,.sp-f-groupe select,.sp-f-groupe input{min-height:32px;padding:0 8px;border:1px solid var(--ligne);border-radius:8px;background:var(--carte);color:var(--texte);font:inherit;font-size:13.5px}",
    ".sp-f-spectacle small{flex-basis:100%}",
    ".sp-f-champs{display:grid;grid-template-columns:minmax(90px,34%) 1fr;gap:6px 10px;align-items:center}",
    ".sp-f-champ{display:contents}.sp-f-champ>span{font-size:13px;color:var(--doux)}",
    ".sp-f-champ input,.sp-f-champ select,.sp-f-champ textarea{min-width:0;width:100%;min-height:32px;padding:0 9px;border:1px solid var(--ligne);border-radius:8px;background:var(--carte);color:var(--texte);font:inherit;font-size:14px}",
    ".sp-f-champ textarea{padding:7px 9px;resize:vertical}",
    ".sp-f-champ.large>span{grid-column:1/-1}.sp-f-champ.large textarea,.sp-f-champ.large small{grid-column:1/-1}",
    ".sp-f-champs:not(.tout) .sp-f-champ.sp-nul{display:none}",
    ".sp-f-champ[hidden]{display:none !important}",
    ".sp-autre{grid-column:2;margin-top:-2px}",
    ".sp-avert{grid-column:2;color:#9a5b00;font-size:12px}",
    ".sp-lien{align-self:flex-start;padding:0;border:0;background:none;color:var(--accent);font-size:13.5px;font-weight:600}",
    ".sp-puces{display:flex;gap:6px;flex-wrap:wrap}",
    ".sp-puce{display:inline-flex;align-items:center;gap:4px;padding:3px 6px 3px 10px;border-radius:999px;background:var(--accent-clair);color:#1a3fb3;font-size:13px}",
    "html.sombre .sp-puce{background:#1e2a4a;color:#a9c1ff}",
    ".sp-puce button{border:0;background:none;color:inherit;padding:0 4px;font-size:15px;line-height:1}",
    ".sp-f-groupe{display:flex;gap:8px;flex-wrap:wrap}.sp-f-groupe>*{flex:1 1 160px}",
    ".sp-journal{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}",
    ".sp-journal li{display:flex;flex-direction:column;gap:2px;padding:8px 0 8px 12px;border-left:2px solid var(--ligne);font-size:13.5px}",
    ".sp-journal li.ok{border-left-color:#2e9d5b}.sp-journal li.note{border-left-color:#8e6bd8}",
    ".sp-journal small{color:var(--doux);font-size:12px}.sp-journal span{color:var(--doux)}",
    ".sp-coches{font-size:12px;color:var(--doux);margin-left:4px}.sp-coches.ouvert{color:#1f5cff}.sp-coches.revenu{color:#b42318}",
    ".sp-f-pied{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:10px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--ligne);background:var(--carte)}",
    ".sp-f-pied .sp-doux{flex:1}",
    "@media (max-width:760px){#scene > #spectacle{padding:16px 14px 90px}.sp-onglets{gap:0}.sp-onglets button{padding:9px 7px 10px;font-size:14px}.sp-titre h1{font-size:21px}.sp-tete .bouton span{display:none}.sp-barre input[type=search]{flex-basis:100%;max-width:none}.sp-barre select{flex:1}.sp-fiche{width:100vw}.sp-f-champs{grid-template-columns:1fr}.sp-f-champ>span{margin-top:4px}.sp-autre,.sp-avert{grid-column:1}.sp-feuille{max-height:calc(100% - 8px)}}"
  ].join("\n");
  document.head.appendChild(css);

  window.OrigamiSpectacle = {
    // Les écrans refaits ici ; la page ouvre les autres dans l'écran d'avant.
    natif: function (onglet) { return !!NATIFS[onglet]; },
    montrer: function (section, pont, cid, onglet) {
      P = pont;
      if (!racine) {
        racine = section;
        racine.addEventListener("click", clic);
        racine.addEventListener("input", saisie);
        racine.addEventListener("change", changement);
        racine.addEventListener("keydown", touche);
        racine.addEventListener("dragstart", debutGlisse);
        racine.addEventListener("dragend", finGlisse);
        racine.addEventListener("dragover", dessusGlisse);
        racine.addEventListener("drop", depotGlisse);
        var l = petit();
        window.addEventListener("resize", function () { if (petit() !== l) { l = petit(); fermerMenu(); dessiner(); } });
      }
      if (cid !== S.compte) { S.compte = cid || ""; S.cherche = ""; S.groupe = ""; S.ouvertes = {}; if (S.fiche && !S.fiche.modif) S.fiche = null; }
      if (onglet && NATIFS[onglet]) S.onglet = onglet;
      dessiner(); dessinerFiche();
      if (S.compte) charger(S.compte, false);
    },
    // La page quitte l'écran (autre vue) : menus, fenêtres et fiche se ferment.
    cacher: function () { fermerMenu(); if (S.modale) fermerModale(); if (panneau) { panneau.hidden = true; } },
    // La copie de l'appareil vient de changer (l'écran d'avant, ouvert à côté, a relu le classeur) : on la reprend.
    rafraichir: function (cid) {
      var e = D[cid]; if (!e || !P || e.tourne || e.file.length) return;
      P.copie(cid).then(function (c) { if (c && c.donnees && c.donnees.contacts && c.le > e.le && !e.tourne && !e.file.length) { e.d = c.donnees; e.le = c.le; if (cid === S.compte) { dessiner(); if (S.fiche) dessinerFiche(); } } });
    },
    oublier: function (cid) { delete D[cid]; garderMem("origami_spectacle_choisi@" + cid, ""); }
  };
})();
