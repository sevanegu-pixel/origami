# Essai de la caméra dans le vrai chemin de la Compta (page github.io → cadre Apps Script → cadres Google), sur le téléphone
# virtuel, avec la version d'essai de l'appli (WebView ouverte au débogage). Pour chaque cadre : origine, droit « camera » de la
# page, cadres qu'il contient (allow / sandbox), et résultat de getUserMedia({video:true}). Rien n'est écrit dans la Compta.
import json, time, urllib.request
import websocket

JS = r"""(async () => {
  const r = { origine: location.origin, adresse: location.href.slice(0, 90), sur: isSecureContext, pont: !!window.ComptaTel,
              enveloppe: !!(navigator.mediaDevices && navigator.mediaDevices.__comptaTel) };
  try { r.politique = document.featurePolicy ? document.featurePolicy.allowsFeature('camera') : 'inconnue'; } catch (e) { r.politique = 'erreur ' + e.message; }
  r.cadres = Array.from(document.querySelectorAll('iframe')).map(f => ({ id: f.id, allow: f.getAttribute('allow'), sandbox: f.getAttribute('sandbox'),
              credentialless: f.hasAttribute('credentialless'), src: (f.src || '').slice(0, 70) }));
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      const s = await Promise.race([navigator.mediaDevices.getUserMedia({ video: true, audio: false }),
                                    new Promise((_, n) => setTimeout(() => n({ name: 'Delai', message: '25 s' }), 25000))]);
      r.camera = 'OUVERTE'; s.getTracks().forEach(t => t.stop());
    } catch (e) { r.camera = (e && e.name) + ': ' + (e && e.message); }
  } else r.camera = 'pas de mediaDevices';
  return JSON.stringify(r);
})()"""

ESSAI_RELAIS = r"""(async () => {
  window.OrigamiScanner = { version: 'local', ouvrir: function () { return Promise.resolve('LOCAL'); } };
  const S = window.OrigamiScanner;
  window.__essaiScan = S.ouvrir({ nom: 'essai', titre: 'Essai du scanner' }).then(r => 'RESULTAT ' + JSON.stringify(r));
  return 'relais posé, version vue : ' + S.version;
})()"""
ETAT_HAUT = r"""JSON.stringify({ scanner: !!document.querySelector('.osc'),
  video: !!(document.querySelector('.osc video') && document.querySelector('.osc video').srcObject),
  texte: (document.querySelector('.osc') || {}).innerText ? document.querySelector('.osc').innerText.replace(/\s+/g, ' ').slice(0, 220) : '' })"""
ECHAP = "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})); 'echap'"
FIN = "window.__essaiScan"
SONDE = r"""(() => { const w = window.__scanSource, o = window.__scanOrigine; if (!w) return 'pas de source';
  const r = [];
  try { w.postMessage({ origami: 'scanner-essai', id: 'exact' }, o); r.push('exact envoyé'); } catch (e) { r.push('exact ' + e); }
  try { w.postMessage({ origami: 'scanner-essai', id: 'etoile' }, '*'); r.push('etoile envoyé'); } catch (e) { r.push('etoile ' + e); }
  try { const a = document.getElementById('app').contentWindow; const f = a.frames[0] && a.frames[0].frames[0]; r.push('même fenêtre : ' + (f === w));
        if (f) { f.postMessage({ origami: 'scanner-essai', id: 'chemin-exact' }, o); f.postMessage({ origami: 'scanner-essai', id: 'chemin-etoile' }, '*'); } } catch (e) { r.push('chemin ' + e); }
  return JSON.stringify(r); })()"""

import subprocess
cibles = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=20))
for c in cibles:
    print("CIBLE", c.get("type"), c.get("url", "")[:100])
for c in cibles:
    ws_url = c.get("webSocketDebuggerUrl")
    if not ws_url:
        continue
    ws = websocket.create_connection(ws_url, timeout=60, suppress_origin=True)
    n = [0]
    def envoyer(methode, params=None):
        n[0] += 1
        ws.send(json.dumps({"id": n[0], "method": methode, "params": params or {}}))
        return n[0]
    def evaluer(ctx, expr, attente=60):
        i = envoyer("Runtime.evaluate", {"expression": expr, "contextId": ctx["id"], "awaitPromise": True, "returnByValue": True})
        ws.settimeout(attente)
        while True:
            try:
                m = json.loads(ws.recv())
            except Exception as e:
                return "pas de réponse " + str(e)
            if m.get("id") == i:
                res = (m.get("result") or {}).get("result") or {}
                return res.get("value") if "value" in res else json.dumps(m)[:400]
    contextes = []
    envoyer("Runtime.enable")
    fin = time.time() + 4
    while time.time() < fin:
        ws.settimeout(max(0.1, fin - time.time()))
        try:
            m = json.loads(ws.recv())
        except Exception:
            break
        if m.get("method") == "Runtime.executionContextCreated":
            ctx = m["params"]["context"]
            if (ctx.get("auxData") or {}).get("isDefault"):
                contextes.append(ctx)
    infos = []
    for ctx in contextes:
        v = evaluer(ctx, JS)
        print("CADRE", ctx.get("origin"), "->", v)
        try:
            infos.append((ctx, json.loads(v)))
        except Exception:
            pass
    # Essai du relais : depuis le cadre de la Compta (le plus profond), le scanner doit s'ouvrir dans la page principale.
    haut = [x for x, d in infos if d.get("origine") == "https://sevanegu-pixel.github.io"]
    compta = [x for x, d in infos if "googleusercontent.com" in d.get("origine", "") and not d.get("cadres")]
    if haut and compta:
        print("RELAIS", evaluer(compta[0], ESSAI_RELAIS))
        time.sleep(10)
        print("HAUT", evaluer(haut[0], ETAT_HAUT))
        subprocess.run("adb exec-out screencap -p > essai-4-scanner.png", shell=True)
        print("HAUT", evaluer(haut[0], ECHAP))
        time.sleep(3)
        print("HAUT", evaluer(haut[0], ETAT_HAUT))
        print("COMPTA", evaluer(compta[0], FIN, 20))
        print("COMPTA VU", evaluer(compta[0], "JSON.stringify(window.__scanVu || [])"))
        print("SONDE", evaluer(haut[0], SONDE))
        time.sleep(2)
        print("HAUT DIT", evaluer(haut[0], "JSON.stringify(window.__scanDit || [])"))
        for x, d in infos:
            print("VU", d.get("origine"), evaluer(x, "JSON.stringify(window.__scanVu || [])"))
    else:
        print("RELAIS : cadres introuvables")
    ws.close()
