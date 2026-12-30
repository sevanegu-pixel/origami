/* Copie d'essai de l'appli, sur le Mac de GitHub (jamais publiée) : le correcteur du Mac souligne-t-il vraiment ce qu'on tape, et ses deux
   réglages marchent-ils ? La page dit où elle en est par des fichiers dans Téléchargements ; correcteur.sh tape, photographie et compte. */
(function () {
  var T = window.__TAURI__; if (!T) return;
  var dort = function (n) { return new Promise(function (o) { setTimeout(o, n); }); };
  var dire = function (n, v) { return T.core.invoke('enregistrer_fichier', { nom: 'essai-' + n + '.txt', base64: btoa(unescape(encodeURIComponent(JSON.stringify(v)))) }).catch(function (e) { document.title = 'ERREUR ' + e; }); };
  var regler = function (a) { return T.core.invoke('correcteur_regler', a).catch(function (e) { return 'refusé : ' + (e && e.message || e); }); };
  var lire = function () { return T.core.invoke('correcteur_lire').catch(function (e) { return 'refusé : ' + (e && e.message || e); }); };
  window.addEventListener('load', async function () {
    await dort(1500);
    var d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#fff;color:#000;font:30px Helvetica,Arial;padding:70px 40px';
    d.innerHTML = '<div id="zone-essai" contenteditable="true" spellcheck="true" style="outline:none;min-height:60px"></div>'; document.body.appendChild(d);
    var z = document.getElementById('zone-essai'), mode = 'clavier'; z.focus();
    var r = z.getBoundingClientRect();
    await dire('1', { reglages: await lire(), zone: [r.left, r.top, r.width, r.height], ecran: [screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, screen.width, screen.height], agent: (navigator.userAgent.match(/Version\/[\d.]+|AppleWebKit\/[\d.]+/g) || []).join(' ') });
    for (var i = 0; i < 40 && z.innerText.trim().length < 12; i++) await dort(300); // correcteur.sh tape au clavier
    if (z.innerText.trim().length < 12) { mode = 'execCommand'; z.focus(); for (var c of 'Hello, this is a wordd and a zxqvkj here. ') { document.execCommand('insertText', false, c); await dort(60); } }
    await dort(2500); await dire('2', { mode: mode, texte: z.innerText }); await dort(5000);
    var eteint = await regler({ souligner: false }); await dort(1500); await dire('3', { eteint: eteint, relu: await lire() }); await dort(5000);
    var rallume = await regler({ souligner: true }); z.focus(); document.execCommand('insertText', false, 'e'); document.execCommand('delete'); document.execCommand('insertText', false, 'againn zzkqv '); await dort(2500); await dire('4', { rallume: rallume, relu: await lire(), texte: z.innerText }); await dort(5000);
    var v0 = await lire(), v1 = await regler({ corriger: !v0.corriger }), v2 = await lire(), v3 = await regler({ corriger: !!v0.corriger }), v4 = await lire();
    await dire('5', { avant: v0, change: v1, relu: v2, remis: v3, reluFin: v4 });
  });
})();
