/* Boîte mail sur téléphone (appli Android) : petites retouches de mise en place, sans rien changer à ce que fait l'écran.
   - pastille ronde avec l'initiale de l'expéditeur à gauche de chaque mail (toucher la pastille coche le mail, comme avant la case) ;
   - étoile en bas à droite de la ligne ;
   - « Nouveau mail » flottant en bas à droite (il appuie sur le bouton « Nouveau mail » de l'écran, rangé dans « Dossiers »). */
(function () {
  if (window.__telephone) return; window.__telephone = true;
  document.documentElement.classList.add('telephone');
  // Apparence choisie dans les Réglages de l'appli : reposée tout de suite depuis la mémoire de la case, pour éviter un éclair.
  try { var hb0 = localStorage.getItem('tel-habit') || ''; if (/^(papier|verre|encre)$/.test(hb0)) document.documentElement.setAttribute('data-tel-habit', hb0); } catch (x) { /* sans mémoire */ }
  var COULEURS = ['#e8710a', '#1a73e8', '#188038', '#d93025', '#9334e6', '#e37400', '#12a4af', '#c5221f', '#5f6368', '#b06000', '#3367d6', '#0b8043'];
  function initiale(nom) {
    var n = String(nom || '').replace(/^\s*moi\s*→\s*/i, '').replace(/^["'\s<(]+/, '');
    var m = n.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/);
    return m ? m[0].toUpperCase() : '?';
  }
  function couleur(nom) { var h = 0, s = String(nom || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return COULEURS[h % COULEURS.length]; }
  function arranger(liste) {
    [].forEach.call(liste.querySelectorAll('.conv'), function (c) {
      var g = c.querySelector('.conv-gauche'), corps = c.querySelector('.conv-corps');
      if (!g || !corps) return;
      var nomEl = c.querySelector('.conv-tete > b'), nom = nomEl ? (nomEl.getAttribute('title') || nomEl.textContent) : '';
      var p = g.querySelector('.tel-pastille');
      if (!p) {
        p = document.createElement('span'); p.className = 'tel-pastille'; p.setAttribute('aria-hidden', 'true');
        var coche = g.querySelector('input[type="checkbox"]');
        if (coche && coche.nextSibling) g.insertBefore(p, coche.nextSibling); else g.appendChild(p);
      }
      var lettre = initiale(nom);
      if (p.textContent !== lettre) p.textContent = lettre;
      p.style.background = couleur(String(nom).replace(/^\s*moi\s*→\s*/i, ''));
      var ex = c.querySelector('.conv-extrait');
      if (ex && ex.firstChild && ex.firstChild.nodeType === 3 && /^\s*[–-]\s+/.test(ex.firstChild.nodeValue)) ex.firstChild.nodeValue = ex.firstChild.nodeValue.replace(/^\s*[–-]\s+/, '');
      var et = g.querySelector('.etoile');
      if (et) corps.appendChild(et);
    });
  }
  function brancher() {
    var l = document.getElementById('msg-liste');
    if (!l) return setTimeout(brancher, 300);
    arranger(l);
    new MutationObserver(function () { arranger(l); }).observe(l, { childList: true, subtree: true });   // avant l'affichage : pas de clignotement
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tel-nouveau'; b.setAttribute('aria-label', 'Nouveau mail');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="M13.5 6.5l4 4"></path></svg><span>Nouveau mail</span>';
    b.addEventListener('click', function () { var n = document.getElementById('msg-nouveau'); if (n) n.click(); });
    document.body.appendChild(b);
    var dernier = 0;
    window.addEventListener('scroll', function () { var y = window.scrollY || 0; b.classList.toggle('tel-reduit', y > dernier && y > 80); dernier = y; }, { passive: true });
    l.addEventListener('scroll', function () { b.classList.toggle('tel-reduit', l.scrollTop > 80); }, { passive: true });
    setInterval(function () {
      var r = l.getBoundingClientRect(), visible = !!(l.offsetParent && r.height > 0 && r.width > 0);
      document.documentElement.classList.toggle('tel-vue-liste', visible);
      var gr = document.getElementById('msg-grille');
      document.documentElement.classList.toggle('tel-lecture', !!(gr && gr.classList.contains('detail') && gr.offsetParent !== null));
      // Le bouton flotte juste au-dessus de la barre du bas (Mails, Carnet, Plus) quand elle est là.
      var bm = document.getElementById('barre-mobile'), rb = bm && getComputedStyle(bm).display !== 'none' ? bm.getBoundingClientRect() : null, h = rb && rb.height && rb.top < innerHeight ? Math.round(innerHeight - rb.top) : 0;
      if (b.dataset.bas !== String(h)) { b.dataset.bas = String(h); b.style.bottom = h ? (h + 14) + 'px' : ''; document.documentElement.style.setProperty('--tel-barre-bas', h + 'px'); }
    }, 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', brancher); else brancher();
})();

/* Défilement sans fin (téléphone) : les pages déjà lues restent au-dessus, la suivante est demandée toute seule
   quand on approche du bas. Le moteur continue de lire Gmail page par page comme avant (mêmes jetons, même réserve) :
   seul l'affichage met les pages bout à bout. */
(function () {
  if (window.__telSansFin) return; window.__telSansFin = true;
  function pret() { return typeof dessinerFils === 'function' && typeof bx === 'object' && bx && document.getElementById('msg-suiv'); }
  function demarrer() {
    if (!pret()) return setTimeout(demarrer, 300);
    var pages = [], dedans = false, demande = 0;
    /* 29.12.2026 : l'ancienne liste vue par Sévane le 27.12 (la deuxième page à la place de la première, 30 mails manquants au-dessus).
       chargerFils dessine d'abord la page qu'il connaît, puis demande à Gmail « la page en cours ». Quand cette page était courte
       (Gmail freiné, des mails manquants), le dessin appelait lui-même la page suivante : la page en cours n'était plus la même, et la
       deuxième page était rangée sous le nom de la première, sur l'appareil aussi. Tout changement de page attend donc la fin de chargerFils. */
    var enLecture = 0, suiteDue = false, debutDu = false;
    function cle() { return String(bx.dossier || '') + '|' + String(bx.libelle || '') + '|' + String(bx.recherche || '') + '|' + (bx.contactsSeuls ? 1 : 0); }
    function pareil(a, b) { return Number(a.debut) === Number(b.debut) && String(a.jeton || '') === String(b.jeton || ''); }
    function anciens() {
      // Les pages au-dessus de celle affichée, dans l'ordre de la pile du moteur : celles déjà montrées ici,
      // sinon celles que le moteur garde en réserve (bx.cache). Une page introuvable est simplement sautée.
      var k = (bx.pile || []).length, out = [];
      if (bx.dossier === 'programmes' && !bx.libelle) { pages.length = 0; return out; }
      for (var i = 0; i < k; i++) {
        var e = bx.pile[i], p = pages[i], c = null, la = !!(p && p.cle === cle() && pareil(p, e));
        try { c = typeof cleListe === 'function' ? bx.cache[cleListe(e.jeton, e.debut)] : null; } catch (x) { c = null; }
        if (!(c && c.fils && !c.attente && !autrePage(c, e.debut))) c = null;
        // Relue dans Gmail depuis qu'elle a été montrée ici : son nouveau contenu remplace l'ancien.
        if (!la || (c && c !== p.de)) p = pages[i] = c ? { cle: cle(), debut: e.debut, jeton: e.jeton, fils: c.fils.slice(), de: c } : (la ? p : null);
        if (p) out.push(p);
      }
      pages.length = k;
      return out;
    }
    // Une page gardée qui n'est pas celle qu'on croit (rangée à tort avant le 29.12) : son rang, ou celui de la suivante, ne correspond pas.
    function autrePage(r, debut) { debut = Number(debut) || 0; return Number(r.debut || 0) !== debut || (!!r.suite && Number(r.suite) !== debut + 30); }
    function ecarterAutrePage() {
      var cle = cleListe(), rang = (bx.pile || []).length, fausse = function (r) { return !!r && Array.isArray(r.fils) && autrePage(r, bx.debut); };
      try { if (fausse(bx.cache[cle])) { delete bx.cache[cle]; delete window.__copieBoite().rep.listes[cle]; } } catch (e) { /* sans copie */ }
      try { var G = window.__grandeCopie(), k = [bx.dossier, bx.libelle, bx.contactsSeuls ? 1 : 0].join('|') + '|#' + rang; if (!bx.recherche && G.pages[k] && fausse(G.pages[k].r)) delete G.pages[k]; } catch (e) { /* sans grande copie */ }
      try { if (!rang && copieMails && copieMails.cle === cle && fausse(copieMails.r)) copieMails = null; } catch (e) { /* rien */ }
    }
    var retour = 0;
    function depuisLeDebut() {
      if (enLecture) { debutDu = true; return; }
      if (Date.now() - retour < 4000) return;          // jamais en boucle
      retour = Date.now(); pages.length = 0; demande = 0;
      bx.pile = []; bx.debut = 0; bx.jeton = '';
      try { delete bx.cache[cleListe()]; } catch (x) { /* relue de toute façon */ }
      setTimeout(function () { try { chargerFils(); } catch (x) { /* plus tard */ } }, 0);
    }
    window.__telDepuisLeDebut = depuisLeDebut;
    // Première page servie par la copie de l'appareil : si cette copie n'est pas une première page, on ne la montre pas.
    if (typeof chargerFils === 'function') {
      var chargerAvantTel = chargerFils;
      chargerFils = function () {
        // Relecture demandée (après un envoi, un geste, chaque minute…) alors qu'on a déjà fait défiler des pages : sans ceci,
        // seule la dernière page était relue et le haut de la liste gardait son ancien contenu (un mail tout juste arrivé ou
        // envoyé n'y apparaissait pas). Près du haut, on repart de la première page ; plus bas, on ne dérange pas la lecture.
        try {
          var kk = (bx.pile || []).length;
          if (kk && demande !== kk && (window.scrollY || 0) < 400) { pages.length = 0; bx.pile = []; bx.debut = 0; bx.jeton = ''; }
        } catch (e) { /* comme avant */ }
        try { ecarterAutrePage(); } catch (e) { /* comme avant */ }
        enLecture++;
        try { return chargerAvantTel.apply(this, arguments); }
        finally {
          enLecture--;
          if (!enLecture) {
            if (debutDu) { debutDu = suiteDue = false; if ((bx.pile || []).length && anciens().length < bx.pile.length) depuisLeDebut(); }
            else if (suiteDue) { suiteDue = false; try { suite(); } catch (e) { /* au prochain passage */ } }
          }
        }
      };
    }
    var dessinerAvant = dessinerFils, sansDessin = false, l = document.getElementById('msg-liste');
    dessinerFils = function () {
      if (sansDessin) return;
      if (dedans) return dessinerAvant.apply(this, arguments);
      var vieux = anciens(), cur = bx.fils || [], vus = {}, tout = [];
      // Une page du dessus manque (réserve vidée après un envoi, un geste…) : la liste commencerait au milieu, sans les mails
      // les plus récents (vu par Sévane le 1.12.2026 : rien après le 25 novembre). On repart de la première page.
      if ((bx.pile || []).length && vieux.length < bx.pile.length) return depuisLeDebut();
      vieux.forEach(function (p) { p.fils.forEach(function (f) { if (!vus[f.id]) { vus[f.id] = 1; tout.push(f); } }); });
      cur.forEach(function (f) { if (!vus[f.id]) { vus[f.id] = 1; tout.push(f); } });
      var k = (bx.pile || []).length;
      pages[k] = { cle: cle(), debut: bx.debut, jeton: bx.jeton, fils: cur, de: bx.cache[cleListe()] };
      if (demande && k >= demande) demande = 0;
      dedans = true; bx.fils = tout;
      try { return dessinerAvant.apply(this, arguments); }
      finally { bx.fils = cur; dedans = false; suite(); }
    };
    // Première page courte : la suite est déjà affichée dessous quand la vraie première page arrive de Gmail. L'écran ne redessinait alors
    // rien (« l'utilisateur est déjà ailleurs ») : le mail tout juste arrivé n'apparaissait qu'une minute plus tard.
    if (typeof noterCopieMails === 'function') {
      var noterAvantTel = noterCopieMails, redessin = 0;
      noterCopieMails = function (cleLue) {
        var x = noterAvantTel.apply(this, arguments);
        try {
          if ((bx.pile || []).length && cleLue !== cleListe() && bx.pile.some(function (e) { return cleListe(e.jeton, e.debut) === cleLue; })) {
            clearTimeout(redessin);
            redessin = setTimeout(function () {
              if ((bx.pile || []).length && l.offsetParent && (window.scrollY || 0) < 400 && !l.querySelector('.conv.tel-glisse')) dessinerFils();
            }, 0);
          }
        } catch (e) { /* au prochain passage */ }
        return x;
      };
    }
    if (typeof actionBoite === 'function') {
      var actionAvant = actionBoite;
      actionBoite = function (action, param, ids) {
        var liste = ids || (typeof idsCoches === 'function' ? idsCoches() : []);
        /* Dossier Brouillons (Sévane, 1.12.2026 : supprimer un brouillon a mis TOUTE la conversation à la corbeille) : le glisser et la
           corbeille du mail ouvert passent par ici, pas par la barre de l'écran qui, elle, ne retire que les brouillons. Même règle
           partout sur le téléphone : dans Brouillons, « supprimer » retire le brouillon, jamais les messages reçus et envoyés. */
        if (action === 'corbeille' && bx.dossier === 'brouillons' && !bx.libelle && liste.length && typeof demander === 'function') {
          try { dessinerFils(); } catch (e) { /* la liste se redessinera */ }
          var lesIds = liste.slice();
          return demander('Les brouillons de ' + pluriel(lesIds.length, 'conversation', 'conversations') + ' seront supprimés définitivement de Gmail. Les messages reçus et envoyés de ces conversations restent.',
            { titre: lesIds.length > 1 ? 'Supprimer les brouillons ?' : 'Supprimer le brouillon ?', ok: lesIds.length > 1 ? 'Supprimer les brouillons' : 'Supprimer le brouillon', danger: true }, function () {
              gsr().withFailureHandler(function (er) { erreur(er); chargerFils(); }).withSuccessHandler(function (r) {
                lesIds.forEach(function (id) { delete msg.cache[id]; }); bx.cache = {}; bx.coches = {};
                annoncer(pluriel(r.n, 'brouillon supprimé', 'brouillons supprimés') + '.'); chargerFils(); chargerDossiers();
                if (msg.fil && lesIds.indexOf(msg.fil.id) >= 0 && document.getElementById('msg-grille').classList.contains('detail')) ouvrirConversation(msg.fil.id);
              }).supprimerBrouillons({ fils: lesIds });
            });
        }
        var retire = ['archiver', 'corbeille', 'deplacer', 'restaurer'].indexOf(action) >= 0 || (action === 'boiteReception' && bx.dossier !== 'tous');
        anciens().forEach(function (p) {
          p.fils = p.fils.filter(function (f) {
            if (liste.indexOf(f.id) < 0) return true;
            if (action === 'lu') f.nonLu = false; if (action === 'nonLu') f.nonLu = true;
            if (action === 'suivre') f.suivi = true; if (action === 'nePlusSuivre') f.suivi = false;
            if (action === 'libeller' && f.libelles.indexOf(param) < 0) f.libelles.push(param);
            return !retire;
          });
        });
        // Étoile, lu / non lu d'un mail : changé sur place, tout de suite, sans redessiner la liste (pas de clignotement).
        var surPlace = ['suivre', 'nePlusSuivre', 'lu', 'nonLu'].indexOf(action) >= 0 && ids && ids.length && !l.querySelector('.conv input[type="checkbox"]:checked') &&
          ids.every(function (id) { return !!l.querySelector('.conv[data-conv="' + CSS.escape(id) + '"]'); });
        // Mail glissé hors de la liste (archiver, corbeille) : sa ligne, déjà refermée, est simplement ôtée. Redessiner toute la liste
        // bloquait le téléphone un instant et laissait la ligne figée à moitié refermée (« 1 mm ouvert »).
        var glisse = retire && ids && ids.length === 1 && window.__telRetirerSurPlace === String(ids[0]) && !l.querySelector('.conv input[type="checkbox"]:checked') ?
          l.querySelector('.conv[data-conv="' + CSS.escape(ids[0]) + '"]') : null;
        if (glisse && l.querySelectorAll('.conv').length > 1) {
          sansDessin = true;
          try { return actionAvant.call(this, action, param, ids); }
          finally {
            sansDessin = false;
            if (glisse.parentNode) glisse.parentNode.removeChild(glisse);
            try { if (typeof majActionsBoite === 'function') majActionsBoite(); } catch (e) { /* rien à cocher */ }
          }
        }
        if (!surPlace) return actionAvant.call(this, action, param, ids);
        ids.forEach(function (id) {
          var c = l.querySelector('.conv[data-conv="' + CSS.escape(id) + '"]'), et = c.querySelector('[data-etoile]');
          if (action === 'lu' || action === 'nonLu') c.classList.toggle('non-lu', action === 'nonLu');
          if (et && (action === 'suivre' || action === 'nePlusSuivre')) { et.classList.toggle('on', action === 'suivre'); et.setAttribute('aria-label', action === 'suivre' ? 'Ne plus suivre' : 'Suivre'); }
        });
        sansDessin = true;
        try { return actionAvant.call(this, action, param, ids); } finally { sansDessin = false; }
      };
    }
    if (typeof ouvrirConversation === 'function') {
      var ouvrirAvant = ouvrirConversation;
      ouvrirConversation = function (id) {
        anciens().forEach(function (p) { p.fils.forEach(function (f) { if (f.id === id) f.nonLu = false; }); });
        // Le mail s'ouvre en haut de l'écran ; au retour, la liste reprend là où on l'avait laissée.
        var g = document.getElementById('msg-grille');
        if (g && !g.classList.contains('detail')) window.__telY = window.scrollY || 0;
        var r = ouvrirAvant.apply(this, arguments);
        setTimeout(function () { window.scrollTo(0, 0); }, 0);
        return r;
      };
      document.addEventListener('click', function (e) {
        if (!(e.target.closest && e.target.closest('[data-fil-retour]')) || typeof window.__telY !== 'number') return;
        var y = window.__telY;
        [60, 300].forEach(function (t) { setTimeout(function () { window.scrollTo(0, y); }, t); });
      }, true);
    }
    var pied = document.createElement('div'); pied.className = 'tel-suite';
    if (l.parentNode) l.parentNode.insertBefore(pied, l.nextSibling);
    // Page suivante pas encore prête : l'écran vide la liste (« Lecture de Gmail… ») le temps de la lire. Sur le téléphone,
    // les mails déjà montrés restent à leur place (on peut continuer à les lire) et une roulette tourne en bas.
    var attenteTexte = '';
    var html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (html && html.set) Object.defineProperty(l, 'innerHTML', {
      configurable: true,
      get: function () { return html.get.call(this); },
      set: function (v) {
        var s = String(v);
        if ((bx.pile || []).length && this.querySelector('.conv') && s.indexOf('data-conv=') < 0 && s.indexOf('vide-illustre') < 0 && /<p class="(doux|avert)"/.test(s)) {
          if (/class="avert"/.test(s)) attenteTexte = s.replace(/<[^>]+>/g, '').trim();
          pied.classList.add('charge'); setTimeout(suite, 0);
          return;                                   // la liste reste telle quelle pendant la lecture de la suite
        }
        html.set.call(this, v);
      }
    });
    function suite() {
      if (enLecture) { suiteDue = true; return; }
      var s = document.getElementById('msg-suiv'), encore = !!(bx.suite && bx.fils && bx.fils.length);
      var lit = !!(demande && bx.charge);
      pied.classList.toggle('charge', lit);
      pied.textContent = attenteTexte ? attenteTexte : (lit ? 'Chargement…' : (encore ? 'Suite…' : ''));
      if (!bx.charge) attenteTexte = '';
      pied.style.display = (encore || lit || attenteTexte) ? '' : 'none';
      if (!encore || !s || !l.offsetParent) return;
      var r = pied.getBoundingClientRect();
      var proche = r.top < (window.innerHeight || 800) + 900;
      var k = (bx.pile || []).length;
      // Jamais de nouvelle demande tant que la page affichée n'est pas lue : sinon l'écran retient chaque appui et enchaîne les pages
      // (la liste clignotait puis repartait en chargement, en boucle).
      var lue = null; try { lue = bx.cache[cleListe()]; } catch (x) { lue = null; }
      if (!lue || lue.attente) return;
      if (proche && demande !== k + 1) { demande = k + 1; pied.textContent = 'Chargement…'; pied.classList.add('charge'); s.click(); setTimeout(function () { if (demande === k + 1 && (bx.pile || []).length <= k) demande = 0; }, 15000); }
    }
    window.addEventListener('scroll', suite, { passive: true });
    l.addEventListener('scroll', suite, { passive: true });
    setInterval(suite, 700);
    suite();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Sélection d'un mail par pression longue (comme Gmail). Le mail se coche par sa propre case (celle de l'écran),
   donc tout ce que l'écran fait avec les mails cochés reste pareil. Tant qu'au moins un mail est coché, un simple
   toucher sur un mail le coche ou le décoche au lieu de l'ouvrir ; « ✕ » décoche tout. */
(function () {
  if (window.__telSelection) return; window.__telSelection = true;
  function demarrer() {
    var l = document.getElementById('msg-liste'), barre = document.getElementById('msg-actions');
    if (!l || !barre) return setTimeout(demarrer, 300);
    function coches() { return l.querySelectorAll('.conv input[type="checkbox"]:checked'); }
    function maj() {
      var n = coches().length;
      document.documentElement.classList.toggle('tel-selection', n > 0);
      // Un seul bouton pour « Lu » / « Non lu » : celui qui a un sens pour les mails cochés.
      barre.classList.toggle('tel-a-non-lus', !!l.querySelector('.conv.non-lu input[type="checkbox"]:checked'));
    }
    var annuler = document.createElement('button');
    annuler.type = 'button'; annuler.className = 'btn tel-annuler-selection';
    annuler.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    annuler.setAttribute('aria-label', 'Annuler la sélection');
    barre.insertBefore(annuler, barre.firstChild);
    annuler.addEventListener('click', function () { [].forEach.call(coches(), function (c) { c.click(); }); setTimeout(maj, 0); });
    // « Tout » coche toute la liste (la case de l'écran) ; « Libeller » et « Déplacer » sont des boutons comme les autres,
    // qui ouvrent les choix de leur liste d'origine dans un petit volet.
    var tout = document.createElement('button'); tout.type = 'button'; tout.className = 'tel-sel-tout'; tout.textContent = 'Tout';
    tout.setAttribute('aria-label', 'Tout sélectionner');
    tout.addEventListener('click', function () { var c = document.getElementById('msg-tout'); if (c) c.click(); setTimeout(maj, 0); });
    barre.appendChild(tout);
    [['msg-libeller', 'Libeller', 'tel-sel-libeller'], ['msg-deplacer', 'Déplacer', 'tel-sel-deplacer']].forEach(function (x) {
      var sel = document.getElementById(x[0]); if (!sel) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn tel-sel-liste ' + x[2]; b.textContent = x[1];
      b.addEventListener('click', function () { if (window.__telOuvrirListe) window.__telOuvrirListe(sel, { sansVide: true, sansCoche: true }); });
      sel.parentNode.insertBefore(b, sel);
    });
    function basculer(conv) { var c = conv && conv.querySelector('input[type="checkbox"]'); if (c) { c.click(); setTimeout(maj, 0); } }
    var minuterie = null, x0 = 0, y0 = 0, avale = false;
    function stop() { if (minuterie) { clearTimeout(minuterie); minuterie = null; } }
    window.__telAnnulerPression = stop;
    l.addEventListener('touchstart', function (e) {
      stop(); var conv = e.target.closest && e.target.closest('.conv');
      if (!conv || e.target.closest('[data-etoile], [data-fiche-cle], input')) return;
      var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY;
      minuterie = setTimeout(function () {
        minuterie = null; avale = true; basculer(conv);
        try { if (navigator.vibrate) navigator.vibrate(25); } catch (x) {}
      }, 450);
    }, { passive: true });
    l.addEventListener('touchmove', function (e) { var t = e.touches[0]; if (Math.abs(t.clientX - x0) > 10 || Math.abs(t.clientY - y0) > 10) stop(); }, { passive: true });
    l.addEventListener('touchend', function () { stop(); if (avale) setTimeout(function () { avale = false; }, 500); }, { passive: true });
    l.addEventListener('touchcancel', stop, { passive: true });
    l.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('.conv')) e.preventDefault(); });
    // Avant l'écran : le toucher qui suit une pression longue ne doit pas ouvrir le mail ; en sélection, un toucher coche.
    l.addEventListener('click', function (e) {
      var conv = e.target.closest && e.target.closest('.conv');
      if (e.target.closest && e.target.closest('input')) return;
      if (avale) { avale = false; if (conv) { e.preventDefault(); e.stopPropagation(); } return; }
      if (!conv || e.target.closest('input, [data-etoile], [data-fiche-cle]')) return;
      if (coches().length) { e.preventDefault(); e.stopPropagation(); basculer(conv); }
    }, true);
    document.addEventListener('change', function () { setTimeout(maj, 0); }, true);
    new MutationObserver(maj).observe(l, { childList: true, subtree: true });
    maj();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Bouton « retour » d'Android, côté écran de la boîte : chaque appui défait la dernière chose ouverte, dans cet ordre :
   question en cours, volet « Actions », fenêtre (écrire un mail, dossiers…), tiroir, sélection, mail ouvert, autre rubrique.
   Une fenêtre d'écriture se ferme par le même chemin que son « × » : le texte est gardé en brouillon, ou une question est posée.
   L'écran dit sans cesse à la coquille s'il lui reste un écran où revenir ; sinon la coquille laisse Android mettre l'appli de côté. */
(function () {
  if (window.__telRetourEcran) return; window.__telRetourEcran = true;
  function id(x) { return document.getElementById(x); }
  function visible(el) { return !!(el && !el.classList.contains('cache') && el.offsetParent !== null); }
  function etape() {
    var d = id('dialogue');
    if (d && !d.classList.contains('cache') && typeof fermerDialogue === 'function') return function () { fermerDialogue(false); };
    if (window.__telListeOuverte && window.__telListeOuverte()) return function () { window.__telFermerListe(); };
    var fa = id('feuille-actions');
    if ((fa && fa.classList.contains('ouverte')) || document.querySelector('.menu-actions')) { if (typeof fermerMenuActions === 'function') return function () { fermerMenuActions(); }; }
    var m = id('modale');
    if (m && !m.classList.contains('cache') && typeof fermerModale === 'function') return function () { fermerModale(); };
    var v = id('volet');
    if (v && v.classList.contains('ouvert') && typeof tiroir === 'function') return function () { tiroir(false); };
    if (document.documentElement.classList.contains('tel-selection')) { var a = document.querySelector('.tel-annuler-selection'); if (a) return function () { a.click(); }; }
    var vue = (typeof etat === 'object' && etat) ? etat.vue : '';
    var g = id('msg-grille');
    if (vue === 'messages' && g && g.classList.contains('detail')) { var r = document.querySelector('#msg-fil [data-fil-retour]'); if (r) return function () { r.click(); }; }
    if (vue && vue !== 'messages') {
      var b = document.querySelector('[data-mvue="messages"]') || document.querySelector('.volet .nav[data-vue="messages"]');
      if (b) return function () { b.click(); };
      if (typeof montrer === 'function') return function () { montrer('messages'); };
    }
    return null;
  }
  var dernier = null;
  function dire(force) {
    var peut = !!etape();
    if (!force && peut === dernier) return;
    dernier = peut;
    try { window.parent.postMessage({ boiteMail: 'retour-etat', peut: peut }, '*'); } catch (e) { /* seul */ }
  }
  window.addEventListener('message', function (ev) {
    var dd = ev.data || {};
    if (ev.source !== window.parent || dd.boiteMail !== 'retour') return;
    var f = etape();
    try { if (f) f(); } catch (e) { /* rien */ }
    setTimeout(function () { dire(true); }, 250);
  });
  setInterval(function () { dire(false); }, 300);
  setInterval(function () { dire(true); }, 3000);
  dire(true);
})();

/* Rubriques (Boîte, Campagnes, Modèles, Contacts, Carnet d'adresses) rangées dans le menu ☰ de la liste des mails, pour la place.
   Sur la liste des mails, la rangée du haut est cachée ; ☰ montre les autres pages en tuiles (un logo de couleur et son nom),
   puis, sous le mot « Dossiers », les dossiers et les libellés de la boîte. Le volet n'a ni titre ni bouton pour fermer : une poignée. Dans les autres rubriques,
   la rangée reste visible (c'est d'elle qu'on passe de l'une à l'autre). Les boutons du menu appuient sur ceux de la rangée. */
(function () {
  if (window.__telRubriques) return; window.__telRubriques = true;
  var TUILES = {
    campagnes: '<path d="M4 10v4l3 .6V9.4z"/><path d="M7 9.4l11-4.4v14l-11-4.4"/><path d="M8.6 15.2l1 4.3h2.6l-1-3.4"/>',
    modeles: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
    contacts: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 3.5 5"/>',
    carnet: '<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M3.5 7.5h3M3.5 12h3M3.5 16.5h3"/><circle cx="12.5" cy="10" r="2"/><path d="M9.5 15.5a3 3 0 0 1 6 0"/>',
    autre: '<rect x="4" y="4" width="16" height="16" rx="3"/>'
  };
  function id(x) { return document.getElementById(x); }
  setInterval(function () {
    var vue = (typeof etat === 'object' && etat) ? etat.vue : '';
    document.documentElement.classList.toggle('tel-vue-boite', vue === 'messages');
  }, 300);
  function demarrer() {
    var b = id('msg-ouvrir-dossiers');
    if (!b || typeof b.onclick !== 'function') return setTimeout(demarrer, 300);
    var avant = b.onclick;
    b.onclick = function () {
      var r = avant.apply(this, arguments);
      try {
        var rangee = [].slice.call(document.querySelectorAll('#sous-onglets button')).filter(function (x) { return !x.classList.contains('cache') && x.textContent.trim(); });
        var corps = id('modale-corps');
        // La rubrique où l'on est déjà (la Boîte) n'est pas répétée : le volet montre les autres pages en tuiles, puis les dossiers.
        rangee = rangee.filter(function (x) { return !(x.classList.contains('actif') || x.getAttribute('aria-selected') === 'true'); });
        if (rangee.length && corps && !corps.querySelector('.tel-rubriques')) {
          var bloc = document.createElement('div'); bloc.className = 'tel-rubriques';
          rangee.forEach(function (o) {
            var nom = o.textContent.trim(), sorte = /campagne/i.test(nom) ? 'campagnes' : /mod[èe]le/i.test(nom) ? 'modeles' : /carnet/i.test(nom) ? 'carnet' : /contact/i.test(nom) ? 'contacts' : 'autre';
            var c = document.createElement('button'); c.type = 'button'; c.className = 'tel-rubrique tel-r-' + sorte;
            c.innerHTML = '<span class="tel-rubrique-rond"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (TUILES[sorte] || TUILES.autre) + '</svg></span><span class="tel-rubrique-nom"></span>';
            c.querySelector('.tel-rubrique-nom').textContent = nom;
            c.addEventListener('click', function () { if (typeof fermerModale === 'function') fermerModale(); o.click(); });
            bloc.appendChild(c);
          });
          corps.insertBefore(bloc, corps.firstChild);
          var t = document.createElement('small'); t.className = 'tel-menu-titre'; t.textContent = 'Dossiers';
          corps.insertBefore(t, bloc.nextSibling);
        }
      } catch (e) { /* menu sans rubriques */ }
      return r;
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Glisser un mail vers la droite ou vers la gauche (comme Gmail) : seul le mail sous le doigt glisse ; derrière lui apparaît
   le logo de l'action (archiver, corbeille, lu, suivre). Au-delà d'un tiers de la largeur, l'action est faite par le même
   chemin que les boutons de l'écran (actionBoite). Actions choisies dans le menu ⚙ de l'appli (envoyées par la coquille). */
(function () {
  if (window.__telGlisser) return; window.__telGlisser = true;
  var CLE = 'boite-mail-glisser', reglage = { droite: 'archiver', gauche: 'corbeille' };
  try { var g = JSON.parse(localStorage.getItem(CLE) || '{}') || {}; if (g.droite) reglage.droite = g.droite; if (g.gauche) reglage.gauche = g.gauche; } catch (e) { /* défaut */ }
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (ev.source !== window.parent || d.boiteMail !== 'glisser') return;
    if (d.droite) reglage.droite = d.droite; if (d.gauche) reglage.gauche = d.gauche;
    try { localStorage.setItem(CLE, JSON.stringify(reglage)); } catch (e) { /* plein */ }
  });
  try { if (window.parent !== window) window.parent.postMessage({ boiteMail: 'glisser?' }, '*'); } catch (e) { /* seul */ }
  var ICO = {
    archiver: '<path d="M3 4h18v4H3z"/><path d="M5 8v11h14V8"/><path d="M10 12h4"/>',
    corbeille: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
    lu: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    suivre: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>'
  };
  var NOM = { archiver: 'Archiver', corbeille: 'Corbeille', lu: 'Lu', nonLu: 'Non lu', suivre: 'Suivre', nePlusSuivre: 'Ne plus suivre' };
  var COULEUR = { archiver: '#188038', corbeille: '#d93025', lu: '#1a73e8', suivre: '#e37400' };
  function demarrer() {
    var l = document.getElementById('msg-liste');
    if (!l || typeof actionBoite !== 'function') return setTimeout(demarrer, 300);
    if (getComputedStyle(l).position === 'static') l.style.position = 'relative';
    var fond = document.createElement('div'); fond.className = 'tel-glisse-fond'; fond.style.display = 'none'; l.appendChild(fond);
    var g = null;
    // fn quand la transition de « prop » est finie sur el, ou au plus tard après ms.
    function apres(el, prop, ms, fn) {
      var fait = false, t = 0;
      function fin(e) {
        if (e && (e.target !== el || e.propertyName !== prop)) return;
        if (fait) return; fait = true; clearTimeout(t); el.removeEventListener('transitionend', fin); fn();
      }
      el.addEventListener('transitionend', fin); t = setTimeout(fin, ms);
    }
    function actionPour(dx) { return dx > 0 ? reglage.droite : reglage.gauche; }
    function vraieAction(a, conv) {
      if (a === 'lu') return conv.classList.contains('non-lu') ? 'lu' : 'nonLu';
      if (a === 'suivre') { var e = conv.querySelector('[data-etoile]'); return e && e.classList.contains('on') ? 'nePlusSuivre' : 'suivre'; }
      return a;
    }
    function montrerFond(conv, dx) {
      var a = actionPour(dx);
      if (fond.parentNode !== l) l.appendChild(fond);   // l'écran redessine la liste : le fond revient sous le doigt
      if (!a || a === 'rien') { fond.style.display = 'none'; return; }
      var loin = Math.abs(dx) > conv.offsetWidth / 3;
      fond.style.display = 'flex'; fond.style.top = conv.offsetTop + 'px'; fond.style.height = conv.offsetHeight + 'px';
      fond.style.justifyContent = dx > 0 ? 'flex-start' : 'flex-end';
      fond.style.background = loin ? (COULEUR[a] || '#5f6368') : 'color-mix(in srgb, ' + (COULEUR[a] || '#5f6368') + ' 55%, var(--carte))';
      var cle = vraieAction(a, conv) + (dx > 0 ? 'd' : 'g');
      if (fond.dataset.cle !== cle) {
        fond.dataset.cle = cle;
        var ico = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICO[a] || '') + '</svg>', mot = '<span>' + (NOM[vraieAction(a, conv)] || '') + '</span>';
        fond.innerHTML = dx > 0 ? ico + mot : mot + ico;
      }
    }
    l.addEventListener('touchstart', function (e) {
      g = null;
      if (e.touches.length !== 1 || document.documentElement.classList.contains('tel-selection')) return;
      var conv = e.target.closest && e.target.closest('.conv');
      if (!conv || conv.classList.contains('en-envoi') || e.target.closest('input')) return;
      g = { conv: conv, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, actif: false, non: false };
    }, { passive: true });
    l.addEventListener('touchmove', function (e) {
      if (!g || g.non) return;
      var dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!g.actif) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g.non = true; return; }   // défilement de la liste
        if (Math.abs(dx) < 14) return;
        g.actif = true; g.conv.classList.add('tel-glisse');
        if (window.__telAnnulerPression) window.__telAnnulerPression();
      }
      if (e.cancelable) e.preventDefault();
      g.dx = dx; g.conv.style.transform = 'translateX(' + dx + 'px)';
      montrerFond(g.conv, dx);
    }, { passive: false });
    function fin() {
      if (!g || !g.actif) { g = null; return; }
      var conv = g.conv, dx = g.dx, a = actionPour(dx), loin = Math.abs(dx) > conv.offsetWidth / 3;
      g = null;
      window.__telAvaleClic = Date.now();
      conv.style.transition = 'transform .18s ease-out';
      if (loin && a && a !== 'rien') {
        var act = vraieAction(a, conv), retire = act === 'archiver' || act === 'corbeille';
        conv.style.transform = 'translateX(' + (dx > 0 ? '' : '-') + (retire ? '110%' : '0') + ')';
        var faire = function () {
          window.__telRetirerSurPlace = retire ? String(conv.dataset.conv) : '';
          try { actionBoite(act, '', [conv.dataset.conv]); } catch (e) { /* l'écran le dira */ } finally { window.__telRetirerSurPlace = ''; }
        };
        apres(conv, 'transform', 320, function () {
          if (!retire) { fond.style.display = 'none'; conv.style.transition = ''; conv.style.transform = ''; conv.classList.remove('tel-glisse'); return faire(); }
          // Le mail parti, sa place se referme en douceur (le fond coloré se replie avec elle), puis la liste suit.
          var h = conv.offsetHeight;
          conv.style.overflow = 'hidden'; conv.style.height = h + 'px'; conv.style.boxShadow = 'none'; fond.style.transition = 'height .16s ease-in, top .16s ease-in';
          void conv.offsetHeight;
          conv.style.transition = 'height .16s ease-in, padding .16s ease-in, margin .16s ease-in';
          conv.style.height = '0px'; conv.style.paddingTop = '0px'; conv.style.paddingBottom = '0px'; conv.style.marginTop = '0px'; conv.style.marginBottom = '0px'; conv.style.borderWidth = '0px';
          fond.style.height = '0px';
          // Attendre que la place soit vraiment refermée (sur un téléphone chargé, l'animation peut partir en retard).
          apres(conv, 'height', 320, function () { fond.style.display = 'none'; fond.style.transition = ''; faire(); });
        });
      } else {
        conv.style.transform = 'translateX(0)';
        setTimeout(function () { fond.style.display = 'none'; conv.style.transition = ''; conv.style.transform = ''; conv.classList.remove('tel-glisse'); }, 190);
      }
    }
    l.addEventListener('touchend', fin, { passive: true });
    l.addEventListener('touchcancel', fin, { passive: true });
    // Le toucher qui termine un glissement n'ouvre pas le mail.
    l.addEventListener('click', function (e) {
      if (window.__telAvaleClic && Date.now() - window.__telAvaleClic < 400) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Aperçu « Ordinateur » sur téléphone : le mail garde sa largeur d'ordinateur (680 px) mais est réduit pour tenir dans l'écran,
   au lieu de déborder et de faire défiler la fenêtre sur le côté. */
(function () {
  if (window.__telApercuOrdi) return; window.__telApercuOrdi = true;
  setInterval(function () {
    var c = document.getElementById('mc-cadre'), r = document.getElementById('mc-rendu');
    if (!c || !r || !c.offsetParent) return;
    if (c.classList.contains('ordi')) {
      var z = Math.min(1, (c.clientWidth || 340) / 680);
      if (r.style.width !== '680px') { r.style.width = '680px'; r.style.minWidth = '680px'; }
      if (r.style.zoom !== String(z)) r.style.zoom = String(z);
    } else if (r.style.zoom) { r.style.zoom = ''; r.style.width = ''; r.style.minWidth = ''; }
  }, 300);
})();

/* Fenêtre « Écrire » sur téléphone : le crayon (écrire), l'œil (aperçu) et le trombone (joindre un fichier) montent dans la barre
   du titre, à côté de « – », « ⋯ » et « × », au lieu d'occuper une bande à eux. Les boutons de l'écran sont déplacés tels quels
   (leurs actions restent les mêmes) ; une place vide garde leur nom dans la fenêtre pour l'écran. Fenêtre fermée : tout repart. */
(function () {
  if (window.__telTeteEcrire) return; window.__telTeteEcrire = true;
  var TROMBONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg>';
  function ranger() {
    var corps = document.getElementById('modale-corps'), m = document.getElementById('modale');
    var tete = m && m.querySelector('.modale-boite > header');
    if (!corps || !tete) return;
    var outils = tete.querySelector('.tel-tete-outils');
    // Plus de fenêtre d'écriture (fermée, ou autre chose dedans) : on enlève ce qu'on avait monté.
    if (outils && !corps.querySelector('.mc-bascule.tel-place')) { outils.remove(); outils = null; }
    var b = corps.querySelector('.mc-bascule:not(.tel-place)');
    if (!b || m.classList.contains('cache')) return;
    var place = document.createElement('div'); place.className = 'segment mc-bascule tel-place cache'; place.hidden = true;
    b.parentNode.insertBefore(place, b);
    if (outils) outils.remove();
    outils = document.createElement('span'); outils.className = 'tel-tete-outils';
    outils.appendChild(b);
    if (document.getElementById('mc-fichier')) {
      var j = document.createElement('label'); j.className = 'tel-joindre'; j.htmlFor = 'mc-fichier'; j.title = 'Joindre un fichier'; j.setAttribute('aria-label', 'Joindre un fichier'); j.innerHTML = TROMBONE;
      outils.appendChild(j);
    }
    var h = tete.querySelector('h2');
    if (h && h.nextSibling) tete.insertBefore(outils, h.nextSibling); else tete.appendChild(outils);
  }
  function demarrer() {
    var corps = document.getElementById('modale-corps');
    if (!corps) return setTimeout(demarrer, 300);
    new MutationObserver(ranger).observe(corps, { childList: true });
    var m = document.getElementById('modale'); if (m) new MutationObserver(ranger).observe(m, { attributes: true, attributeFilter: ['class'] });
    setInterval(ranger, 500);
    ranger();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Fenêtre « Écrire » sur téléphone : la mise en forme tient derrière un petit bouton « Aa » au bout de la ligne « Objet ».
   Un toucher déplie une rangée d'outils qui reste sous le titre pendant qu'on écrit (elle défile sur le côté) ; « Aa » la replie.
   « + Cci » rejoint la ligne « Cc ». Les boutons sont ceux de l'écran, déplacés ou montrés tels quels : leurs actions ne changent pas. */
(function () {
  if (window.__telMiseEnForme) return; window.__telMiseEnForme = true;
  var CLE = 'tel-mise-en-forme';
  function lire() { try { return localStorage.getItem(CLE) === '1'; } catch (e) { return false; } }
  function noter(v) { try { localStorage.setItem(CLE, v ? '1' : '0'); } catch (e) { /* pas de mémoire */ } }
  function bouton(classe, titre) {
    var b = document.createElement('button'); b.type = 'button'; b.className = classe; b.textContent = 'Aa';
    b.title = titre; b.setAttribute('aria-label', titre);
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });   // le curseur reste dans le texte
    return b;
  }
  function poser(o, ouvert) {
    o.classList.toggle('tel-mf-ouvert', ouvert);
    var an = document.querySelector('#mc-ecrire .tel-mf-ancre'); if (an) an.classList.toggle('tel-sous-barre', ouvert);
    var b = document.querySelector('#modale .tel-tete-outils .tel-mf-bouton'); if (b) { b.classList.toggle('actif', ouvert); b.setAttribute('aria-expanded', ouvert ? 'true' : 'false'); }
  }
  function ranger() {
    var o = document.querySelector('#modale #mc-ecrire .mc-outils'); if (!o) return;
    var tete = document.querySelector('#modale .modale-boite > header');
    if (tete) o.style.setProperty('--tel-tete', (getComputedStyle(tete).position === 'sticky' ? tete.offsetHeight : 0) + 'px');
    // « Aa » dans la barre du titre, à côté du crayon et de l'œil (Sévane, 2.12.2026 : posé sur le texte, il passait devant ce qu'on écrit).
    var to = tete && tete.querySelector('.tel-tete-outils');
    if (to && !to.querySelector('.tel-mf-bouton')) {
      var b = bouton('tel-mf-bouton', 'Mise en forme du texte');
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); }); // le curseur et le clavier restent dans le texte
      b.addEventListener('click', function (e) { e.preventDefault(); var oo = document.querySelector('#modale #mc-ecrire .mc-outils'); if (!oo) return; var v = !oo.classList.contains('tel-mf-ouvert'); noter(v); poser(oo, v); });
      to.insertBefore(b, to.children[1] || null);
      poser(o, o.getAttribute('data-tel-mf') ? o.classList.contains('tel-mf-ouvert') : lire());
    }
    if (o.getAttribute('data-tel-mf')) return;
    o.setAttribute('data-tel-mf', '1');
    var cci = document.getElementById('mc-voir-cci'), cc = document.getElementById('mc-cc'), ligneCc = cc && cc.closest('label');
    if (cci && ligneCc) { cci.textContent = 'Cci'; cci.title = 'Ajouter une copie cachée'; ligneCc.appendChild(cci); }
    poser(o, lire());
  }
  function demarrer() {
    var corps = document.getElementById('modale-corps');
    if (!corps) return setTimeout(demarrer, 300);
    new MutationObserver(ranger).observe(corps, { childList: true });
    setInterval(ranger, 500);
    ranger();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Gras, Italique, Souligné : toucher le bouton l'allume, le retoucher l'enlève tout de suite, même au clavier d'Android.
   Sans texte sélectionné, le navigateur se contente de noter « la suite sera (ou ne sera plus) en gras », et le clavier du téléphone,
   qui tient encore le dernier mot, continue comme avant. Ici le curseur change pour de bon de place : un point d'écriture invisible
   est posé dans une nouvelle partie en gras, ou juste après la partie en gras qu'on quitte (la suite du texte déjà en gras le reste).
   Ce point invisible est retiré dès qu'on le quitte. Avec du texte sélectionné, rien ne change : c'est l'écran qui fait. */
(function () {
  if (window.__telFormatNet) return; window.__telFormatNet = true;
  var VIDE = '​';
  var FAIT = {
    bold: function (e) { var w = e.style ? e.style.fontWeight : ''; return /^(B|STRONG)$/.test(e.tagName) || w === 'bold' || w === 'bolder' || Number(w) >= 600; },
    italic: function (e) { return /^(I|EM)$/.test(e.tagName) || !!(e.style && /italic|oblique/.test(e.style.fontStyle)); },
    underline: function (e) { return /^(U|INS)$/.test(e.tagName) || !!(e.style && /underline/.test(e.style.textDecoration + ' ' + e.style.textDecorationLine)); }
  };
  function oter(c, cmd) {
    if (cmd === 'bold') c.style.fontWeight = ''; else if (cmd === 'italic') c.style.fontStyle = ''; else { c.style.textDecoration = ''; c.style.textDecorationLine = ''; }
    if (!c.getAttribute('style')) c.removeAttribute('style');
  }
  function sortir(ed, sel, cmd) {
    var fait = FAIT[cmd], r = sel.getRangeAt(0), n = r.startContainer, chaine = [], cible = null, e;
    for (e = n.nodeType === 1 ? n : n.parentNode; e && e !== ed; e = e.parentNode) {
      if (!/^inline/.test(getComputedStyle(e).display)) break;
      chaine.push(e); if (fait(e)) cible = e;
    }
    if (!cible) return false;
    chaine = chaine.slice(0, chaine.indexOf(cible) + 1);
    var suite = document.createRange(); suite.setStart(r.startContainer, r.startOffset); suite.setEndAfter(cible);
    var reste = suite.extractContents();
    var point = document.createTextNode(VIDE), dehors = point;
    chaine.forEach(function (x) {   // les autres mises en forme (italique dans du gras, couleur…) continuent
      if (x.tagName === 'A') return;
      if (fait(x) && /^(B|STRONG|I|EM|U|INS)$/.test(x.tagName)) return;
      var c = x.cloneNode(false); c.removeAttribute('id');
      if (fait(x)) { oter(c, cmd); if (!c.attributes.length) return; }
      c.appendChild(dehors); dehors = c;
    });
    var parent = cible.parentNode, apres = cible.nextSibling;
    parent.insertBefore(dehors, apres);
    if (reste.textContent.replace(/​/g, '') || reste.querySelector('img, br')) parent.insertBefore(reste, apres);
    if (!cible.textContent.replace(/​/g, '') && !cible.querySelector('img, br')) parent.removeChild(cible);
    var p = document.createRange(); p.setStart(point, 1); p.collapse(true); sel.removeAllRanges(); sel.addRange(p);
    return true;
  }
  function entrer(sel, cmd) {
    var el = document.createElement(cmd === 'bold' ? 'b' : cmd === 'italic' ? 'i' : 'u'), point = document.createTextNode(VIDE);
    el.appendChild(point); sel.getRangeAt(0).insertNode(el);
    var p = document.createRange(); p.setStart(point, 1); p.collapse(true); sel.removeAllRanges(); sel.addRange(p);
    return true;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#modale .mc-outils [data-cmd]'); if (!b || !FAIT[b.dataset.cmd]) return;
    var ed = document.getElementById('mc-corps'), sel = window.getSelection(), cmd = b.dataset.cmd;
    if (!ed || !sel.rangeCount || !sel.isCollapsed || !ed.contains(sel.anchorNode)) return;
    var allume = false, fini = false;
    try { allume = document.queryCommandState(cmd); } catch (x) { return; }
    try { fini = allume ? sortir(ed, sel, cmd) : entrer(sel, cmd); } catch (x) { fini = false; }
    if (!fini) return;
    e.preventDefault(); e.stopImmediatePropagation();
    b.classList.toggle('cmd-on', !allume);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);
  // Le point d'écriture invisible ne reste jamais dans le mail : retiré dès que le curseur est ailleurs, et quand on quitte le texte.
  function nettoyer(tout) {
    var ed = document.getElementById('mc-corps'); if (!ed || ed.textContent.indexOf(VIDE) < 0) return;
    var sel = window.getSelection(), ici = !tout && sel.rangeCount ? sel.anchorNode : null, change = false;
    var w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null), t, liste = [];
    while ((t = w.nextNode())) if (t !== ici && t.data.indexOf(VIDE) >= 0) liste.push(t);
    liste.forEach(function (x) {
      var d = x.data.replace(/​/g, '');
      if (d) x.data = d; else if (x.parentNode) { var p = x.parentNode; p.removeChild(x); while (p !== ed && p.parentNode && !p.firstChild && /^(B|STRONG|I|EM|U|INS|SPAN|FONT)$/.test(p.tagName)) { var q = p.parentNode; q.removeChild(p); p = q; } }
      change = true;
    });
    if (change) ed.dispatchEvent(new Event('input', { bubbles: true }));
  }
  var compose = false, minuterie = 0;
  document.addEventListener('compositionstart', function () { compose = true; }, true);
  document.addEventListener('compositionend', function () { compose = false; }, true);
  document.addEventListener('selectionchange', function () { clearTimeout(minuterie); minuterie = setTimeout(function () { if (!compose) nettoyer(false); }, 400); });
  document.addEventListener('focusout', function (e) { if (e.target && e.target.id === 'mc-corps') nettoyer(true); }, true);
})();

/* Listes déroulantes (Pied de page, Documents d'un spectacle…) : au lieu de la grande liste d'Android aux lignes énormes,
   un volet compact monte du bas, comme les autres volets : une poignée, les choix, une coche devant celui en place.
   La liste d'origine reste dans la page et reçoit le choix (« change ») : ce que l'écran en fait ne change pas. */
(function () {
  if (window.__telListes) return; window.__telListes = true;
  var f = null;
  function fermer() { if (f) f.classList.remove('ouverte'); }
  function ouvrir(sel, opt) {
    opt = opt || {};
    if (!f) {
      f = document.createElement('div'); f.className = 'feuille-fond'; f.id = 'tel-feuille-liste'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
      f.innerHTML = '<div class="feuille-bas"><span class="poignee"></span><div class="feuille-actions-liste" role="listbox"></div></div>';
      document.body.appendChild(f);
      f.addEventListener('click', function (e) { if (e.target === f) fermer(); });
      if (typeof glisserPourFermer === 'function') glisserPourFermer(f.querySelector('.feuille-bas'), fermer, function () { return f.classList.contains('ouverte'); });
    }
    var l = f.querySelector('.feuille-actions-liste'); l.innerHTML = '';
    var champ = sel.closest('label'), nom = sel.getAttribute('aria-label') || sel.title || (champ ? (champ.firstChild && champ.firstChild.nodeType === 3 ? champ.firstChild.data : '') : '');
    f.setAttribute('aria-label', String(nom || 'Choisir').trim());
    function ligne(o) {
      if (o.tagName !== 'OPTION' || o.hidden || (opt.sansVide && !o.value)) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'tel-option' + (o.selected && !opt.sansCoche ? ' actif' : '');
      b.disabled = o.disabled; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', o.selected ? 'true' : 'false');
      var t = document.createElement('span'); t.textContent = String(o.textContent || '').trim() || '—'; b.appendChild(t);
      b.addEventListener('click', function () {
        fermer();
        if (sel.selectedIndex === o.index && !opt.sansCoche) return;
        sel.selectedIndex = o.index;
        sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
      l.appendChild(b);
    }
    [].forEach.call(sel.children, function (o) {
      if (o.tagName !== 'OPTGROUP') return ligne(o);
      if (o.label) { var g = document.createElement('small'); g.className = 'tel-option-groupe'; g.textContent = o.label; l.appendChild(g); }
      [].forEach.call(o.children, ligne);
    });
    if (!l.querySelector('.tel-option')) { var v = document.createElement('small'); v.className = 'tel-option-groupe'; v.textContent = 'Rien à choisir pour l\'instant.'; l.appendChild(v); }
    requestAnimationFrame(function () {
      f.classList.add('ouverte');
      var a = l.querySelector('.actif'); if (a && a.offsetTop + a.offsetHeight > l.clientHeight) l.scrollTop = a.offsetTop - l.clientHeight / 2;
    });
  }
  window.__telOuvrirListe = ouvrir; window.__telFermerListe = fermer;
  window.__telListeOuverte = function () { return !!(f && f.classList.contains('ouverte')); };
  function liste(e) {
    var s = e.target && e.target.closest ? e.target.closest('select') : null;
    return s && !s.multiple && !(s.size > 1) && !s.disabled ? s : null;
  }
  // La grande liste d'Android ne s'ouvre pas (appui retenu) ; le toucher ouvre le volet.
  document.addEventListener('mousedown', function (e) { if (liste(e)) e.preventDefault(); }, true);
  document.addEventListener('click', function (e) {
    var s = liste(e); if (!s) return;
    e.preventDefault(); e.stopPropagation();
    try { if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) document.activeElement.blur(); } catch (x) { /* rien */ }
    ouvrir(s, s.__telListe || {});
  }, true);
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && liste(e)) { e.preventDefault(); ouvrir(liste(e), liste(e).__telListe || {}); } }, true);
})();

/* Programmer l'envoi (Sévane, 1.12.2026 : « Échec : … Choisissez une heure à venir (au moins dans une minute) ») : la fenêtre acceptait
   une heure à 61 secondes, mais le moteur revérifie à l'arrivée, après l'enregistrement du brouillon : quelques secondes de route, ou une
   horloge de téléphone un peu en retard, et le mail était refusé après coup. Sur le téléphone, la fenêtre demande 3 minutes de marge
   et le dit tout de suite, avant de fermer le mail. (Les envois programmés partent de toute façon par passages.) */
(function () {
  if (window.__telProgMarge) return; window.__telProgMarge = true;
  var MARGE = 180000;
  function trop() {
    var d = document.getElementById('prog-date'), h = document.getElementById('prog-heure'); if (!d || !h || typeof heureGeneve !== 'function') return false;
    var dv = String(d.value || '').split('-').map(Number), hv = String(h.value || '').split(':').map(Number);
    if (dv.length < 3 || !dv[0] || !dv[1] || !dv[2] || hv.length < 2 || isNaN(hv[0]) || isNaN(hv[1])) return false; // la fenêtre le dit elle-même
    var ms = heureGeneve(dv[0], dv[1], dv[2], hv[0], hv[1]);
    return ms >= Date.now() && ms < Date.now() + MARGE;
  }
  var MOT = 'C\'est trop proche : choisissez une heure dans au moins 3 minutes, ou « Envoyer » tout de suite.';
  function dire() { var p = document.getElementById('prog-phrase'); if (p && trop()) { p.textContent = MOT; p.classList.add('avert'); } }
  /* Une heure refusée ne ferme plus la fenêtre (avant : elle se fermait, et il fallait tout rechoisir) ; le jour et l'heure choisis
     sont retenus dix minutes, pour les retrouver si on rouvre « Programmer l'envoi » après un échec. */
  var dernier = null;
  function retenir() { var d = document.getElementById('prog-date'), h = document.getElementById('prog-heure'); if (d && h && d.value && h.value) dernier = { d: d.value, h: h.value, le: Date.now() }; }
  document.addEventListener('click', function (e) {
    var ok = e.target.closest && e.target.closest('#dialogue-ok'); if (!ok || !document.getElementById('prog-date')) return;
    var p = document.getElementById('prog-phrase'), refuse = trop() || (p && p.classList.contains('avert'));
    if (!refuse) { retenir(); return; }
    e.preventDefault(); e.stopImmediatePropagation(); dire();
    try { if (typeof annoncer === 'function') annoncer(trop() ? MOT : p.textContent); } catch (x) { /* la phrase est déjà dans la fenêtre */ }
  }, true);
  ['input', 'change', 'click'].forEach(function (n) { document.addEventListener(n, function (e) { if (e.target.closest && e.target.closest('#dialogue')) setTimeout(function () { dire(); if (n !== 'click' || e.target.closest('[data-prog-choix]')) retenir(); }, 0); }); });
  function reprendre() {
    var d = document.getElementById('prog-date'), h = document.getElementById('prog-heure'); if (!d || !h || d.dataset.telRepris) return;
    d.dataset.telRepris = '1';
    if (!dernier || Date.now() - dernier.le > 600000 || (d.value === dernier.d && h.value === dernier.h)) return;
    var dv = dernier.d.split('-').map(Number), hv = dernier.h.split(':').map(Number);
    if (typeof heureGeneve !== 'function' || heureGeneve(dv[0], dv[1], dv[2], hv[0], hv[1]) < Date.now()) return;
    d.value = dernier.d; h.value = dernier.h; h.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function guetter() { var m = document.getElementById('dialogue-message'); if (!m) return setTimeout(guetter, 400); new MutationObserver(reprendre).observe(m, { childList: true, subtree: true }); }
  guetter();
})();

/* Rien ne défile sur le côté : si la page ou une fenêtre a été poussée de côté (champ qui prend la main, contenu trop large),
   elle revient aussitôt au bord gauche. Les rangées faites pour défiler (outils de mise en forme, onglets) ne sont pas touchées. */
(function () {
  if (window.__telPasDeCote) return; window.__telPasDeCote = true;
  function remettre(el) { if (el && el.scrollLeft) el.scrollLeft = 0; }
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t === document || t === document.documentElement || t === document.body) { if (window.scrollX) window.scrollTo(0, window.scrollY); remettre(document.documentElement); remettre(document.body); return; }
    if (t && t.matches && t.matches('.modale-boite, .modale-corps, main, .contenu, .appli, #msg-grille, .msg-colonne')) remettre(t);
  }, true);
})();

/* Volets d'options : un petit logo devant chaque ligne, choisi d'après ses mots (Répondre, Transférer, Corbeille…). */
(function () {
  if (window.__telLogosVolets) return; window.__telLogosVolets = true;
  var P = {
    repTous: '<path d="M7 8l-4 4 4 4"/><path d="M11 8l-4 4 4 4"/><path d="M7 12h8a6 6 0 0 1 6 6"/>',
    rep: '<path d="M9 8l-5 4 5 4"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
    transf: '<path d="M15 8l5 4-5 4"/><path d="M20 12H10a6 6 0 0 0-6 6"/>',
    nonLu: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/><circle cx="19" cy="5" r="3" fill="currentColor"/>',
    lu: '<path d="M3 10l9-6 9 6v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10l9 6 9-6"/>',
    etoile: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
    chercher: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    carnet: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0"/><path d="M19 8v6M16 11h6"/>',
    traduire: '<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8"/><path d="M11 5c0 3-2 6-6 8"/><path d="M13 21l4-9 4 9M14.5 18h5"/>',
    archiver: '<path d="M3 4h18v4H3z"/><path d="M5 8v11h14V8"/><path d="M10 12h4"/>',
    corbeille: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
    imprimer: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    dossier: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    libelle: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    code: '<path d="M9 8l-5 4 5 4M15 8l5 4-5 4"/>',
    telecharger: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 20h16"/>',
    bloquer: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    lien: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    crayon: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    copier: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    partager: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    groupe: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 3.5 5"/>',
    reglages: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    remettre: '<path d="M9 14l-5-5 5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    lieu: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    coche: '<path d="M4 12.5l5 5L20 6.5"/>',
    point: '<circle cx="12" cy="12" r="2" fill="currentColor"/>'
  };
  var REGLES = [
    [/répondre à tous/, 'repTous'], [/^répondre|réponse/, 'rep'], [/transf/, 'transf'], [/non lu/, 'nonLu'], [/(marquer|mettre).*\blu\b|^lu\b/, 'lu'],
    [/suivre|étoile/, 'etoile'], [/voir les mails|chercher|rechercher|conversations avec/, 'chercher'], [/carnet|contact|fiche/, 'carnet'],
    [/tradu/, 'traduire'], [/archiv/, 'archiver'], [/corbeille|supprim|effacer|retirer/, 'corbeille'], [/imprim|pdf/, 'imprimer'],
    [/déplacer|dossier|boîte de réception|ranger/, 'dossier'], [/libell|étiquet/, 'libelle'], [/original|source|en-tête/, 'code'],
    [/télécharg|pièce|enregistrer sous/, 'telecharger'], [/bloquer|spam|indésirable/, 'bloquer'], [/lien/, 'lien'],
    [/programm|plus tard|rappel|heure/, 'horloge'], [/modifier|éditer|renommer|brouillon|écrire/, 'crayon'], [/copier|dupliquer/, 'copier'],
    [/partag/, 'partager'], [/groupe|liste/, 'groupe'], [/réglage|paramètre|identité|pied/, 'reglages'], [/restaurer|remettre|annuler l/, 'remettre'],
    [/lieu|structure|relier/, 'lieu'], [/traité|terminé|fait\b/, 'coche'], [/mail|campagne|envoyer/, 'mail']
  ];
  function logo(texte) {
    var t = String(texte || '').toLowerCase();
    for (var i = 0; i < REGLES.length; i++) if (REGLES[i][0].test(t)) return P[REGLES[i][1]];
    return P.point;
  }
  function orner(racine) {
    [].forEach.call((racine || document).querySelectorAll('.feuille-choix:not([data-tel-ico])'), function (b) {
      b.setAttribute('data-tel-ico', '1');
      var titre = b.querySelector('b'); if (!titre) return;
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
      s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('class', 'tel-ico'); s.setAttribute('aria-hidden', 'true');
      s.innerHTML = logo(titre.textContent);
      b.insertBefore(s, b.firstChild);
    });
  }
  new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { orner(); return; } }).observe(document.documentElement, { childList: true, subtree: true });
  orner();
})();

/* Fondu des listes qui défilent dans les volets : en haut quand on a descendu, en bas quand il reste de la suite. */
(function () {
  if (window.__telFondu) return; window.__telFondu = true;
  var SEL = '.feuille-actions-liste, .feuille-bas .liste-cases, .menu-actions, .reglages-apercu, .atelier-apercu';
  function maj(el) {
    var haut = el.scrollTop > 2, bas = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
    el.classList.add('tel-fondu');
    el.style.setProperty('--tel-fh', haut ? '22px' : '0px');
    el.style.setProperty('--tel-fb', bas ? '22px' : '0px');
  }
  document.addEventListener('scroll', function (e) { var t = e.target; if (t && t.matches && t.matches(SEL)) maj(t); }, true);
  setInterval(function () { [].forEach.call(document.querySelectorAll(SEL), function (el) { if (el.offsetParent !== null) maj(el); }); }, 400);
})();

/* Mail ouvert, à la manière des applis mail de téléphone :
   - barre du haut : ← à gauche ; à droite Archiver, Corbeille, Non lu et ⋯ (le menu « Actions » de l'écran, déplacé tel quel) ;
   - objet en grand dessous, avec l'étoile du fil à droite ;
   - chaque message : rond avec l'initiale, nom seul en gras (l'adresse reste dans la fiche), date à droite, « À : » dessous ;
   - « Répondre » et ses voisins restent en bas. Les boutons passent par les mêmes chemins que l'écran (actionBoite, menus). */
(function () {
  if (window.__telLecteur) return; window.__telLecteur = true;
  var COULEURS = ['#e8710a', '#1a73e8', '#188038', '#d93025', '#9334e6', '#e37400', '#12a4af', '#c5221f', '#5f6368', '#b06000', '#3367d6', '#0b8043'];
  function couleur(n) { var h = 0, s = String(n || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return COULEURS[h % COULEURS.length]; }
  function initiale(n) { var m = String(n || '').replace(/^["'\s<(]+/, '').match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/); return m ? m[0].toUpperCase() : '?'; }
  var ICO = {
    archiver: '<path d="M3 4h18v4H3z"/><path d="M5 8v11h14V8"/><path d="M10 12h4"/>',
    corbeille: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
    nonLu: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    etoile: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>'
  };
  function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  function idFil() { try { return msg && msg.fil && msg.fil.id; } catch (e) { return null; } }
  function suivi(id) {
    var r = document.querySelector('#msg-liste .conv[data-conv="' + CSS.escape(id) + '"] [data-etoile]');
    if (r) return r.classList.contains('on');
    try { return !!(msg.fil && msg.fil.suivi); } catch (e) { return false; }
  }
  function revenir() { var r = document.querySelector('#msg-fil [data-fil-retour]'); if (r) r.click(); }
  function arranger() {
    var fil = document.getElementById('msg-fil'); if (!fil) return;
    var tete = fil.querySelector('.fil-tete'); if (!tete || tete.dataset.tel) return arrangerMessages(fil);
    tete.dataset.tel = '1';
    var h2 = tete.querySelector('h2'), id = idFil();
    var outils = document.createElement('div'); outils.className = 'tel-fil-outils';
    [['archiver', 'Archiver'], ['corbeille', 'Mettre à la corbeille'], ['nonLu', 'Marquer comme non lu']].forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'tel-fil-bouton tel-fb-' + x[0]; b.setAttribute('aria-label', x[1]); b.title = x[1]; b.innerHTML = svg(ICO[x[0]]);
      b.addEventListener('click', function () {
        var i = idFil(); if (!i || typeof actionBoite !== 'function') return;
        if (x[0] === 'nonLu') { revenir(); setTimeout(function () { actionBoite('nonLu', '', [i]); }, 60); return; }
        var brouillons = x[0] === 'corbeille' && bx.dossier === 'brouillons' && !bx.libelle; // là, seul le brouillon part : on reste sur la conversation
        actionBoite(x[0], '', [i]);
        if (!brouillons) setTimeout(revenir, 30);
      });
      outils.appendChild(b);
    });
    var menu = fil.querySelector('.fil-actions [data-fil-menu]');
    if (menu) { menu.classList.add('tel-fil-bouton'); outils.appendChild(menu); }
    tete.appendChild(outils);
    if (h2) {
      var ligne = document.createElement('div'); ligne.className = 'tel-objet';
      var t = document.createElement('h2'); t.textContent = h2.textContent; ligne.appendChild(t);
      if (id) {
        var e = document.createElement('button'); e.type = 'button'; e.className = 'tel-objet-etoile' + (suivi(id) ? ' on' : ''); e.setAttribute('aria-label', 'Suivre'); e.innerHTML = svg(ICO.etoile);
        e.addEventListener('click', function () {
          var on = !e.classList.contains('on'); e.classList.toggle('on', on); e.classList.remove('tel-pop'); void e.offsetWidth; e.classList.add('tel-pop');
          try { actionBoite(on ? 'suivre' : 'nePlusSuivre', '', [id]); } catch (x) { /* l'écran le dira */ }
        });
        ligne.appendChild(e);
      }
      tete.parentNode.insertBefore(ligne, tete.nextSibling);
      h2.classList.add('tel-cache');
    }
    arrangerMessages(fil);
  }
  // Sur ses propres messages, la photo du compte (celle du rond en haut de la liste) remplace l'initiale.
  function photos() {
    var c = window.__telCompte; if (!c || !c.photo || !c.email) return;
    [].forEach.call(document.querySelectorAll('#msg-fil .tel-av[data-tel-de]:not(.tel-av-photo)'), function (av) {
      if (av.getAttribute('data-tel-de') !== c.email.toLowerCase()) return;
      var i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer';
      i.onload = function () { av.classList.add('tel-av-photo'); av.textContent = ''; av.appendChild(i); };
      i.src = c.photo;
    });
  }
  window.__telPhotosFil = photos;
  function arrangerMessages(fil) {
    [].forEach.call(fil.querySelectorAll('.fil-message > header:not([data-tel])'), function (h) {
      h.dataset.tel = '1';
      var nomEl = h.querySelector('b .adr-entete') || h.querySelector('b'); if (!nomEl) return;
      var brut = nomEl.textContent.trim(), m = brut.match(/^(.*?)\s*<([^>]+)>\s*$/), nom = m && m[1].replace(/^"|"$/g, '').trim() ? m[1].replace(/^"|"$/g, '').trim() : (m ? m[2] : brut);
      if (m && nom !== brut) { nomEl.textContent = nom; nomEl.setAttribute('data-tel-adresse', m[2]); }
      // Date courte (« 14:05 » aujourd'hui, « 20 oct. » cette année) ; la date complète reste au toucher prolongé (title).
      var d = h.querySelector(':scope > small:not(.doux)'), dm = d && d.textContent.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\D+(\d{1,2})h(\d{2})/);
      if (dm) {
        var maint = new Date(), MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
        var j = +dm[1], mo = +dm[2], an = +dm[3];
        d.title = d.textContent;
        d.textContent = (j === maint.getDate() && mo === maint.getMonth() + 1 && an === maint.getFullYear()) ? dm[4] + ':' + dm[5] : j + ' ' + MOIS[mo - 1] + (an !== maint.getFullYear() ? ' ' + an : '');
      }
      var av = document.createElement('span'); av.className = 'tel-av'; av.setAttribute('aria-hidden', 'true');
      av.textContent = initiale(nom); av.style.background = couleur(nom);
      av.setAttribute('data-tel-de', String(m ? m[2] : (/@/.test(brut) ? brut : '')).toLowerCase());
      h.insertBefore(av, h.firstChild);
    });
    photos();
    plier(fil);
  }
  /* Conversation de plusieurs messages, comme dans les applis mail de téléphone : seuls le dernier message et ceux pas encore lus
     sont ouverts ; les autres se réduisent à une ligne (rond, nom, date, début du texte). Un toucher sur une ligne l'ouvre, un
     toucher sur l'en-tête d'un message ouvert le referme (le nom garde sa fiche). Au-delà de trois messages réduits, ceux du milieu
     se rangent derrière « N messages plus anciens ». Les brouillons gardent leur propre « Déplier ». Ce que la personne a ouvert
     ou fermé est gardé tant que la conversation reste à l'écran (l'écran la redessine parfois). */
  var choix = {}, anciensVus = {};
  var PJ = '<path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>';
  function messageDe(art) { try { return msg.fil.messages[Number(art.getAttribute('data-msg-i'))] || null; } catch (e) { return null; } }
  function cle(art) { var m = messageDe(art); return (idFil() || '') + '|' + (m && m.id ? m.id : art.getAttribute('data-msg-i')); }
  function depuisRecherche() { try { return !!(marquerRecherche.pour && msg.fil && marquerRecherche.pour.id === msg.fil.id); } catch (e) { return false; } }
  function mesurer(art) {
    var fr = art.querySelector('iframe.fil-corps'); if (!fr) return;
    var une = function () { if (window.__telAjusterLarge) window.__telAjusterLarge(fr); try { var d = fr.contentDocument; if (!d || !d.documentElement || !fr.offsetParent) return; fr.style.height = '0px'; fr.style.height = (Math.max(d.documentElement.scrollHeight, d.body ? d.body.scrollHeight : 0) + 8) + 'px'; } catch (e) { /* cadre illisible : hauteur d'origine */ } };
    une(); setTimeout(une, 350);
  }
  function ouvrirArt(art, oui, garder) {
    art.classList.toggle('tel-plie', !oui);
    if (garder) choix[cle(art)] = oui;
    if (oui) { art.classList.remove('tel-ouvre'); void art.offsetWidth; art.classList.add('tel-ouvre'); mesurer(art); }
  }
  function plier(fil) {
    var arts = [].filter.call(fil.querySelectorAll('article.fil-message[data-msg-i]'), function (a) { return !a.classList.contains('fil-brouillon'); });
    if (arts.length < 2 || depuisRecherche()) { arts.forEach(function (a) { if (a.classList.contains('tel-plie')) ouvrirArt(a, true); }); return; }
    var neufs = arts.filter(function (a) { return !a.hasAttribute('data-tel-pli'); });
    if (!neufs.length) return;
    neufs.forEach(function (a, k) {
      a.setAttribute('data-tel-pli', '1');
      var h = a.querySelector(':scope > header'), m = messageDe(a);
      if (h && !h.querySelector('.tel-extrait')) {
        var ex = document.createElement('span'); ex.className = 'tel-extrait';
        var t = ''; try { t = m && m.html ? (typeof texteDeHtml === 'function' ? texteDeHtml(m.html) : String(m.html).replace(/<[^>]*>/g, ' ')) : ''; } catch (e) { t = ''; }
        ex.textContent = String(t).replace(/\s+/g, ' ').trim().slice(0, 160) || ' ';
        h.appendChild(ex);
        if (a.querySelector('.pieces-jointes')) { var pj = document.createElement('span'); pj.className = 'tel-pj'; pj.setAttribute('aria-label', 'Pièce jointe'); pj.innerHTML = svg(PJ); h.appendChild(pj); }
      }
      var c = choix[cle(a)], dernier = a === arts[arts.length - 1];
      var ouvert = typeof c === 'boolean' ? c : (dernier || !!(m && m.nonLu));
      a.classList.toggle('tel-plie', !ouvert);
    });
    // trop de messages réduits d'affilée au début : ceux du milieu derrière un seul bouton
    if (!fil.querySelector('.tel-plus-anciens') && !anciensVus[idFil() || '']) {
      var reduits = []; for (var i = 0; i < arts.length - 1 && arts[i].classList.contains('tel-plie'); i++) reduits.push(arts[i]);
      if (reduits.length > 3) {
        var caches = reduits.slice(1, reduits.length - 1);
        caches.forEach(function (a) { a.classList.add('tel-masque'); });
        var b = document.createElement('button'); b.type = 'button'; b.className = 'tel-plus-anciens';
        b.innerHTML = '<b>' + caches.length + '</b><span>' + caches.length + ' messages plus anciens</span>';
        b.addEventListener('click', function () { anciensVus[idFil() || ''] = true; caches.forEach(function (a) { a.classList.remove('tel-masque'); }); b.remove(); });
        reduits[0].parentNode.insertBefore(b, reduits[0].nextSibling);
      }
    }
  }
  // Ligne réduite : tout toucher l'ouvre (avant la fiche du nom, qui écoute plus tôt que l'en-tête).
  window.addEventListener('click', function (e) {
    var h = e.target && e.target.closest && e.target.closest('#msg-fil article.tel-plie > header'); if (!h) return;
    e.preventDefault(); e.stopPropagation(); ouvrirArt(h.parentNode, true, true);
  }, true);
  // Message ouvert : un toucher sur son en-tête (hors nom, boutons et liens) le referme.
  document.addEventListener('click', function (e) {
    var h = e.target && e.target.closest && e.target.closest('#msg-fil article.fil-message[data-tel-pli]:not(.tel-plie):not(.fil-brouillon) > header'); if (!h) return;
    if (e.target.closest('button, a, input, select, textarea, label, .adr-entete, .fm-coin, [data-adr], [role="button"]')) return;
    ouvrirArt(h.parentNode, false, true);
  });
  function demarrer() {
    var fil = document.getElementById('msg-fil');
    if (!fil) return setTimeout(demarrer, 300);
    var yAvant = 0;
    window.addEventListener('scroll', function () {
      var y = window.scrollY || 0, t = fil.querySelector('.fil-tete'); if (!t) { yAvant = y; return; }
      if (y < 160 || y < yAvant - 6) t.classList.remove('tel-efface'); else if (y > yAvant + 6) t.classList.add('tel-efface');
      yAvant = y;
    }, { passive: true });
    new MutationObserver(arranger).observe(fil, { childList: true, subtree: true });
    arranger();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Mail plus large que l'écran (fait pour un ordinateur, avec une largeur fixe) : réduit pour tenir dans la largeur, comme dans
   Gmail sur téléphone, au lieu de défiler sur le côté. Un mail fait pour le téléphone ne change pas. Le cadre prend la largeur
   du mail et est réduit d'un bloc (zoom) : la hauteur mesurée par l'écran reste juste. */
(function () {
  if (window.__telAjusterLarge) return;
  function ajuster(fr) {
    var d, h; try { d = fr.contentDocument; h = d && d.documentElement; } catch (e) { return; }
    if (!h || !d.body || !fr.offsetParent || !fr.parentNode) return;
    var place = fr.parentNode.clientWidth;
    if (!place || fr.getAttribute('data-tel-place') === String(place)) return;
    fr.setAttribute('data-tel-place', String(place));
    fr.style.zoom = ''; fr.style.width = '';
    var cw = fr.clientWidth, sw = Math.max(h.scrollWidth, d.body.scrollWidth);
    if (cw && sw > cw + 4) { fr.style.width = sw + 'px'; fr.style.zoom = String(Math.max(0.2, cw / sw)); fr.classList.add('tel-reduit'); }
    else fr.classList.remove('tel-reduit');
    try { fr.style.height = '0px'; fr.style.height = (Math.max(h.scrollHeight, d.body.scrollHeight) + 8) + 'px'; } catch (e) { /* hauteur d'origine */ }
  }
  window.__telAjusterLarge = function (fr) { if (fr) { fr.removeAttribute('data-tel-place'); ajuster(fr); } };
  function tous() { [].forEach.call(document.querySelectorAll('#msg-fil iframe.fil-corps'), ajuster); }
  document.addEventListener('load', function (e) {
    var f = e.target; if (!f || f.tagName !== 'IFRAME' || !/\bfil-corps\b/.test(f.className || '')) return;
    f.removeAttribute('data-tel-place'); ajuster(f);
    setTimeout(function () { window.__telAjusterLarge(f); }, 600);
  }, true);
  window.addEventListener('resize', tous);
  setInterval(tous, 1000);   // message déplié, écran tourné : la place a changé
})();

/* Rond du compte à droite de la recherche (photo du profil Google, ou initiale en couleur) : un toucher demande à l'appli
   la liste des comptes (changer de boîte, en ajouter, réglages). L'appli dit à chaque écran quel compte il montre. */
(function () {
  if (window.__telRondCompte) return; window.__telRondCompte = true;
  var compte = null;
  function initiale(n) { var m = String(n || '').match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/); return m ? m[0].toUpperCase() : '?'; }
  function dessiner() {
    var barre = document.querySelector('.msg-colonne > .barre'); if (!barre || !compte) return;
    var b = barre.querySelector('.tel-compte');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'tel-compte';
      b.addEventListener('click', function () { try { window.parent.postMessage({ boiteMail: 'comptes?' }, '*'); } catch (e) { /* seul */ } });
      barre.appendChild(b);
    }
    var cle = [compte.nom, compte.email, compte.couleur, compte.photo].join('|');
    if (b.dataset.cle === cle) return;
    b.dataset.cle = cle;
    b.setAttribute('aria-label', 'Comptes : ' + (compte.email || compte.nom || ''));
    b.style.background = compte.couleur || '#1a73e8';
    b.textContent = initiale(compte.nom || compte.email);
    if (compte.photo) {
      var i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer';
      i.onload = function () { if (b.dataset.cle === cle) { b.textContent = ''; b.appendChild(i); } };
      i.src = compte.photo;
    }
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (ev.source !== window.parent || d.boiteMail !== 'compte') return;
    compte = { nom: String(d.nom || ''), email: String(d.email || ''), couleur: String(d.couleur || ''), photo: String(d.photo || '') };
    if (d.habit !== undefined) { try { var hb = /^(papier|verre|encre)$/.test(String(d.habit)) ? String(d.habit) : ''; if (hb) document.documentElement.setAttribute('data-tel-habit', hb); else document.documentElement.removeAttribute('data-tel-habit'); localStorage.setItem('tel-habit', hb); } catch (x) { /* sans mémoire */ } }
    window.__telCompte = compte; try { if (window.__telPhotosFil) window.__telPhotosFil(); } catch (e) { /* rien */ }
    dessiner();
  });
  try { if (window.parent !== window) window.parent.postMessage({ boiteMail: 'compte?' }, '*'); } catch (e) { /* seul */ }
  setInterval(dessiner, 1000);
})();

/* Actualiser la liste des mails :
   - tirer la liste vers le bas quand on est tout en haut : une roulette descend, puis tourne pendant la lecture de Gmail ;
   - toute seule chaque minute quand la liste est à l'écran (et qu'on ne fait rien d'autre), et dès le retour dans l'appli.
   Même chemin que l'écran (chargerFils, chargerDossiers) ; si on avait descendu plusieurs pages, on repart de la première. */
(function () {
  if (window.__telActualiser) return; window.__telActualiser = true;
  var dernier = Date.now(), tic = Date.now(), trous = 0;
  function id(x) { return document.getElementById(x); }
  function pret() { return typeof chargerFils === 'function' && typeof bx === 'object' && bx && id('msg-liste'); }
  function listeVisible() { var l = id('msg-liste'), g = id('msg-grille'); return !!(l && l.offsetParent !== null && !(g && g.classList.contains('detail'))); }
  function libre() {
    var m = id('modale'), fa = id('feuille-actions');
    return (!m || m.classList.contains('cache')) && !(fa && fa.classList.contains('ouverte')) && !document.documentElement.classList.contains('tel-selection') && !document.querySelector('#msg-liste .conv.tel-glisse');
  }
  function actualiser(fort) {
    if (!pret() || bx.charge) return false;
    try { if (typeof etat === 'object' && etat && etat.vue !== 'messages') return false; } catch (e) { /* écran sans vues */ }
    if ((bx.pile || []).length) { if ((window.scrollY || 0) > 400 && !fort) return false; bx.pile = []; bx.debut = 0; bx.jeton = ''; window.scrollTo(0, 0); }
    // Toujours la vraie première page : la réserve de cette liste est écartée quand on repart du début après avoir défilé.
    try { if (fort && bx.cache) { var c0 = bx.cache[cleListe()]; if (c0 && !c0.attente) c0.__le = 0; } } catch (e) { /* comme avant */ }
    dernier = Date.now();
    // Page arrivée avec des trous (Gmail freiné : des mails n'ont pas pu être lus) : relue au passage suivant même si rien de neuf
    // n'est arrivé, trois fois au plus ; sinon elle était resservie telle quelle, et les mails manquants le restaient.
    try {
      var ct = cleListe(), p1 = bx.cache[ct], courte = p1 && !p1.attente && p1.suite && p1.fils.length < 30 && !bx.contactsSeuls && bx.dossier !== 'brouillons';
      if (!courte) trous = 0; else if (trous < 3) { trous++; delete window.__copieBoite().rep.listes[ct]; }
    } catch (e) { /* comme avant */ }
    // Demandée à la main : la liste est vraiment relue dans Gmail, même si elle vient d'être préchargée.
    if (fort) { try { var cl = cleListe(); if (bx.cache && bx.cache[cl] && !bx.cache[cl].attente) bx.cache[cl].__le = 0; } catch (e) { /* comme avant */ } }
    try { chargerFils(); } catch (e) { return false; }
    try { chargerDossiers(); } catch (e) { /* compteurs plus tard */ }
    return true;
  }
  window.__telActualiserListe = actualiser;
  // Revenu tout en haut d'une liste qu'on a fait défiler : les pages du dessus datent de leur première lecture, on les relit.
  var hautVu = 0;
  window.addEventListener('scroll', function () {
    if ((window.scrollY || 0) > 30 || !(bx.pile || []).length || Date.now() - hautVu < 20000) return;
    if (!listeVisible() || !libre()) return;
    hautVu = Date.now(); actualiser(true);
  }, { passive: true });
  // Toute seule : chaque minute, et au retour (minuteries arrêtées pendant le sommeil : grand écart entre deux tics).
  setInterval(function () {
    var t = Date.now(), reveil = t - tic > 30000; tic = t;
    if (document.hidden || !listeVisible() || !libre()) return;
    if (reveil || t - dernier > 60000) actualiser(false);
  }, 5000);
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent || (ev.data || {}).boiteMail !== 'reveil') return;
    if (listeVisible() && libre() && Date.now() - dernier > 5000) actualiser(false);
    else if (typeof rafraichirFilOuvert === 'function' && typeof msg === 'object' && msg && msg.fil) { try { rafraichirFilOuvert(true); } catch (e) { /* plus tard */ } }
  });
  // Tirer pour actualiser.
  var rond = document.createElement('div'); rond.className = 'tel-tirer';
  rond.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4h-4"/></svg>';
  function demarrer() {
    var l = id('msg-liste'); if (!l || !document.body) return setTimeout(demarrer, 300);
    document.body.appendChild(rond);
    var t = null, MAX = 90, SEUIL = 64;
    function haut() { var b = document.querySelector('.msg-colonne > .barre'), r = b && b.getBoundingClientRect(); return Math.max(0, r ? r.bottom : 60); }
    function poser(d) {
      rond.style.top = (haut() - 40) + 'px';
      rond.style.transform = 'translate(-50%, ' + d + 'px) rotate(' + (d * 4) + 'deg)';
      rond.style.opacity = String(Math.min(1, d / SEUIL));
      rond.classList.toggle('pret', d >= SEUIL);
    }
    function ranger() { rond.classList.remove('tourne', 'pret', 'tire'); rond.style.transition = 'transform .2s, opacity .2s'; rond.style.transform = 'translate(-50%, 0) scale(.6)'; rond.style.opacity = '0'; setTimeout(function () { rond.style.transition = ''; rond.style.display = 'none'; }, 220); }
    l.addEventListener('touchstart', function (e) {
      t = null;
      if (e.touches.length !== 1 || (window.scrollY || 0) > 0 || !libre() || rond.classList.contains('tourne')) return;
      t = { y: e.touches[0].clientY, x: e.touches[0].clientX, d: 0, actif: false };
    }, { passive: true });
    l.addEventListener('touchmove', function (e) {
      if (!t) return;
      var dy = e.touches[0].clientY - t.y, dx = e.touches[0].clientX - t.x;
      if (!t.actif) {
        if (dy < 8 || Math.abs(dx) > dy || (window.scrollY || 0) > 0) { if (Math.abs(dx) > 10 || dy < -4) t = null; return; }
        t.actif = true; rond.style.display = 'flex'; rond.style.transition = ''; rond.classList.add('tire');
        if (window.__telAnnulerPression) window.__telAnnulerPression();
      }
      if (e.cancelable) e.preventDefault();
      t.d = Math.min(MAX, Math.max(0, (dy - 8) * 0.5)); poser(t.d);
    }, { passive: false });
    function fin() {
      if (!t || !t.actif) { t = null; return; }
      var d = t.d; t = null;
      if (d < SEUIL) return ranger();
      rond.classList.remove('tire'); rond.classList.add('tourne'); rond.style.transition = 'transform .15s'; rond.style.transform = 'translate(-50%, ' + SEUIL + 'px)'; rond.style.opacity = '1';
      actualiser(true); var debut = Date.now(), vu = false;
      var guet = setInterval(function () {
        if (bx.charge) vu = true;
        if ((!bx.charge && (vu || Date.now() - debut > 600)) || Date.now() - debut > 15000) { clearInterval(guet); ranger(); }
      }, 150);
    }
    l.addEventListener('touchend', fin, { passive: true });
    l.addEventListener('touchcancel', fin, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Taille et couleur du texte sur téléphone (Sévane, 1.12.2026).
   Taille : sans texte sélectionné, l'écran répondait « Sélectionnez d'abord le texte ». Ici la taille choisie vaut pour ce qu'on va écrire :
   un point d'écriture invisible est posé dans une partie à cette taille (le même procédé que pour le gras ; il est retiré dès qu'on le quitte).
   Couleur : à la place de la grande fenêtre d'Android « Sélectionner une couleur », un volet compact de pastilles monte du bas.
   « Autre couleur… » montre deux réglettes (teinte, du sombre au clair) avec un aperçu de la couleur en cours, réglé au départ sur une couleur vive. Avec du texte sélectionné, c'est toujours l'écran qui colore. */
(function () {
  if (window.__telTailleCouleur) return; window.__telTailleCouleur = true;
  var VIDE = '​', plage = null;
  function corps() { return document.getElementById('mc-corps'); }
  function garder() { var s = window.getSelection(), c = corps(); if (s && s.rangeCount && c && c.contains(s.getRangeAt(0).commonAncestorContainer)) plage = s.getRangeAt(0).cloneRange(); }
  document.addEventListener('selectionchange', garder);
  function curseur() {   // remet le curseur dans le texte du mail (à la fin s'il n'y était pas) et rend la sélection
    var c = corps(); if (!c) return null;
    var s = window.getSelection();
    if (!s.rangeCount || !c.contains(s.getRangeAt(0).commonAncestorContainer)) {
      c.focus(); s.removeAllRanges();
      if (plage && document.contains(plage.startContainer)) s.addRange(plage);
      else { var r = document.createRange(); r.selectNodeContents(c); r.collapse(false); s.addRange(r); }
    }
    return s;
  }
  function pourLaSuite(style, valeur) {
    var c = corps(), s = curseur(); if (!c || !s || !s.rangeCount || !s.isCollapsed) return false;
    var el = document.createElement('span'), point = document.createTextNode(VIDE);
    el.style[style] = valeur; el.appendChild(point); s.getRangeAt(0).insertNode(el);
    var p = document.createRange(); p.setStart(point, 1); p.collapse(true); s.removeAllRanges(); s.addRange(p);
    c.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  // Taille : l'écran appelle « annoncer » quand rien n'est sélectionné ; à ce moment la taille demandée est dans son champ.
  function brancherTaille() {
    if (typeof window.annoncer !== 'function' || window.annoncer.__tel) return;
    var avant = window.annoncer;
    var neuf = function (texte) {
      if (/^Sélectionnez d.abord le texte à agrandir/.test(String(texte || ''))) {
        var inp = document.querySelector('#modale .mc-px input'), px = inp ? Math.max(1, Math.min(100, Math.round(Number(inp.value) || 0))) : 0;
        try { if (px && pourLaSuite('fontSize', px + 'px')) return; } catch (e) { /* on laisse le message */ }
      }
      return avant.apply(this, arguments);
    };
    neuf.__tel = true; window.annoncer = neuf;
  }
  brancherTaille(); document.addEventListener('DOMContentLoaded', brancherTaille);

  var COULEURS = ['#000000', '#444444', '#777777', '#aaaaaa', '#d0d0d0', '#ffffff', '#7d3c5e', '#b0245a',
    '#d93025', '#e8710a', '#f9ab00', '#f6d743', '#8a6d3b', '#5d4037', '#188038', '#34a853',
    '#00897b', '#12b5cb', '#1a73e8', '#174ea6', '#3f51b5', '#7b1fa2', '#a142f4', '#e52592'];
  var f = null;
  function fermer() { if (f) f.classList.remove('ouverte'); }
  function colorer(v) {
    var c = corps(), champ = document.getElementById('mc-couleur'), s = curseur(); if (!c || !champ || !s) return;
    if (s.isCollapsed) { try { pourLaSuite('color', v); } catch (e) { /* rien */ } champ.value = v; }
    else { champ.value = v; champ.dispatchEvent(new Event('input', { bubbles: true })); }
    var a = document.querySelector('#modale .mc-couleur'); if (a) a.style.color = v;
  }
  function hex(h, l) {   // teinte (0 à 360) et clarté (0 à 100), couleur toujours vive
    var sa = 0.85, li = l / 100, k = sa * Math.min(li, 1 - li);
    function c(n) { var x = (n + h / 30) % 12, v = li - k * Math.max(-1, Math.min(x - 3, 9 - x, 1)); return ('0' + Math.round(v * 255).toString(16)).slice(-2); }
    return '#' + c(0) + c(8) + c(4);
  }
  function perso() {
    var t = f.querySelector('.tel-fc-teinte'), cl = f.querySelector('.tel-fc-clair'), v = hex(Number(t.value), Number(cl.value));
    f.querySelector('.tel-fc-pastille').style.background = v; f.querySelector('.tel-fc-exemple').style.color = v;
    cl.style.background = 'linear-gradient(90deg, ' + hex(Number(t.value), 8) + ', ' + hex(Number(t.value), 48) + ', ' + hex(Number(t.value), 88) + ')';
    return v;
  }
  function ouvrir() {
    if (!f) {
      f = document.createElement('div'); f.className = 'feuille-fond'; f.id = 'tel-feuille-couleur'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
      f.innerHTML = '<div class="feuille-bas"><span class="poignee"></span><p class="tel-fc-titre">Couleur du texte</p><div class="tel-fc-grille">' +
        COULEURS.map(function (c) { return '<button type="button" data-tel-couleur="' + c + '" style="background:' + c + '" aria-label="Couleur ' + c + '"></button>'; }).join('') +
        '</div><button type="button" class="tel-fc-autre">Autre couleur…</button>' +
        '<div class="tel-fc-perso" hidden><div class="tel-fc-apercu"><span class="tel-fc-pastille"></span><span class="tel-fc-exemple">Texte dans cette couleur</span></div>' +
        '<label>Teinte<input type="range" class="tel-fc-teinte" min="0" max="360" step="1" value="330" aria-label="Teinte"></label>' +
        '<label>Du sombre au clair<input type="range" class="tel-fc-clair" min="8" max="88" step="1" value="45" aria-label="Du sombre au clair"></label>' +
        '<button type="button" class="tel-fc-ok">Utiliser cette couleur</button></div></div>';
      document.body.appendChild(f);
      f.addEventListener('mousedown', function (e) { e.preventDefault(); });
      f.addEventListener('pointerdown', function (e) { e.preventDefault(); });
      f.addEventListener('click', function (e) {
        if (e.target === f) return fermer();
        var b = e.target.closest('[data-tel-couleur]');
        if (b) { fermer(); return colorer(b.getAttribute('data-tel-couleur')); }
        if (e.target.closest('.tel-fc-autre')) { f.querySelector('.tel-fc-perso').hidden = false; f.querySelector('.tel-fc-autre').hidden = true; return perso(); }
        if (e.target.closest('.tel-fc-ok')) { fermer(); return colorer(perso()); }
      });
      // Les deux réglettes : on laisse le doigt les déplacer (le reste du volet garde le curseur dans le texte).
      Array.prototype.forEach.call(f.querySelectorAll('input[type="range"]'), function (r) {
        r.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); r.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        r.addEventListener('input', perso);
      });
      if (typeof glisserPourFermer === 'function') glisserPourFermer(f.querySelector('.feuille-bas'), fermer, function () { return f.classList.contains('ouverte'); });
    }
    var champ = document.getElementById('mc-couleur'), ici = champ ? String(champ.value).toLowerCase() : '';
    Array.prototype.forEach.call(f.querySelectorAll('[data-tel-couleur]'), function (b) { b.classList.toggle('choisie', b.getAttribute('data-tel-couleur') === ici); });
    f.querySelector('.tel-fc-perso').hidden = true; f.querySelector('.tel-fc-autre').hidden = false;
    f.classList.add('ouverte');
  }
  document.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('#modale .mc-couleur')) { garder(); e.preventDefault(); } }, true);
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('#modale .mc-couleur')) return;
    if (!document.documentElement.classList.contains('telephone')) return;
    e.preventDefault(); e.stopImmediatePropagation(); ouvrir();
  }, true);
})();

/* Retours de Sévane sur la mise en forme (1.12.2026).
   « ⌫ Format » : un toucher par erreur ne fait plus tout perdre, le message propose « Annuler » pendant 12 secondes.
   Lien : le clavier ne met plus de majuscule ni de correction dans l'adresse, et le nom du site est remis en minuscules.
   Volet « Mise en forme » : le bouton du bas s'appelle « Éditer dans Modèles », sur une ligne. */
(function () {
  if (window.__telFormatRetours) return; window.__telFormatRetours = true;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#modale .mc-outils [data-cmd="removeFormat"]'); if (!b) return;
    var c = document.getElementById('mc-corps'); if (!c) return;
    var avant = c.innerHTML;
    setTimeout(function () {
      if (c.innerHTML === avant || typeof annoncerLien !== 'function') return;
      annoncerLien('Mise en forme retirée. ', 'Annuler', function () {
        if (!document.contains(c)) return;
        c.innerHTML = avant; c.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof annoncer === 'function') annoncer('Mise en forme remise.');
      });
    }, 60);
  }, true);
  function estLien(ch) { return ch && !ch.classList.contains('cache') && /^https:\/\//.test(ch.placeholder || ''); }
  function champLien() {
    var ch = document.getElementById('dialogue-champ'); if (!ch) return;
    var lien = estLien(ch);
    ch.setAttribute('autocapitalize', lien ? 'none' : 'sentences'); ch.setAttribute('autocorrect', lien ? 'off' : 'on');
    ch.spellcheck = !lien; if (lien) ch.setAttribute('inputmode', 'url'); else ch.removeAttribute('inputmode');
  }
  function minuscules() {   // « Compagnie.exemple.com » devient « compagnie.exemple.com » ; ce qui suit le nom du site n'est pas touché
    var ch = document.getElementById('dialogue-champ'); if (!estLien(ch)) return;
    var v = String(ch.value || '').trim(), m = v.match(/^([a-z]+:\/\/)?([^\/?#\s]+)(.*)$/i);
    if (m && !/^(mailto|tel):/i.test(v)) ch.value = (m[1] || '').toLowerCase() + m[2].toLowerCase() + m[3];
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#dialogue-ok')) minuscules(); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target && e.target.id === 'dialogue-champ') minuscules(); }, true);
  // « Tester anti-spam » : dire clairement que c'est le mail en cours qui est noté, et à quoi sert l'adresse demandée.
  function antiSpam() {
    Array.prototype.forEach.call(document.querySelectorAll('.volet-antispam:not(.cache)'), function (z) {
      var t = z.querySelector('.as-tete + .as-texte'); if (!t || t.getAttribute('data-tel')) return;
      t.setAttribute('data-tel', '1');
      var lien = t.querySelector('a'); t.textContent = '';
      var p = document.createElement('span'); p.textContent = 'Ce test donne une note sur 10 au mail que vous êtes en train d\'écrire : il dit s\'il risque d\'arriver dans les spams. Le site mail-tester.com vous prête une adresse ; un exemplaire de ce mail part vers elle, et seulement vers elle.';
      t.appendChild(p);
      var o = document.createElement('ol'); o.className = 'tel-as-etapes';
      ['', 'Copiez l\'adresse affichée par le site et collez-la ci-dessous.', 'Touchez « Envoyer le test », puis « Voir la note ».'].forEach(function (x, i) {
        var li = document.createElement('li'); if (i === 0 && lien) { lien.textContent = 'Ouvrez mail-tester.com ↗'; li.appendChild(lien); } else li.textContent = x || 'Ouvrez mail-tester.com.'; o.appendChild(li);
      });
      t.appendChild(o);
      var s2 = document.createElement('small'); s2.textContent = '3 essais gratuits par 24 heures.'; t.appendChild(s2);
      var c = z.querySelector('.as-champ'); if (c && c.firstChild && c.firstChild.nodeType === 3) c.firstChild.nodeValue = 'Adresse prêtée par mail-tester';
      var tete = z.querySelector('.as-tete b'); if (tete) tete.textContent = 'Tester ce mail contre les spams';
    });
  }
  setInterval(antiSpam, 400);
  // Aperçu : l'avertissement disait « Le mail peut quand même partir » alors que « Envoyer » le refuse. Une seule consigne partout.
  function avertis() {
    Array.prototype.forEach.call(document.querySelectorAll('.avert'), function (z) {
      if (z.getAttribute('data-tel') === z.textContent) return;
      Array.prototype.forEach.call(z.childNodes, function (n) {
        if (n.nodeType !== 3) return;
        if (/image d.exemple/.test(n.nodeValue) && /peut quand même partir/.test(n.nodeValue)) n.nodeValue = 'Il reste une image d\'exemple (photo factice d\'un bloc) : remplacez-la ou retirez le bloc avant d\'envoyer. ';
        else if (/pas encore d.adresse/.test(n.nodeValue) && /peut quand même partir/.test(n.nodeValue)) n.nodeValue = 'Un bouton ou un lien n\'a pas encore d\'adresse : complétez-le avant d\'envoyer. ';
      });
      z.setAttribute('data-tel', z.textContent);
    });
  }
  setInterval(avertis, 500);
  function tiroir() { var p = document.getElementById('ti-plein'); if (p && !p.getAttribute('data-tel')) { p.setAttribute('data-tel', '1'); p.textContent = 'Éditer dans Modèles →'; } }
  function demarrer() {
    var d = document.getElementById('dialogue'); if (!d) return setTimeout(demarrer, 300);
    new MutationObserver(champLien).observe(d, { attributes: true, subtree: true, attributeFilter: ['class', 'placeholder'] });
    new MutationObserver(tiroir).observe(document.body, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Après « Mail envoyé » : Gmail met une ou deux secondes à ranger le mail dans Envoyés. La liste à l'écran est relue une
   seconde fois un peu plus tard, pour que le mail qui vient de partir y apparaisse sans rien toucher (Sévane, 1.12.2026). */
(function () {
  if (window.__telApresEnvoi) return; window.__telApresEnvoi = true;
  function demarrer() {
    var m = document.getElementById('message'); if (!m) return setTimeout(demarrer, 300);
    var vu = '';
    new MutationObserver(function () {
      var t = m.textContent || ''; if (t === vu) return; vu = t;
      if (!/^Mail envoyé/.test(t)) return;
      // Une seule relecture, discrète, quand Gmail a rangé le mail dans Envoyés ; rien si un mail est ouvert (Sévane, 2.12.2026 : « sensation directe »).
      setTimeout(function () { try { var g = document.getElementById('msg-grille'); if (g && g.classList.contains('detail')) return; if (window.__telActualiserListe) window.__telActualiserListe(true); } catch (e) { /* plus tard */ } }, 8000);
    }).observe(m, { childList: true, characterData: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Chargements dans l'habit de l'écran de départ (Sévane, 1.12.2026) : à la place des mots « Lecture de Gmail… », « Ouverture… »,
   « Lecture… », les mêmes formes grises qui respirent : des lignes de mails pour une liste, une carte pour un mail qui s'ouvre.
   Le mot reste pour les lecteurs d'écran. Rien d'autre ne change : dès que le contenu arrive, l'écran le pose comme avant. */
(function () {
  if (window.__telSquelettes) return; window.__telSquelettes = true;
  var LIGNE = '<div class="tel-sq-ligne"><b></b><span><i></i><i></i><i></i></span></div>';
  var FORMES = {
    'Lecture de Gmail…': function () { return new Array(8).join(LIGNE); },
    'Ouverture…': function () { return '<div class="tel-sq-titre"><i></i></div><div class="tel-sq-carte">' + LIGNE + '<p><i></i><i></i><i></i><i></i><i></i></p></div>'; },
    'Lecture…': function () { return '<p><i></i><i></i><i></i></p>'; }
  };
  function habiller(p) {
    var mot = (p.textContent || '').trim(), f = FORMES[mot]; if (!f || p.classList.contains('tel-sq')) return;
    p.classList.add('tel-sq'); p.setAttribute('aria-label', mot); p.setAttribute('role', 'status'); p.removeAttribute('style');
    p.innerHTML = '<span class="tel-sq-mot">' + mot + '</span>' + f();
  }
  function passer(racine) { if (racine && racine.querySelectorAll) Array.prototype.forEach.call(racine.querySelectorAll('p.doux'), function (p) { if (!p.firstElementChild) habiller(p); }); }
  function demarrer() {
    passer(document.body);
    new MutationObserver(function (l) { l.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType !== 1) return; if (n.matches && n.matches('p.doux') && !n.firstElementChild) habiller(n); else passer(n); }); }); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();

/* Rien ne se coupe « dans du blanc » (Sévane, 1.12.2026) : dans un volet ou une fenêtre, dès que le contenu a défilé sous une zone
   fixe (poignée, titre), un trait fin marque la limite et le contenu s'estompe juste dessous, au lieu d'être tranché net. */
(function () {
  if (window.__telCoupe) return; window.__telCoupe = true;
  var VOLETS = '.feuille-bas, .modale-boite, #mc-tiroir, .tel-comptes-boite, .menu-roue, .menu-actions, #tel-liste';
  document.addEventListener('scroll', function (e) {
    var z = e.target; if (!z || z.nodeType !== 1 || !z.closest) return;
    var volet = z.closest(VOLETS); if (!volet || volet === z) return;   // le volet lui-même qui défile est coupé par son propre bord
    var coupe = z.scrollTop > 3, p = z.parentNode;
    z.classList.toggle('tel-coupe', coupe);
    if (p && p.nodeType === 1 && z.offsetTop > 4 && getComputedStyle(p).position !== 'static') { p.style.setProperty('--tel-coupe-y', z.offsetTop + 'px'); p.classList.toggle('tel-coupe-trait', coupe); }
  }, true);
})();

/* Éditeur d'un modèle (ou d'un pied de page) : la barre du bas et les boutons flottants s'effacent, on est en train d'écrire
   (demande de Sévane du 30.11, rappelée le 1.12.2026). Ils reviennent dès qu'on quitte l'éditeur. */
(function () {
  if (window.__telEdition) return; window.__telEdition = true;
  setInterval(function () {
    var a = document.getElementById('atelier'), v = document.getElementById('vue-modeles');
    var oui = !!(a && v && !v.classList.contains('cache') && a.offsetParent !== null && a.offsetHeight > 0);
    document.documentElement.classList.toggle('tel-edition', oui);
  }, 300);
})();

/* Visionneuse de pièce jointe (Sévane, 1.12.2026) : pincer à deux doigts agrandit le document (PDF ou image), plus toute la page.
   Le PDF garde son propre zoom (celui des boutons − / +) : le pincement lui est transmis comme le « Ctrl + molette » qu'il connaît. */
(function () {
  if (window.__telVisionneuse) return; window.__telVisionneuse = true;
  var g = null;
  var ecart = function (t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy) || 1; };
  var milieu = function (t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }; };
  document.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 2) { g = null; return; }
    var boite = e.target.closest && e.target.closest('#apercu-fichier'); if (!boite) return;
    var pages = boite.querySelector('.pdf-pages'), img = boite.querySelector('.apercu-media img');
    if (!pages && !img) return;
    g = { pages: pages, img: img, d: ecart(e.touches) };
    if (img && !pages) { var m = img.parentNode; g.base = img.getBoundingClientRect().width; g.depart = g.base; if (!img.dataset.telLarge) img.dataset.telLarge = String(g.base); g.m = m; }
    e.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener('touchmove', function (e) {
    if (!g || e.touches.length !== 2) return;
    e.preventDefault();
    var d = ecart(e.touches), c = milieu(e.touches);
    if (g.pages) {
      var k = d / g.d; if (Math.abs(k - 1) < 0.015) return; g.d = d;
      g.pages.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -Math.log(k) / 0.01, clientX: c.x, clientY: c.y, bubbles: false, cancelable: true }));
    } else if (g.img) {
      var ajuste = +g.img.dataset.telLarge || g.base, l = Math.max(ajuste, Math.min(ajuste * 6, g.depart * d / g.d)), m = g.m;
      var r = m.getBoundingClientRect(), avant = g.img.getBoundingClientRect().width || 1, x = m.scrollLeft + c.x - r.left, y = m.scrollTop + c.y - r.top;
      if (l <= ajuste * 1.02) { m.classList.remove('tel-zoome'); g.img.style.width = ''; return; }
      m.classList.add('tel-zoome'); g.img.style.width = Math.round(l) + 'px';
      m.scrollLeft = x * l / avant - (c.x - r.left); m.scrollTop = y * l / avant - (c.y - r.top);
    }
  }, { capture: true, passive: false });
  var fin = function (e) { if (g && e.touches.length < 2) g = null; };
  document.addEventListener('touchend', fin, true); document.addEventListener('touchcancel', fin, true);
})();

/* Mails archivés ou mis à la corbeille qui réapparaissaient (Sévane, 2.12.2026). Gmail les avait bien rangés : c'est l'écran qui
   remontrait une liste lue juste avant (réserve de la liste gardée telle quelle, ou lecture de Gmail partie avant le geste et
   revenue après). Ici : les réserves sont nettoyées au moment du geste, et pendant trois minutes un mail qu'on vient de ranger
   n'est plus remontré dans le dossier d'où il est parti, sauf s'il a reçu un nouveau message, si on l'a restauré, ou si Gmail a
   répondu par une erreur. Le texte « Enregistrement du brouillon en cours… » à l'envoi devient « Préparation de l'envoi… ». */
(function () {
  if (window.__telPartis) return; window.__telPartis = true;
  var partis = {}, DUREE = 180000;
  function ou() { return String(bx.dossier || '') + '|' + String(bx.libelle || '') + '|' + String(bx.recherche || ''); }
  function cache(f) { var p = partis[f.id]; if (!p) return false; if (Date.now() - p.t > DUREE) { delete partis[f.id]; return false; } return p.ou === ou() && (!p.date || p.date === f.date); }
  function nettoyer(l) { return (l || []).filter(function (f) { return !cache(f); }); }
  function poser() {
    if (typeof actionBoite !== 'function' || typeof dessinerFils !== 'function' || typeof bx !== 'object' || !bx) return setTimeout(poser, 400);
    var actionAvant = actionBoite, dessinerAvant = dessinerFils;
    actionBoite = function (action, param, ids) {
      var liste = (ids || (typeof idsCoches === 'function' ? idsCoches() : []) || []).slice();
      var range = ['archiver', 'corbeille', 'deplacer'].indexOf(action) >= 0 && !(action === 'corbeille' && bx.dossier === 'brouillons' && !bx.libelle);
      if (range) { var la = ou(), t = Date.now(); liste.forEach(function (id) { var f = (bx.fils || []).filter(function (x) { return x.id === id; })[0]; partis[id] = { t: t, ou: la, date: f ? f.date : '' }; }); }
      else if (['restaurer', 'boiteReception', 'nonSpam'].indexOf(action) >= 0) liste.forEach(function (id) { delete partis[id]; });
      try { return actionAvant.apply(this, arguments); }
      finally {
        if (range) try {
          var c = bx.cache || {}, cle = typeof cleListe === 'function' ? cleListe() : '';
          Object.keys(c).forEach(function (k) { var e = c[k]; if (e && Array.isArray(e.fils) && e.fils.some(function (f) { return liste.indexOf(f.id) >= 0; })) c[k] = Object.assign({}, e, { fils: e.fils.filter(function (f) { return liste.indexOf(f.id) < 0; }) }); });
          if (cle && c[cle] && !c[cle].attente && typeof noterCopieMails === 'function') noterCopieMails(cle, c[cle]);
        } catch (e) { /* la prochaine lecture de Gmail remettra tout d'aplomb */ }
      }
    };
    dessinerFils = function () {
      try { if (Object.keys(partis).length && Array.isArray(bx.fils)) { var n = nettoyer(bx.fils); if (n.length !== bx.fils.length) bx.fils = n; } } catch (e) { /* liste telle quelle */ }
      return dessinerAvant.apply(this, arguments);
    };
    // Gmail a répondu par une erreur : les gestes des 30 dernières secondes ne sont plus tenus pour faits, la liste relue dit vrai.
    if (typeof erreur === 'function') { var erreurAvant = erreur; erreur = function () { var t = Date.now(); Object.keys(partis).forEach(function (id) { if (t - partis[id].t < 30000) delete partis[id]; }); return erreurAvant.apply(this, arguments); }; }
    if (typeof annoncer === 'function') { var annoncerAvant = annoncer; annoncer = function (texte) { if (texte === 'Enregistrement du brouillon en cours…') arguments[0] = 'Préparation de l\'envoi…'; return annoncerAvant.apply(this, arguments); }; annoncer.t = annoncerAvant.t; }
  }
  setTimeout(poser, 1200);
})();

/* Après « Envoyer », un seul écran stable (Sévane, 2.12.2026 : « les écrans changent beaucoup avant de se fixer »).
   L'écran, une fois le mail parti, vidait sa réserve puis relisait tout : la liste devenait des formes grises, le mail ouvert aussi,
   avant de revenir. Ici la liste et le mail restent à l'écran pendant la relecture, et ne changent qu'une fois, quand Gmail répond.
   Le message du bas dit simplement « Envoi en cours… ». */
(function () {
  if (window.__telEnvoiDirect) return; window.__telEnvoiDirect = true;
  var vue = null;
  function poser() {
    if (typeof chargerFils !== 'function' || typeof dessinerFils !== 'function' || typeof ouvrirConversation !== 'function' || typeof bx !== 'object' || !bx) return setTimeout(poser, 400);
    var chargerAvant = chargerFils, dessinerAvant = dessinerFils, ouvrirAvant = ouvrirConversation;
    dessinerFils = function () {
      try { return dessinerAvant.apply(this, arguments); }
      finally { try { if (!bx.charge && Array.isArray(bx.fils)) vue = { cle: cleListe(), fils: bx.fils, suite: bx.suite, jetonSuite: bx.jetonSuite }; } catch (e) { vue = null; } }
    };
    chargerFils = function () {
      try {
        var cle = cleListe(), l = document.getElementById('msg-liste');
        if (vue && vue.cle === cle && vue.fils.length && !bx.cache[cle] && l && l.querySelector('.conv')) bx.cache[cle] = { fils: vue.fils, suite: vue.suite, jetonSuite: vue.jetonSuite };
      } catch (e) { /* comme avant */ }
      return chargerAvant.apply(this, arguments);
    };
    ouvrirConversation = function (id) {
      try {
        var g = document.getElementById('msg-grille'), z = document.getElementById('msg-fil');
        if (msg.fil && msg.fil.id === id && !msg.cache[id] && g && g.classList.contains('detail') && z && z.querySelector('article') && typeof rafraichirFilOuvert === 'function') return rafraichirFilOuvert(true);
      } catch (e) { /* comme avant */ }
      return ouvrirAvant.apply(this, arguments);
    };
    if (typeof annoncer === 'function') { var annoncerAvant = annoncer; annoncer = function (texte) { if (/^(Envoi|Transfert) en cours \(voir « Tâches »\)/.test(String(texte))) arguments[0] = RegExp.$1 + ' en cours…'; return annoncerAvant.apply(this, arguments); }; }
  }
  setTimeout(poser, 1500);
})();

/* « Nouveau mail » demandé depuis « Toutes les boîtes » de l'appli : la boîte choisie ouvre sa fenêtre Écrire. */
(function () {
  if (window.__telNouveauDemande) return; window.__telNouveauDemande = true;
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent || (ev.data || {}).boiteMail !== 'nouveau') return;
    (function essayer(n) {
      var b = document.getElementById('msg-nouveau'), m = document.getElementById('modale');
      if (b && typeof etat === 'object' && etat && etat.donnees) { if (!m || m.classList.contains('cache')) b.click(); }
      else if (n < 60) setTimeout(function () { essayer(n + 1); }, 250);
    })(0);
  });
})();
