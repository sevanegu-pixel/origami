  /* ---------- Appli Android (posé par appli-boite-android/preparer.mjs) ----------
     1. Écran gardé de chaque boîte : sur Android, une adresse « boite://compte/ » devient http://boite.localhost/ pour toutes les boîtes
        (une seule mémoire pour toutes : la boîte B lirait le jeton de la boîte A). Chaque boîte reçoit donc sa « case » bN,
        servie à http://bN.localhost/<compte>/index.html : une origine, donc une mémoire, par boîte, comme sur le Mac.
     2. Notifications : la veille est faite par Android (module Kotlin, toutes les 15 min environ, même appli fermée) ;
        appli ouverte, chaque tour de 90 s lui demande un passage tout de suite. Une seule veille : jamais deux fois le même mail. */
  var TEL_CASES = 'boite-mail-cases';
  function adresseEcran(c) {
    var id = String(c.id).toLowerCase(), cases = {};
    try { cases = JSON.parse(localStorage.getItem(TEL_CASES) || '{}') || {}; } catch (e) { cases = {}; }
    var n = cases[id];
    if (typeof n !== 'number') {
      var prises = Object.keys(cases).map(function (k) { return cases[k]; });
      for (n = 0; n < 12 && prises.indexOf(n) >= 0; n++) { /* case suivante */ }
      if (n >= 12) n = prises.length % 12;
      cases[id] = n;
      try { localStorage.setItem(TEL_CASES, JSON.stringify(cases)); } catch (e) { /* sans mémoire */ }
    }
    return 'http://b' + n + '.localhost/' + id + '/index.html';
  }
  function telPasserAuLocal(c) {
    // L'écran vient d'être gardé avec l'affichage téléphone de CETTE version de l'appli : on le note (voir le point 11).
    if (ecrans[c.id]) { ecrans[c.id].tel = TEL_EMPREINTE; ecrans[c.id].echecs = 0; delete ecrans[c.id].rate; garderEcrans(); }
    var f = cadres[c.id];
    if (!f || locaux[c.id]) return;
    // Page de Google déjà à l'écran et utilisée (dernier recours) : on ne la remplace pas sous les doigts, l'écran gardé servira à la prochaine ouverture.
    if (f.__telDistante && sources[c.id] && vue === c.id) return;
    locaux[c.id] = true; f.__telDistante = false;
    f.src = adresseEcran(c) + '?fenetre=boite&cadre=1';
    setTimeout(function () { telGuetter(c, f, c.url + '?fenetre=boite&cadre=1&jeton=' + encodeURIComponent(c.jeton), 0); }, 12000);
  }
  /* 11. Jamais « l'ancienne version » à l'écran (Sévane, 30.11.2026 : sevane.gu revenu à l'ancien affichage après l'ajout d'un compte).
        L'écran gardé d'une boîte contient l'affichage téléphone de la version de l'appli qui l'a gardé, et la page de Google, elle,
        n'a pas d'affichage téléphone du tout. Donc, sur le téléphone :
        - un écran gardé par une autre version de l'appli n'est plus montré tel quel : l'écran est redemandé d'abord (quelques secondes,
          une fois par mise à jour) ; sans connexion, l'ancien sert quand même ;
        - un compte tout juste relié attend son écran gardé au lieu de montrer la page de Google ;
        - une boîte lente à démarrer n'est plus remplacée par la page de Google au bout de 12 secondes : on attend qu'elle soit à
          l'écran, on recharge son écran gardé une fois, et la page de Google ne vient qu'en tout dernier recours ;
        - pendant ces attentes, une silhouette de la liste des mails, pas un écran blanc. */
  function telGardeMemeSiVieux(c) { var e = ecrans[c.id]; return !!(T && T.core && e && e.url === c.url && e.jeton === c.jeton); }
  if (ANDROID) ecranLocal = function (c) { return telGardeMemeSiVieux(c) && ecrans[c.id].tel === TEL_EMPREINTE; };
  function telGuetter(c, f, distante, tour) {
    var id = c.id;
    if (cadres[id] !== f || !locaux[id] || sources[id]) return; // elle a parlé, ou ce cadre n'est plus le sien
    // Boîte pas à l'écran (chargée d'avance) ou appli en arrière-plan : on ne juge pas, on repasse.
    if (vue !== id || document.visibilityState !== 'visible') { setTimeout(function () { telGuetter(c, f, distante, tour); }, 5000); return; }
    if (!tour) { f.src = adresseEcran(c) + '?fenetre=boite&cadre=1'; setTimeout(function () { telGuetter(c, f, distante, 1); }, 20000); return; }
    // Toujours muette : page de Google, et l'écran gardé sera redemandé à la prochaine ouverture.
    if (ecrans[id]) { delete ecrans[id].tel; garderEcrans(); }
    locaux[id] = false; f.__telDistante = true; f.src = distante; telAttenteMaj();
  }
  function telAttendreEcran(c, f, distante) {
    var id = c.id, debut = Date.now(), relance = false;
    rafraichirEcran(c);
    (function voir() {
      if (cadres[id] !== f || locaux[id]) return; // l'écran gardé est arrivé (telPasserAuLocal)
      var age = Date.now() - debut, rate = !rafraichis[id];
      if (rate && !relance && age < 9000) { relance = true; setTimeout(function () { if (cadres[id] === f && !locaux[id]) rafraichirEcran(c); }, 2500); }
      else if ((rate && relance && age > 5000) || age > 20000) {
        if (telGardeMemeSiVieux(c)) { locaux[id] = true; f.src = adresseEcran(c) + '?fenetre=boite&cadre=1'; setTimeout(function () { telGuetter(c, f, distante, 0); }, 12000); }
        else { f.__telDistante = true; f.src = distante; setTimeout(telAttenteMaj, 12000); }
        return;
      }
      setTimeout(voir, 500);
    })();
  }
  var telAttenteEl = null, telAttenteT = null;
  function telAttenteMaj() {
    if (!ANDROID) return;
    var id = comptes.some(function (c) { return c.id === vue; }) ? vue : '', f = id && cadres[id];
    var oui = !!(f && !sources[id] && !(f.__telDistante && f.__telVue));
    if (f && f.__telDistante) f.__telVue = true; // page de Google : la silhouette ne la masque que jusqu'au prochain passage
    if (oui && !telAttenteEl) {
      telAttenteEl = document.createElement('div'); telAttenteEl.id = 'tel-attente'; telAttenteEl.setAttribute('aria-hidden', 'true');
      var ligne = '<div class="tel-att-ligne"><b></b><span><i></i><i></i><i></i></span></div>';
      telAttenteEl.innerHTML = '<div class="tel-att-barre"></div><div class="tel-att-onglets"><i></i><i></i><i></i></div>' + new Array(9).join(ligne) + '<p class="tel-att-mot">La boîte s\'ouvre…</p>';
      $('main').appendChild(telAttenteEl);
    }
    if (!telAttenteEl) return;
    if (oui === telAttenteEl.classList.contains('visible')) return;
    telAttenteEl.classList.toggle('visible', oui); telAttenteEl.classList.remove('long');
    clearTimeout(telAttenteT);
    if (oui) telAttenteT = setTimeout(function () { if (telAttenteEl.classList.contains('visible')) telAttenteEl.classList.add('long'); }, 4000);
  }
  if (ANDROID) {
    var telMontrerAvant = montrer;
    montrer = function (v) { var r = telMontrerAvant.apply(this, arguments); try { telAttenteMaj(); } catch (e) { /* rien */ } return r; };
    window.addEventListener('message', function (ev) {
      var d = ev.data; if (!d || (d.boiteMail !== 'pret' && d.boiteMail !== 'affiche')) return;
      setTimeout(telAttenteMaj, d.boiteMail === 'pret' ? 250 : 0);
    });
    setInterval(telAttenteMaj, 1500);
  }
  if (ANDROID) {
    var telDemande = false;
    var telConfigurer = function () {
      if (!T || !T.core) return Promise.resolve();
      return T.core.invoke('plugin:boite-android|configurer', { comptes: comptes.map(function (c) {
        return { id: String(c.id), nom: nomCourt(c), url: String(c.url || ''), jeton: String(c.jeton || ''), actif: notifActive(c.id) };
      }) });
    };
    /* Appli Mac 34 (25.12) : la fenêtre demande toutes les 20 s à chaque boîte ce qui est arrivé, et la liste se relit aussitôt
       (« quoiDeNeuf »). Le téléphone en profite quand l'appli est ouverte ; les notifications restent à la veille d'Android
       (même appli fermée), pour ne jamais annoncer deux fois le même mail. La veille est reconfigurée au plus toutes les 5 minutes. */
    var notifTourMac = notifTour, telConfigureLe = 0;
    notifMontrer = (function (vrai) {
      return function (titre, texte) { return telEssai ? vrai(titre, texte) : Promise.resolve(false); };
    })(notifMontrer);
    var telEssai = false;
    $('menu-roue').addEventListener('click', function (e) { if (e.target.closest('[data-notif-essai]')) { telEssai = true; setTimeout(function () { telEssai = false; }, 0); } }, true);
    notifTour = function () {
      if (FEN || !T || !T.core) return;
      if (document.visibilityState === 'visible') { try { notifTourMac(); } catch (e) { /* tour suivant */ } }
      if (Date.now() - telConfigureLe < 300000) return;
      telConfigureLe = Date.now();
      var permis = telDemande ? Promise.resolve() : notifPermission();
      telDemande = true;
      permis.then(telConfigurer).then(function () { return T.core.invoke('plugin:boite-android|sonder'); }).then(function () {
        comptes.forEach(function (c) { notifEtat[c.id] = 'ok'; }); majNotifMenu();
      }, function (e) { if (window.console) console.warn('Veille des nouveaux mails : ' + (e && e.message || e)); });
    };
    $('menu-roue').addEventListener('change', function (e) { if (e.target.closest('[data-notif]')) telConfigurer(); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { telConfigureLe = 0; setTimeout(notifTour, 1500); } });
  }
  /* 3. Bouton « retour » d'Android (appelé par le module Kotlin) : le menu de la roue se ferme, sinon l'écran visible
        revient à son écran précédent ; s'il n'en a plus, Android met l'appli de côté (rien n'est fermé ni perdu). */
  if (ANDROID) {
    var telRetourPeut = [];
    window.addEventListener('message', function (ev) {
      var d = ev.data || {};
      if (d.boiteMail !== 'retour-etat') return;
      telRetourPeut = telRetourPeut.filter(function (x) { return x.src !== ev.source; });
      telRetourPeut.push({ src: ev.source, peut: !!d.peut });
    });
    window.__telRetour = function () {
      var m = $('menu-roue');
      if (m && m.classList.contains('visible')) { m.classList.remove('visible'); return true; }
      var f = [].filter.call(document.querySelectorAll('iframe'), function (x) { return x.offsetParent !== null && x.offsetWidth > 0; })[0];
      if (!f || !f.contentWindow) return false;
      var e = telRetourPeut.filter(function (x) { return x.src === f.contentWindow; })[0];
      if (!e || !e.peut) return false;
      try { f.contentWindow.postMessage({ boiteMail: 'retour' }, '*'); } catch (x) { return false; }
      return true;
    };
  }
  /* 4. Glisser un mail vers la droite ou vers la gauche (liste des mails) : action choisie dans le menu ⚙, pour toutes les boîtes.
        Gardé ici (mémoire de la coquille) et envoyé à chaque écran de boîte ; un écran qui démarre le demande. */
  if (ANDROID) {
    var TEL_GLISSER = 'boite-mail-glisser';
    var TEL_ACTIONS = [['archiver', 'Archiver'], ['corbeille', 'Supprimer (corbeille)'], ['lu', 'Marquer lu / non lu'], ['suivre', 'Suivre / ne plus suivre'], ['rien', 'Rien']];
    var telGlisserLire = function () {
      var r = { droite: 'archiver', gauche: 'corbeille' };
      try { var x = JSON.parse(localStorage.getItem(TEL_GLISSER) || '{}') || {}; if (x.droite) r.droite = x.droite; if (x.gauche) r.gauche = x.gauche; } catch (e) { /* défaut */ }
      return r;
    };
    var telGlisserDire = function (cible) {
      var r = telGlisserLire(), msg = { boiteMail: 'glisser', droite: r.droite, gauche: r.gauche };
      if (cible) { try { cible.postMessage(msg, '*'); } catch (e) { /* fermé */ } return; }
      Object.keys(cadres).forEach(function (k) { try { cadres[k].contentWindow.postMessage(msg, '*'); } catch (e) { /* fermé */ } });
    };
    var telGlisserChoix = function (sens, choisi) {
      return '<label class="ou"><span style="flex:0 0 auto;min-width:92px">' + (sens === 'droite' ? 'Vers la droite' : 'Vers la gauche') + '</span>' +
        '<select data-glisser="' + sens + '" style="flex:1;min-width:0;font-size:12.5px;padding:3px 6px;border:1px solid var(--ligne);border-radius:8px;background:var(--carte);color:var(--texte)">' +
        TEL_ACTIONS.map(function (a) { return '<option value="' + a[0] + '"' + (a[0] === choisi ? ' selected' : '') + '>' + a[1] + '</option>'; }).join('') + '</select></label>';
    };
    var htmlTeleAvantGlisser = htmlTele;
    htmlTele = function () {
      var r = telGlisserLire();
      return htmlTeleAvantGlisser.apply(this, arguments) +
        '<div class="tele"><span class="nom">Glisser un mail dans la liste</span>' + telGlisserChoix('droite', r.droite) + telGlisserChoix('gauche', r.gauche) + '</div>';
    };
    $('menu-roue').addEventListener('change', function (e) {
      var s = e.target.closest('[data-glisser]'); if (!s) return;
      var r = telGlisserLire(); r[s.dataset.glisser] = s.value;
      try { localStorage.setItem(TEL_GLISSER, JSON.stringify(r)); } catch (x) { /* plein */ }
      telGlisserDire();
    });
    window.addEventListener('message', function (ev) { if ((ev.data || {}).boiteMail === 'glisser?') telGlisserDire(ev.source); });
  }
  /* 5. Fichiers téléchargés (pièces jointes) sur le téléphone : Android ne laisse pas choisir un dossier comme le Mac
        (« Folder picker is not implemented »). Ils vont donc toujours dans « Téléchargements » du téléphone, enregistrés par
        le module Kotlin (MediaStore, Android 10 et plus). « Ouvrir » les ouvre avec l'appli du téléphone qui sait les lire,
        le second bouton ouvre la liste des téléchargements. Dans le rouage : plus de « Changer de dossier » ni de question. */
  if (ANDROID && typeof appelMac === 'function' && typeof htmlTele === 'function') {
    var telFichiers = {};
    var appelMacAvantTel = appelMac;
    appelMac = function (nom, args) {
      args = args || {};
      if (nom === 'enregistrer_fichier') {
        return T.core.invoke('plugin:boite-android|enregistrer', { nom: String(args.nom || 'fichier'), base64: String(args.base64 || '') }).then(function (r) {
          var chemin = '/Téléchargements/' + String((r && r.nom) || args.nom || 'fichier');
          telFichiers[chemin] = r && r.uri; return chemin;
        });
      }
      if (nom === 'ouvrir_fichier') return T.core.invoke('plugin:boite-android|ouvrir', { uri: String(telFichiers[args.chemin] || '') });
      if (nom === 'montrer_fichier') return T.core.invoke('plugin:boite-android|telechargements');
      if (nom === 'dossier_telechargements') return Promise.resolve('/Téléchargements');
      return appelMacAvantTel(nom, args);
    };
    var lireTeleAvantTel = lireTele;
    lireTele = function () { var r = lireTeleAvantTel(); r.demander = false; r.dossier = ''; return r; };
    DOSSIER_DEFAUT = '/Téléchargements';
    var htmlTeleAvantTel = htmlTele;
    htmlTele = function () {
      var h = htmlTeleAvantTel.apply(this, arguments);
      var bloc = '<div class="tele"><span class="nom">Fichiers téléchargés</span><div class="ou"><b>Dans « Téléchargements » du téléphone</b>' +
        '<button type="button" data-tel-telechargements>Voir</button></div></div>';
      // Le premier bloc « tele » est celui des téléchargements du Mac : il est remplacé tel quel.
      var i = h.indexOf('<div class="tele">'), j = h.indexOf('</label></div>', i);
      h = i >= 0 && j > i ? h.slice(0, i) + bloc + h.slice(j + '</label></div>'.length) : h;
      try { if (typeof telHabitHtml === 'function') h = telHabitHtml() + h; } catch (x) { /* sans apparence */ }
      return h;
    };
    $('menu-roue').addEventListener('click', function (e) {
      if (!e.target.closest('[data-tel-telechargements]')) return;
      $('menu-roue').classList.remove('visible');
      T.core.invoke('plugin:boite-android|telechargements').catch(function () { dire('La liste des téléchargements n\'a pas pu être ouverte.'); });
    });
  }
  /* 6. Comptes, comme dans les applis mail de téléphone : la barre des comptes du haut s'efface quand une boîte est à l'écran ;
        chaque écran montre à droite de sa recherche un petit rond (photo du profil Google si le moteur sait la donner, sinon
        l'initiale sur la couleur du compte). Un toucher ouvre le volet des comptes : changer de boîte, toutes les boîtes,
        ajouter un compte, comptes reliés, réglages de l'appli. Les photos sont gardées 6 h dans l'appareil. */
  if (ANDROID) {
    var TEL_PHOTOS = 'boite-mail-photos', telPhotos = {};
    try { telPhotos = JSON.parse(localStorage.getItem(TEL_PHOTOS) || '{}') || {}; } catch (e) { telPhotos = {}; }
    /* Une photo reçue est gardée 6 h. Une réponse sans photo (droit Google pas encore accepté) n'est gardée que 5 minutes,
       pour que la photo arrive peu après l'accord sans attendre ; un moteur qui ne connaît pas la photo (avant la version 41)
       n'est redemandé qu'au bout de 30 minutes. */
    var telPhotoDemandee = {};
    var telPhotoDe = function (c) {
      var p = telPhotos[c.id], t = Date.now(), garde = p && p.photo ? 6 * 3600 * 1000 : 5 * 60 * 1000;
      if ((!p || t - (p.le || 0) > garde) && t > (telPhotoDemandee[c.id] || 0) && c.url && c.jeton) {
        telPhotoDemandee[c.id] = t + 60 * 1000;
        porte(c, 'photoProfil', []).then(function (r) {
          var ancienne = (telPhotos[c.id] || {}).photo || '';
          telPhotos[c.id] = { photo: String((r && r.photo) || ''), le: Date.now() };
          try { localStorage.setItem(TEL_PHOTOS, JSON.stringify(telPhotos)); } catch (x) { /* plein */ }
          if (telPhotos[c.id].photo !== ancienne) telCompteDire(c);
        }, function () { telPhotoDemandee[c.id] = Date.now() + 30 * 60 * 1000; /* moteur sans photo : l'initiale reste */ });
      }
      return (p && p.photo) || '';
    };
    /* Apparence au choix (Sévane, 1.12.2026, « comme dans la Compta ») : Classique, Papier d'Origami, Verre dépoli, Encre et jaune.
       Le choix est gardé dans l'appareil, posé sur la coquille et envoyé à chaque boîte avec les infos du compte. */
    var TEL_HABITS = [['', 'Classique', '#1a73e8', '#ffffff'], ['papier', 'Papier d\'Origami', '#1f5cff', '#f3f1ed'], ['verre', 'Verre dépoli', '#3557f0', '#dfe5ef'], ['encre', 'Encre et jaune', '#f2c200', '#17161a']];
    var telHabit = function () { var v = ''; try { v = localStorage.getItem('boite-mail-habit') || ''; } catch (e) { v = ''; } return TEL_HABITS.some(function (x) { return x[0] === v; }) ? v : ''; };
    var telHabitPoser = function () {
      var v = telHabit(), r = document.documentElement;
      if (v) r.setAttribute('data-tel-habit', v); else r.removeAttribute('data-tel-habit');
      r.classList.toggle('tel-sombre', !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches));
    };
    telHabitPoser();
    if (window.matchMedia) { try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', telHabitPoser); } catch (e) { /* ancien */ } }
    var telHabitHtml = function () {
      var v = telHabit();
      return '<div class="tele"><span class="nom">Apparence</span><div class="tel-habits">' + TEL_HABITS.map(function (x) {
        return '<button type="button" data-tel-habit-choix="' + x[0] + '"' + (x[0] === v ? ' class="actif"' : '') + '><i style="background:linear-gradient(135deg, ' + x[3] + ' 50%, ' + x[2] + ' 50%)"></i>' + esc(x[1]) + '</button>';
      }).join('') + '</div></div>';
    };
    $('menu-roue').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tel-habit-choix]'); if (!b) return;
      try { localStorage.setItem('boite-mail-habit', b.getAttribute('data-tel-habit-choix')); } catch (x) { /* plein */ }
      telHabitPoser();
      Array.prototype.forEach.call($('menu-roue').querySelectorAll('[data-tel-habit-choix]'), function (y) { y.classList.toggle('actif', y === b); });
      comptes.forEach(function (c) { if (cadres[c.id]) telCompteDire(c); });
    });
    var telCompteDire = function (c, fenetre) {
      var w = fenetre || (cadres[c.id] && cadres[c.id].contentWindow); if (!w) return;
      try { w.postMessage({ boiteMail: 'compte', nom: nomCourt(c), email: c.email || '', couleur: c.couleur || '', photo: telPhotoDe(c), habit: telHabit() }, '*'); } catch (x) { /* fermé */ }
    };
    window.addEventListener('message', function (ev) {
      var d = ev.data || {};
      if (d.boiteMail !== 'compte?' && d.boiteMail !== 'comptes?') return;
      var c = comptes.filter(function (x) { return cadres[x.id] && cadres[x.id].contentWindow === ev.source; })[0];
      if (!c) return;
      if (d.boiteMail === 'compte?') telCompteDire(c, ev.source); else telVoletComptes(true);
    });
    var telRond = function (c, taille) {
      var p = telPhotoDe(c), n = nomCourt(c), m = String(n || c.email || '').match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/);
      return '<span class="tel-rond" style="width:' + taille + 'px;height:' + taille + 'px;background:' + esc(c.couleur || '#1a73e8') + '">' +
        (p ? '<img src="' + esc(p) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '<b>' + esc(m ? m[0].toUpperCase() : '?') + '</b></span>';
    };
    var telVoletComptes = function (ouvrir) {
      var f = $('tel-comptes');
      if (!ouvrir) { if (f) f.classList.remove('ouvert'); return; }
      if (!f) {
        f = document.createElement('div'); f.id = 'tel-comptes'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-label', 'Comptes');
        document.body.appendChild(f);
        f.addEventListener('click', function (e) {
          if (e.target === f) return telVoletComptes(false);
          var b = e.target.closest('[data-tel-vue]'); if (b) { telVoletComptes(false); return montrer(b.getAttribute('data-tel-vue')); }
          if (e.target.closest('[data-tel-reglages]')) { telVoletComptes(false); setTimeout(ouvrirMenuRoue, 60); }
        });
      }
      var actuel = comptes.filter(function (c) { return c.id === vue; })[0] || (vue === 'toutes' ? null : comptes[0]);   // dans « Toutes les boîtes », chaque compte reste proposé
      var h = '<div class="tel-comptes-boite"><span class="tel-comptes-poignee"></span>';
      if (actuel) h += '<div class="tel-comptes-moi">' + telRond(actuel, 44) + '<div><b>' + esc(nomCourt(actuel)) + '</b><small>' + esc(actuel.email || '') + '</small></div></div>';
      h += '<div class="tel-comptes-liste">';
      comptes.forEach(function (c) {
        if (actuel && c.id === actuel.id) return;
        h += '<button type="button" data-tel-vue="' + esc(c.id) + '">' + telRond(c, 32) + '<span><b>' + esc(nomCourt(c)) + '</b><small>' + esc(c.email || '') + '</small></span></button>';
      });
      if (comptes.length > 1 && vue !== 'toutes') h += '<button type="button" data-tel-vue="toutes"><span class="tel-comptes-ico">≡</span><span><b>Toutes les boîtes</b></span></button>';
      h += '<button type="button" data-tel-vue="ajouter"><span class="tel-comptes-ico">＋</span><span><b>Ajouter un compte</b></span></button>';
      if (comptes.length) h += '<button type="button" data-tel-vue="comptes"><span class="tel-comptes-ico">⚇</span><span><b>Gérer les comptes</b></span></button>';
      h += '<button type="button" data-tel-reglages><span class="tel-comptes-ico">⚙</span><span><b>Réglages de l\'appli</b></span></button>';
      h += '</div></div>';
      f.innerHTML = h;
      requestAnimationFrame(function () { f.classList.add('ouvert'); });
    };
    // Barre des comptes du haut : effacée tant qu'une boîte est à l'écran (le rond la remplace), visible ailleurs.
    setInterval(function () {
      var boite = comptes.some(function (c) { return c.id === vue; });
      document.documentElement.classList.toggle('tel-sans-nav', boite || vue === 'toutes');
    }, 300);
    /* « Toutes les boîtes » dans l'habit du téléphone (Sévane, 1.12.2026) : une recherche en pilule avec le rond des comptes,
       le dossier en petite pilule, et des lignes comme dans chaque boîte (rond à l'initiale, pastille de la couleur du compte).
       Toucher le rond d'une ligne la coche (les actions sur les mails cochés restent) ; toucher la ligne ouvre le mail. */
    (function () {
      var forme = $('cherche-toutes'), liste = $('liste-toutes'); if (!forme || !liste) return;
      $('mots-toutes').placeholder = 'Rechercher dans toutes les boîtes'; $('mots-toutes').setAttribute('enterkeyhint', 'search');
      var sel = $('dos-toutes'), page = $('page-toutes');
      // ☰ à gauche de la recherche : le choix du dossier, en petit volet (comme « Dossiers » dans une boîte).
      var menu = document.createElement('button'); menu.type = 'button'; menu.id = 'tel-toutes-menu'; menu.setAttribute('aria-label', 'Dossiers'); menu.textContent = '☰';
      forme.insertBefore(menu, forme.firstChild);
      menu.addEventListener('click', function () { if (sel && typeof telListeOuvrir === 'function') telListeOuvrir(sel); });
      var rond = document.createElement('button'); rond.type = 'button'; rond.id = 'tel-toutes-rond'; rond.setAttribute('aria-label', 'Comptes');
      forme.appendChild(rond);
      rond.addEventListener('click', function () { telVoletComptes(true); });
      // Les dossiers en onglets sous la recherche, à la place de la liste déroulante.
      var onglets = document.createElement('div'); onglets.id = 'tel-toutes-onglets';
      forme.parentNode.insertBefore(onglets, forme.nextSibling);
      var poserOnglets = function () {
        if (!sel) return;
        var cle = [].map.call(sel.options, function (o) { return o.value + (o.selected ? '*' : ''); }).join('|');
        if (onglets.dataset.cle === cle) return; onglets.dataset.cle = cle;
        onglets.innerHTML = [].map.call(sel.options, function (o, i) { return '<button type="button" data-tel-onglet="' + i + '"' + (o.selected ? ' class="actif"' : '') + '>' + esc(o.textContent) + '</button>'; }).join('');
        var act = onglets.querySelector('.actif'); if (act && act.scrollIntoView) { try { onglets.scrollLeft = Math.max(0, act.offsetLeft - 40); } catch (x) { /* sans */ } }
      };
      onglets.addEventListener('click', function (e) {
        var o = e.target.closest('[data-tel-onglet]'); if (!o || !sel) return;
        var i = Number(o.getAttribute('data-tel-onglet')); if (sel.selectedIndex === i) return;
        sel.selectedIndex = i; sel.dispatchEvent(new Event('change', { bubbles: true })); poserOnglets();
      });
      if (sel) { new MutationObserver(poserOnglets).observe(sel, { childList: true }); sel.addEventListener('change', function () { setTimeout(poserOnglets, 0); }); }
      setInterval(poserOnglets, 800); poserOnglets();
      // La phrase « … du plus récent au plus ancien » n'apprend rien sur un téléphone : seuls restent les états utiles (lecture, erreur).
      var etatT = $('etat-toutes');
      var poserEtat = function () { if (etatT) etatT.classList.toggle('tel-banal', !etatT.textContent.trim() || /du plus récent/.test(etatT.textContent)); };
      if (etatT) { new MutationObserver(poserEtat).observe(etatT, { childList: true, characterData: true, subtree: true }); poserEtat(); }
      // « Nouveau mail » : avec plusieurs comptes, on choisit d'abord de quelle boîte il part.
      var nouveau = document.createElement('button'); nouveau.type = 'button'; nouveau.id = 'tel-toutes-nouveau'; nouveau.setAttribute('aria-label', 'Nouveau mail');
      nouveau.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="M13.5 6.5l4 4"></path></svg><span>Nouveau mail</span>';
      page.appendChild(nouveau);
      var selDe = document.createElement('select'); selDe.hidden = true; page.appendChild(selDe);
      var ecrireDepuis = function (c) { if (!c) return; montrer(c.id); direBientot(c.id, { boiteMail: 'nouveau' }); };
      selDe.addEventListener('change', function () { var c = comptes[selDe.selectedIndex]; selDe.selectedIndex = -1; ecrireDepuis(c); });
      nouveau.addEventListener('click', function () {
        if (comptes.length === 1) return ecrireDepuis(comptes[0]);
        selDe.innerHTML = comptes.map(function (c) { return '<option>' + esc(c.email || nomCourt(c)) + '</option>'; }).join(''); selDe.selectedIndex = -1;
        if (typeof telListeOuvrir !== 'function') return;
        telListeOuvrir(selDe);
        var lz = document.querySelector('#tel-liste .tel-comptes-liste'); if (lz) lz.insertAdjacentHTML('afterbegin', '<p class="tel-liste-titre">Écrire depuis</p>');
      });
      // Mêmes ronds et mêmes couleurs que dans la liste d'une boîte.
      var teintes = ['#e8710a', '#1a73e8', '#188038', '#d93025', '#9334e6', '#e37400', '#12a4af', '#c5221f', '#5f6368', '#b06000', '#3367d6', '#0b8043'];
      var habiller = function () {
        rond.style.background = comptes.length > 1 ? 'conic-gradient(' + comptes.map(function (c, i) { return (c.couleur || '#1a73e8') + ' ' + Math.round(i * 360 / comptes.length) + 'deg ' + Math.round((i + 1) * 360 / comptes.length) + 'deg'; }).join(', ') + ')' : '';
        Array.prototype.forEach.call(liste.querySelectorAll('.conv'), function (cv) {
          if (cv.querySelector('.tel-av')) return;
          var qui = cv.querySelector('.qui'), nom = qui ? qui.textContent : '', sansMoi = nom.replace(/^\s*moi\s*→\s*/i, ''), m = sansMoi.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/), n = 0, i;
          for (i = 0; i < sansMoi.length; i++) n = (n * 31 + sansMoi.charCodeAt(i)) >>> 0;
          var av = document.createElement('span'); av.className = 'tel-av'; av.textContent = m ? m[0].toUpperCase() : '?'; av.style.background = teintes[n % teintes.length];
          av.setAttribute('role', 'checkbox'); av.setAttribute('aria-label', 'Cocher ce mail');
          cv.insertBefore(av, cv.firstChild);
          var bord = cv.querySelector('.bord'), cpt = cv.querySelector('.cpt'); if (bord && cpt) cpt.style.setProperty('--tel-compte', bord.style.background);
        });
      };
      new MutationObserver(habiller).observe(liste, { childList: true }); habiller();
      liste.addEventListener('click', function (e) {
        var av = e.target.closest && e.target.closest('.tel-av'); if (!av) return;
        e.stopPropagation(); e.preventDefault();
        var co = av.parentNode.querySelector('.coche'); if (co) co.click();
      }, true);
    })();
    // Le bouton retour ferme d'abord le volet des comptes ; hors d'une boîte, il ramène à la dernière boîte.
    var telRetourAvantComptes = window.__telRetour;
    window.__telRetour = function () {
      var f = $('tel-comptes');
      if (f && f.classList.contains('ouvert')) { telVoletComptes(false); return true; }
      if (telRetourAvantComptes && telRetourAvantComptes()) return true;
      if (!comptes.some(function (c) { return c.id === vue; }) && comptes.length && (vue === 'ajouter' || vue === 'comptes')) { montrer(comptes[0].id); return true; }
      return false;
    };
  }
/* Rien ne se coupe « dans du blanc » (Sévane, 1.12.2026) : dans un volet ou une fenêtre, dès que le contenu a défilé sous une zone
     fixe (poignée, titre), un trait fin marque la limite et le contenu s'estompe juste dessous, au lieu d'être tranché net. */
  if (ANDROID) (function () {
    var VOLETS = '.feuille-bas, .modale-boite, #mc-tiroir, .tel-comptes-boite, .menu-roue, .menu-actions, #tel-liste';
    document.addEventListener('scroll', function (e) {
      var z = e.target; if (!z || z.nodeType !== 1 || !z.closest) return;
      var volet = z.closest(VOLETS); if (!volet || volet === z) return;   // le volet lui-même qui défile est coupé par son propre bord
      var coupe = z.scrollTop > 3, p = z.parentNode;
    z.classList.toggle('tel-coupe', coupe);
    if (p && p.nodeType === 1 && z.offsetTop > 4 && getComputedStyle(p).position !== 'static') { p.style.setProperty('--tel-coupe-y', z.offsetTop + 'px'); p.classList.toggle('tel-coupe-trait', coupe); }
    }, true);
  })();
  /* 7. Retour dans l'appli (appelé par le module Kotlin) : chaque boîte relit sa liste de mails, sans attendre. */
  if (ANDROID) {
    window.__telReveil = function () {
      Object.keys(cadres).forEach(function (k) { try { cadres[k].contentWindow.postMessage({ boiteMail: 'reveil' }, '*'); } catch (e) { /* fermé */ } });
      /* au retour dans l'appli, la photo du profil est redemandée si elle manque encore (par exemple juste après l'accord Google) */
      if (typeof telCompteDire === 'function') comptes.forEach(function (c) { if (cadres[c.id]) telCompteDire(c); });
    };
    /* Notification touchée (module Kotlin) : la boîte annoncée passe à l'écran et, pour un mail seul, sa conversation s'ouvre
       (comme un lien boitemail://conversation). Rend false tant que l'appli n'a pas encore ses comptes : Kotlin redemande. */
    window.__telNotif = function (id, fil) {
      if (!comptes || !comptes.length) return false;
      var c = comptes.filter(function (x) { return String(x.id) === String(id); })[0];
      if (!c) return true; // boîte retirée de l'appli entre-temps : rien à ouvrir
      try { if (typeof telVoletComptes === 'function') telVoletComptes(false); } catch (e) { /* pas de volet */ }
      if (vue !== c.id) montrer(c.id);
      if (/^[0-9A-Za-z_-]{6,40}$/.test(String(fil || ''))) direBientot(c.id, { boiteMail: 'ouvrirFil', id: String(fil) });
      else { try { if (cadres[c.id]) cadres[c.id].contentWindow.postMessage({ boiteMail: 'reveil' }, '*'); } catch (e) { /* écran qui démarre : il lit sa liste */ } }
      return true;
    };
  }
  /* 8. Volets de l'appli (comptes, réglages de l'appli) : une poignée en haut, et ils se ferment en les tirant vers le bas
        ou en touchant à côté, comme les volets des boîtes. Le volet des réglages n'avait aucun moyen de se fermer : le toucher
        à côté tombait dans l'écran de la boîte. Ses listes déroulantes s'ouvrent en petit volet, pas en grande liste d'Android. */
  if (ANDROID) {
    var telTirer = function (zone, boite, fermer) {
      var y0 = null, dy = 0, t0 = 0, tire = false, b = null;
      zone.addEventListener('touchstart', function (e) {
        b = boite(); y0 = null;
        if (!b || e.touches.length !== 1 || !b.contains(e.target)) return;
        var poignee = e.target.closest && e.target.closest('.tel-comptes-poignee');
        if (!poignee && (b.scrollTop > 0 || (e.target.closest && e.target.closest('input, select, textarea')))) return;
        y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); tire = false;
      }, { passive: true });
      zone.addEventListener('touchmove', function (e) {
        if (y0 === null || !b) return;
        dy = e.touches[0].clientY - y0;
        if (!tire && dy < 6) { if (dy < -6) y0 = null; return; }
        tire = true; if (e.cancelable) e.preventDefault();
        b.style.transition = 'none'; b.style.transform = 'translateY(' + Math.max(0, dy) + 'px)';
      }, { passive: false });
      var fin = function () {
        if (y0 === null || !b) return;
        var haut = b.offsetHeight || 1, rapide = dy > 40 && dy / Math.max(1, Date.now() - t0) > .6, bb = b; y0 = null;
        if (!tire) return; tire = false;
        bb.style.transition = 'transform .2s ease';
        if (dy > haut * .3 || rapide) { bb.style.transform = 'translateY(105%)'; setTimeout(function () { fermer(); bb.style.transform = ''; bb.style.transition = ''; }, 190); }
        else { bb.style.transform = ''; setTimeout(function () { bb.style.transition = ''; }, 220); }
      };
      zone.addEventListener('touchend', fin); zone.addEventListener('touchcancel', fin);
    };
    // Volet des comptes.
    var telComptesBranche = false;
    setInterval(function () {
      var f = $('tel-comptes'); if (!f || telComptesBranche) return; telComptesBranche = true;
      telTirer(f, function () { return f.querySelector('.tel-comptes-boite'); }, function () { telVoletComptes(false); });
    }, 500);
    // Volet des réglages (menu de la roue) : fond sombre derrière lui, poignée, tirer pour fermer.
    var telRoue = $('menu-roue'), telRoueFond = document.createElement('div');
    telRoueFond.id = 'tel-roue-fond'; document.body.appendChild(telRoueFond);
    var telRoueFermer = function () { telRoue.classList.remove('visible'); };
    telRoueFond.addEventListener('click', telRoueFermer);
    var telRoueSuivre = function () {
      var ouvert = telRoue.classList.contains('visible');
      telRoueFond.classList.toggle('ouvert', ouvert);
      if (!ouvert) { telRoue.style.transform = ''; telRoue.style.transition = ''; return; }
      if (!telRoue.querySelector('.tel-comptes-poignee')) { var p = document.createElement('span'); p.className = 'tel-comptes-poignee'; telRoue.insertBefore(p, telRoue.firstChild); }
    };
    new MutationObserver(telRoueSuivre).observe(telRoue, { attributes: true, attributeFilter: ['class'], childList: true });
    telTirer(telRoue, function () { return telRoue.classList.contains('visible') ? telRoue : null; }, telRoueFermer);
    // Listes déroulantes de la coquille : un petit volet de choix.
    var telListe = null;
    var telListeFermer = function () { if (telListe) telListe.classList.remove('ouvert'); };
    var telListeOuvrir = function (sel) {
      if (!telListe) {
        telListe = document.createElement('div'); telListe.id = 'tel-liste'; telListe.setAttribute('role', 'dialog');
        document.body.appendChild(telListe);
        telListe.addEventListener('click', function (e) {
          var o = e.target.closest('[data-tel-option]'), s = telListe.__sel;
          telListeFermer();
          if (!o || !s) return;
          var i = Number(o.getAttribute('data-tel-option'));
          if (s.selectedIndex === i) return;
          s.selectedIndex = i; s.dispatchEvent(new Event('change', { bubbles: true }));
        });
        telTirer(telListe, function () { return telListe.querySelector('.tel-comptes-boite'); }, telListeFermer);
      }
      telListe.__sel = sel;
      var h = '<div class="tel-comptes-boite"><span class="tel-comptes-poignee"></span><div class="tel-comptes-liste">';
      [].forEach.call(sel.options, function (o, i) {
        h += '<button type="button" data-tel-option="' + i + '"' + (o.selected ? ' class="actif"' : '') + '><span class="tel-comptes-ico">' + (o.selected ? '✓' : '') + '</span><span><b>' + esc(o.textContent) + '</b></span></button>';
      });
      telListe.innerHTML = h + '</div></div>';
      requestAnimationFrame(function () { telListe.classList.add('ouvert'); });
    };
    var telListeDe = function (e) { var s = e.target && e.target.closest ? e.target.closest('select') : null; return s && !s.multiple && !s.disabled ? s : null; };
    document.addEventListener('mousedown', function (e) { if (telListeDe(e)) e.preventDefault(); }, true);
    document.addEventListener('click', function (e) { var s = telListeDe(e); if (!s) return; e.preventDefault(); e.stopPropagation(); telListeOuvrir(s); }, true);
    // Le bouton retour ferme d'abord ces volets.
    var telRetourAvantVolets = window.__telRetour;
    window.__telRetour = function () {
      if (telListe && telListe.classList.contains('ouvert')) { telListeFermer(); return true; }
      return telRetourAvantVolets ? telRetourAvantVolets() : false;
    };
  }
  /* 9. « Ajouter un compte » sur le téléphone (Sévane, 30.11.2026) : un compte qui a DÉJÀ une Boîte mail se relie par son code,
        sans rien installer. Ce chemin passe en premier, avec où trouver le code ; « Continuer avec Google » dit qu'il sert aux
        comptes qui n'ont pas encore de boîte (sur une boîte faite à la main, la page en créerait une deuxième, vide). */
  if (ANDROID && typeof dessinerAjouter === 'function') {
    var telAjouter = function () {
      var z = $('ajouter'); if (!z || z.querySelector('.tel-deja')) return;
      var simple = z.querySelector('#aj-google') ? z.querySelector('#aj-google').closest('.boite') : null; if (!simple) return;
      var d = document.createElement('div'); d.className = 'boite tel-deja'; d.style.marginBottom = '12px';
      d.innerHTML = '<b>Ce compte a déjà une Boîte mail ?</b>' +
        '<p class="doux">Reliez-la telle qu\'elle est, avec ses modèles et ses contacts : rien n\'est installé ni copié. Sur l\'ordinateur, ouvrez son classeur ' +
        '(appli du Mac : Comptes reliés › Ouvrir le classeur), menu <b>Boîte mail › Relier à l\'appli Boîte mail</b>, puis « Copier le code ». Collez ce code ici :</p>' +
        '<textarea id="tel-aj-code" placeholder="Code de liaison" rows="3" style="margin-bottom:8px"></textarea>' +
        '<button type="button" class="prim" id="tel-aj-ok">Relier avec ce code</button>';
      simple.parentNode.insertBefore(d, simple);
      var titre = simple.querySelector('b'), texteSimple = simple.querySelector('p');
      if (titre) titre.textContent = 'Ce compte n\'a pas encore de Boîte mail';
      if (texteSimple) texteSimple.textContent = 'Connectez le compte à Google : une Boîte mail neuve s\'installe dans son Drive (dossier « Origami »), puis le compte apparaît ici. ' +
        'Une boîte déjà installée de cette façon est retrouvée ; une boîte faite à la main ne l\'est pas : reliez-la par son code, ci-dessus.';
      d.querySelector('#tel-aj-ok').onclick = function () { relier(d.querySelector('#tel-aj-code').value); };
    };
    var dessinerAjouterAvantTel = dessinerAjouter;
    dessinerAjouter = function () { var r = dessinerAjouterAvantTel.apply(this, arguments); try { telAjouter(); } catch (e) { /* écran d'origine */ } return r; };
    setTimeout(function () { try { telAjouter(); } catch (e) { /* plus tard */ } }, 800);
  }
  /* 10. Réglages : « Gardé sur ce Mac » se lit « Gardé sur ce téléphone ». */
  if (ANDROID && typeof htmlGarde === 'function') {
    var htmlGardeAvantTel = htmlGarde;
    htmlGarde = function () { return String(htmlGardeAvantTel.apply(this, arguments)).replace(/sur ce Mac/g, 'sur ce téléphone'); };
  }
