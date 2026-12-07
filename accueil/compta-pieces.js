/*
 * Pièces de la Compta gardées sur l'appareil (07.12.2026).
 * La Compta (cadre Google) perd sa mémoire à chaque ouverture dans l'appli installée : comme pour la copie de ses données,
 * c'est cette page qui garde les pièces (justificatifs, PDF…) qu'elle lui confie, et ses réglages (années gardées, téléchargement
 * en cours). Elle ne les rend qu'à la Compta de la même adresse, et seulement tant que cet appareil a son jeton ; tout est
 * effacé quand la Compta redemande son code PIN ou est déliée.
 * Elle sait aussi écrire dans un dossier de l'appareil : dans l'appli du Mac, Documents › Origami › Fichiers › Compta › <compte>
 * (commandes de l'appli déjà présentes, aucune nouvelle) ; dans Chrome ou Edge sur ordinateur, un dossier choisi par la
 * personne (showDirectoryPicker, retenu sur l'appareil). Jamais d'écrasement : un fichier de même nom et de même poids est
 * sauté, sinon « (2) ». Rien n'est jamais supprimé dans le dossier.
 *
 *   OrigamiComptaPieces.recevoir(ev, { cid, autorise: function () → bool, nom: "Compagnie Origami", mac: invoquer | null })
 *   OrigamiComptaPieces.effacer(cid)
 */
(function (global) {
  "use strict";
  var VERSION = "2026-12-07.1";
  function base() {
    return new Promise(function (ok, ko) {
      try {
        var q = indexedDB.open("compta-pieces-coquille", 1);
        q.onupgradeneeded = function () { var db = q.result; db.createObjectStore("f"); db.createObjectStore("m"); db.createObjectStore("r"); };
        q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ko(new Error("Mémoire de l'appareil refusée.")); };
      } catch (e) { ko(e); }
    });
  }
  function tx(stores, mode, faire) {
    return base().then(function (db) {
      return new Promise(function (ok, ko) {
        var t = db.transaction(stores, mode), r = faire(t);
        t.oncomplete = function () { ok(r && typeof IDBRequest !== "undefined" && r instanceof IDBRequest ? r.result : r && typeof r === "object" && "result" in r ? r.result : r); };   // une clé absente : undefined, pas la requête
        t.onerror = t.onabort = function () { ko(new Error(t.error && /Quota/i.test(t.error.name) ? "PLACE" : "Mémoire de l'appareil pleine ou refusée.")); };
      });
    });
  }
  function tousDe(t, store, cid) {   // [clé, valeur] de ce compte
    var o = { result: [] }, c = t.objectStore(store).openCursor(), pre = cid + "/";
    c.onsuccess = function () { var x = c.result; if (!x) return; if (String(x.key).indexOf(pre) === 0) o.result.push([x.key, x.value]); x.continue(); };
    return o;
  }
  function effacer(cid) {
    return tx(["m", "f", "r"], "readwrite", function (t) {
      ["m", "f", "r"].forEach(function (s) { var c = t.objectStore(s).openCursor(), pre = cid + "/"; c.onsuccess = function () { var x = c.result; if (!x) return; if (String(x.key).indexOf(pre) === 0) x.delete(); x.continue(); }; });
    }).catch(function () {});
  }
  // ---- Dossier de l'appareil ----
  function propre(s) { return String(s || "").normalize("NFC").replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, "-").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120) || "Sans nom"; }
  function cheminPropre(c) { return String(c || "").split("/").map(propre).join("/"); }
  function variante(nom, n) { var ext = (/\.[^.\/]+$/.exec(nom) || [""])[0]; return nom.slice(0, nom.length - ext.length) + " (" + n + ")" + ext; }
  function b64(octets) { var s = "", i, pas = 0x8000; for (i = 0; i < octets.length; i += pas) s += String.fromCharCode.apply(null, octets.subarray(i, i + pas)); return btoa(s); }
  function ecrireMac(o, chemin, blob, taille) {
    var racine = "Compta/" + propre(o.nom || "Compta") + "/", rel = racine + cheminPropre(chemin);
    return o.mac("fichiers_etat", { chemins: [rel] }).then(function (e) {
      var deja = e && e[0];
      if (deja != null && Number(deja) === Number(taille)) return { saute: true, chemin: rel };
      var essai = function (n) {
        if (n > 50) throw new Error("Trop de fichiers du même nom.");
        var r2 = n === 1 ? rel : variante(rel, n);
        return (n === 1 && deja == null ? Promise.resolve([null]) : o.mac("fichiers_etat", { chemins: [r2] })).then(function (x) { return x && x[0] != null ? (Number(x[0]) === Number(taille) ? { saute: r2 } : essai(n + 1)) : r2; });
      };
      return essai(deja == null ? 1 : 2).then(function (r2) {
        if (r2 && r2.saute) return { saute: true, chemin: r2.saute };
        return blob.arrayBuffer().then(function (buf) {
          var a = new Uint8Array(buf), PAS = 4 * 1024 * 1024, debut = 0;
          var suite = function () {
            var fin = Math.min(a.length, debut + PAS), dernier = fin >= a.length;
            return o.mac("fichiers_ecrire", { chemin: r2, base64: b64(a.subarray(debut, fin)), debut: debut, fin: dernier }).then(function () { debut = fin; return dernier ? { chemin: r2 } : suite(); });
          };
          return suite();
        });
      });
    });
  }
  function poignee(cid) { return tx(["r"], "readonly", function (t) { return t.objectStore("r").get(cid + "/dossier-poignee"); }); }
  function permission(h, demander) {
    var o = { mode: "readwrite" };
    return Promise.resolve(h.queryPermission ? h.queryPermission(o) : "granted").then(function (p) {
      if (p === "granted") return true;
      if (!demander || !h.requestPermission) return false;
      return h.requestPermission(o).then(function (p2) { return p2 === "granted"; }, function () { return false; });
    });
  }
  function ecrireDossier(cid, chemin, blob, taille) {
    return poignee(cid).then(function (h) {
      if (!h) throw new Error("Aucun dossier choisi : Pièces gardées › Tout télécharger › Choisir le dossier.");
      return permission(h, true).then(function (ok) {
        if (!ok) throw new Error("Le navigateur demande d'autoriser de nouveau le dossier « " + h.name + " » : Pièces gardées › Tout télécharger › Choisir le dossier.");
        var parts = cheminPropre(chemin).split("/"), nom = parts.pop();
        return parts.reduce(function (p, d) { return p.then(function (dir) { return dir.getDirectoryHandle(d, { create: true }); }); }, Promise.resolve(h)).then(function (dir) {
          var essai = function (n) {
            var nm = n === 1 ? nom : variante(nom, n);
            return dir.getFileHandle(nm).then(function (fh) {
              return fh.getFile().then(function (f) { return f.size === Number(taille) ? { saute: true, chemin: parts.concat([nm]).join("/") } : (n > 50 ? Promise.reject(new Error("Trop de fichiers du même nom.")) : essai(n + 1)); });
            }, function () {
              return dir.getFileHandle(nm, { create: true }).then(function (fh) { return fh.createWritable(); }).then(function (w) {
                return w.write(blob).then(function () { return w.close(); });
              }).then(function () { return { chemin: parts.concat([nm]).join("/") }; });
            });
          };
          return essai(1);
        });
      });
    });
  }
  // Fenêtre d'aperçu séparée (07.12) : la Compta est dans un cadre « credentialless » ; deux Compta dans deux fenêtres ne
  // peuvent pas se parler directement. Chaque page relaie donc leurs messages (canal du navigateur entre pages de cette adresse).
  var ecouteurs = {}, relais = null;
  function relaisOuvrir() {
    if (relais || !global.BroadcastChannel) return relais;
    try {
      relais = new BroadcastChannel("compta-pieces-relais");
      relais.onmessage = function (e) { var x = e.data || {}, l = ecouteurs[x.cid]; if (!l || !x.m) return; try { l.w.postMessage({ origami: "pieces-canal", m: x.m }, l.o); } catch (er) {} };
    } catch (e) { relais = null; }
    return relais;
  }
  function repondre(ev, n, ok, r, msg) { try { ev.source.postMessage({ origami: "pieces-rep", n: n, ok: ok, r: r, msg: msg }, ev.origin); } catch (e) {} }
  function recevoir(ev, o) {
    var d = ev.data, n = d.n, cid = o.cid || "compagnie", op = d.op;
    if (op === "bonjour" || op === "canal") { ecouteurs[cid] = { w: ev.source, o: ev.origin }; relaisOuvrir(); }
    if (op === "canal") { if (relais && d.m && typeof d.m === "object" && o.autorise()) relais.postMessage({ cid: cid, m: d.m }); return; }
    if (op === "bonjour") return repondre(ev, n, true, { version: VERSION, canal: !!global.BroadcastChannel, dossier: !o.mac && typeof global.showDirectoryPicker === "function", mac: !!o.mac, dossierMac: o.mac ? "Documents › Origami › Fichiers" : "" });
    if (!o.autorise()) return repondre(ev, n, false, null, "Compta pas connectée sur cet appareil.");
    var k = function (id) { return cid + "/" + String(id || ""); };
    var p;
    if (op === "lire") p = tx(["m", "f"], "readonly", function (t) { var r = { result: null }, m = t.objectStore("m").get(k(d.id)); m.onsuccess = function () { if (!m.result) return; var f = t.objectStore("f").get(k(d.id)); f.onsuccess = function () { r.result = f.result ? { meta: m.result, blob: f.result } : null; }; }; return r; });
    else if (op === "liste") p = tx(["m"], "readonly", function (t) { return tousDe(t, "m", cid); }).then(function (l) { return l.map(function (x) { return x[1]; }); });
    else if (op === "ecrire") p = (d.meta && d.meta.id ? tx(["m", "f"], "readwrite", function (t) { t.objectStore("m").put(d.meta, k(d.meta.id)); if (d.blob instanceof Blob) t.objectStore("f").put(d.blob, k(d.meta.id)); }) : Promise.reject(new Error("Pièce sans identifiant.")));
    else if (op === "retirer") p = tx(["m", "f"], "readwrite", function (t) { (d.ids || []).forEach(function (id) { t.objectStore("m").delete(k(id)); t.objectStore("f").delete(k(id)); }); });
    else if (op === "vider") p = tx(["m", "f"], "readwrite", function (t) { ["m", "f"].forEach(function (s) { var c = t.objectStore(s).openCursor(), pre = cid + "/"; c.onsuccess = function () { var x = c.result; if (!x) return; if (String(x.key).indexOf(pre) === 0) x.delete(); x.continue(); }; }); });
    else if (op === "reglage") p = /^[a-zA-Z]{1,30}$/.test(d.cle || "") ? tx(["r"], "readonly", function (t) { return t.objectStore("r").get(k("reglage-" + d.cle)); }) : Promise.reject(new Error("Réglage inconnu."));
    else if (op === "reglage-ecrire") p = /^[a-zA-Z]{1,30}$/.test(d.cle || "") ? tx(["r"], "readwrite", function (t) { if (d.val === null || d.val === undefined) t.objectStore("r").delete(k("reglage-" + d.cle)); else t.objectStore("r").put(d.val, k("reglage-" + d.cle)); }) : Promise.reject(new Error("Réglage inconnu."));
    else if (op === "dossier-choisir") {
      if (o.mac) p = Promise.resolve({ nom: "Documents › Origami › Fichiers › Compta › " + propre(o.nom || "Compta"), mac: true });
      else if (typeof global.showDirectoryPicker !== "function") p = Promise.reject(new Error("Ce navigateur ne sait pas choisir un dossier : prends le ZIP."));
      // Le clic dans la Compta donne le droit d'ouvrir la fenêtre de choix (l'activation passe aux pages qui la contiennent).
      else p = global.showDirectoryPicker({ id: "compta-pieces", mode: "readwrite" }).then(function (h) {
        return tx(["r"], "readwrite", function (t) { t.objectStore("r").put(h, k("dossier-poignee")); }).then(function () { return { nom: h.name }; });
      }, function (e) { throw new Error(e && e.name === "AbortError" ? "Aucun dossier choisi." : "Le navigateur n'a pas ouvert le choix du dossier : réessaie depuis le bouton."); });
    }
    else if (op === "dossier-ecrire") p = !(d.blob instanceof Blob) ? Promise.reject(new Error("Fichier manquant.")) : (o.mac ? ecrireMac(o, d.chemin, d.blob, d.taille) : ecrireDossier(cid, d.chemin, d.blob, d.taille));
    else if (op === "dossier-montrer") p = o.mac ? o.mac("fichiers_montrer", { chemin: null }) : Promise.reject(new Error("Ouvre le dossier toi-même : la page ne peut pas le montrer."));
    else p = Promise.reject(new Error("Demande inconnue."));
    p.then(function (r) { repondre(ev, n, true, r === undefined ? null : r); }, function (e) { repondre(ev, n, false, null, String((e && e.message) || e)); });
  }
  global.OrigamiComptaPieces = { version: VERSION, recevoir: recevoir, effacer: effacer };
})(window);
