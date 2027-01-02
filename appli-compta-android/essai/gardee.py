# Essai de la version 17 sur le téléphone virtuel : la Compta gardée sur le téléphone (ouverture, réseau coupé, réseau muet, bouton
# retour, téléchargements, scanner, liens), avec la version d'essai de l'appli (WebView ouverte au débogage), la vraie page github.io
# et une petite Compta FICTIVE (mini_compta.html). Google est coupé sur ce téléphone avant tout le reste : le jeton d'essai ne part
# jamais chez lui. Usage : python3 gardee.py app-debug.apk [Compta-Android.apk [ancienne.apk]] ; code de sortie 1 si un essai échoue.
import hashlib, json, os, re, subprocess, sys, time, urllib.request
import websocket

ICI = os.path.dirname(os.path.abspath(__file__))
PAQUET, HOTE = "ch.origami.compta", "sevanegu-pixel.github.io"
PREFS = "/data/data/" + PAQUET + "/shared_prefs/demarrage.xml"
APK = sys.argv[1]
NOUVELLE = sys.argv[2] if len(sys.argv) > 2 else ""
ANCIENNE = sys.argv[3] if len(sys.argv) > 3 else ""
JETON = "e5" * 48   # la forme d'un jeton, sans en être un
VERSION = hashlib.md5(b"compta d'essai").hexdigest()
bilan = []


def adb(*a, delai=90):
    r = subprocess.run(["adb", *a], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=delai)
    return r.stdout.decode("utf8", "replace").replace("\r", "")


def sh(commande, delai=90):
    return adb("shell", commande, delai=delai)


def attendre(f, max_s, quoi):
    fin = time.time() + max_s
    while True:
        v = f()
        if v:
            return v
        if time.time() > fin:
            raise AssertionError("délai dépassé : " + quoi)
        time.sleep(0.25)


def journal():
    return sh("logcat -d -v time -s Compta:I ComptaCamera:I")


def temps(phrase):
    m = re.search(phrase + r" (\d+) ms", journal())
    return int(m.group(1)) if m else 0


def capture(nom):
    with open("gardee-" + nom + ".png", "wb") as f:
        f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=subprocess.PIPE, timeout=60).stdout)


def devant():
    m = re.search(r"(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:]\s*ActivityRecord\{\S+ \S+ (\S+)", sh("dumpsys activity activities"))
    return m.group(1) if m else ""


plantages = []


def noter_plantages():
    """Ce que le téléphone a noté comme plantage de l'appli ; à appeler avant « logcat -c », qui l'efface."""
    plantages.extend(l for l in adb("logcat", "-d", "-b", "crash").split("\n") if PAQUET in l)


def fin_de_l_appli():
    """Pourquoi l'appli n'est plus là : ce qu'Android a noté (arrêtée, tuée, plantée), pour comprendre un échec."""
    ici = r"am_kill|am_proc_died|am_proc_start|am_crash|am_anr|wm_finish_activity|wm_destroy_activity|wm_force_removed|force.?stop"
    return "\n".join([l for l in sh("logcat -d -v time -b events").split("\n") if PAQUET in l and re.search(ici, l, re.I)][-25:]
                     + [l for l in sh("logcat -d -v time -b main,system,crash").split("\n") if re.search(r"Killing \d+:" + re.escape(PAQUET) + r"|Force stopping " + re.escape(PAQUET) + r"|Process " + re.escape(PAQUET) + r"|FATAL|render process|SIG[A-Z]+", l)][-25:])


# Les services Google Play d'un téléphone virtuel neuf redémarrent tout seuls, souvent une minute après l'allumage. La WebView leur demande
# des polices à l'ouverture : si cela tombe à ce moment-là, Android ferme aussi l'appli (« depends on provider com.google.android.gms/… in
# dying proc »). Ce n'est pas un plantage : l'essai attend donc que ces services soient calmes, et refait l'étape si cela arrive quand même.
GOOGLE = "com.google.android.gms.persistent"


def fermees_avec_google():
    return {l for l in sh("logcat -d -v time -b events").split("\n") if "am_kill" in l and "," + PAQUET + "," in l and "depends on provider com.google.android.gms/" in l}


def attendre_google(calme, minimum=0, maximum=240):
    debut = change = time.time()
    pid, fois = sh("pidof " + GOOGLE).strip(), 0
    while time.time() - debut < maximum and (time.time() - debut < minimum or time.time() - change < calme):
        time.sleep(2)
        p = sh("pidof " + GOOGLE).strip()
        if p != pid:
            pid, change, fois = p, time.time(), fois + 1
    print("services Google calmes après %d s (%d changement(s))" % (time.time() - debut, fois), flush=True)


def demarrer():
    noter_plantages()
    sh("logcat -c")
    sh("am start -W -n " + PAQUET + "/.MainActivity")


def arreter():
    sh("am force-stop " + PAQUET)
    time.sleep(1)


class Page:
    """La page de l'appli, par les outils de développement de la WebView : « haut » = la page github.io, « compta » = le cadre gardé."""

    def __init__(self):
        pid = attendre(lambda: sh("pidof " + PAQUET).strip(), 30, "appli pas lancée")
        adb("forward", "tcp:9222", "localabstract:webview_devtools_remote_" + pid)

        def cible():
            try:
                l = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=5))
            except Exception:
                return None
            return next((c for c in l if HOTE in c.get("url", "") and c.get("webSocketDebuggerUrl")), None)
        self.ws = websocket.create_connection(attendre(cible, 40, "page github.io absente")["webSocketDebuggerUrl"], timeout=90, suppress_origin=True)
        self.n, self.contextes = 0, {}
        self.dire("Runtime.enable")
        self.dire("Page.enable")

    def fermer(self):
        try:
            self.ws.close()
        except Exception:
            pass

    def evenement(self, m):
        p = m.get("params") or {}
        if m.get("method") == "Runtime.executionContextCreated":
            x = p["context"].get("auxData") or {}
            if x.get("isDefault"):
                self.contextes[x.get("frameId")] = p["context"]["id"]
        elif m.get("method") == "Runtime.executionContextDestroyed":
            self.contextes = {f: c for f, c in self.contextes.items() if c != p.get("executionContextId")}
        elif m.get("method") == "Runtime.executionContextsCleared":
            self.contextes = {}

    def dire(self, methode, params=None):
        self.n += 1
        ici = self.n
        self.ws.send(json.dumps({"id": ici, "method": methode, "params": params or {}}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("id") == ici:
                if "error" in m:
                    raise RuntimeError(methode + " : " + json.dumps(m["error"]))
                return m.get("result") or {}
            self.evenement(m)

    def cadre(self, lequel):
        arbre = self.dire("Page.getFrameTree")["frameTree"]
        if lequel == "haut":
            return arbre["frame"]["id"]
        return next((c["frame"]["id"] for c in arbre.get("childFrames", []) if c["frame"].get("url", "").startswith("about:srcdoc")), None)

    def dans(self, lequel, expression):
        contexte = self.contextes.get(self.cadre(lequel))
        if contexte is None:
            raise RuntimeError("cadre absent : " + lequel)
        r = self.dire("Runtime.evaluate", {"expression": expression, "contextId": contexte, "awaitPromise": True, "returnByValue": True})
        if "exceptionDetails" in r:
            raise RuntimeError((r["exceptionDetails"].get("exception") or {}).get("description") or r["exceptionDetails"].get("text"))
        return r["result"].get("value")

    def attendre(self, lequel, expression, max_s=20):
        def f():
            try:
                return self.dans(lequel, expression)
            except RuntimeError:
                return None
        return attendre(f, max_s, expression[:90])

    def toucher(self, element):
        """Un vrai toucher (geste reconnu par la WebView), au milieu de l'élément du cadre gardé."""
        x, y = self.dans("compta", "(() => { const e = document.getElementById(%s); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()" % json.dumps(element))
        self.dire("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        self.dire("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


page = None


def filmer(nom, f):
    """Filme l'écran pendant f (une ouverture) : planche d'images, et temps passé sur un écran noir (l'écran d'attente est gris foncé)."""
    if page:
        page.fermer()
    arreter()   # avant de filmer : l'appli qu'on arrête laisse un instant d'écran noir, qui n'est pas celui de l'ouverture
    time.sleep(1)
    sh("rm -f /sdcard/film.mp4")
    film = subprocess.Popen(["adb", "shell", "screenrecord --size 540x1140 --bit-rate 6000000 --time-limit 9 /sdcard/film.mp4"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    r = f()
    film.wait(timeout=40)
    adb("pull", "/sdcard/film.mp4", "film.mp4")
    import imageio_ffmpeg
    from PIL import Image
    l, h, ips = 108, 228, 20
    brut = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", "film.mp4", "-vf", "fps=%d,scale=%d:%d" % (ips, l, h), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, timeout=90).stdout
    images = [Image.frombytes("RGB", (l, h), brut[i:i + l * h * 3]) for i in range(0, len(brut) - l * h * 3 + 1, l * h * 3)]
    points = [[max(im.getpixel((x, y))) for x in (20, 54, 88) for y in (40, 160, 200)] for im in images]
    depart = next((i for i, p in enumerate(points) if all(17 <= v <= 27 for v in p)), None)   # l'écran d'attente apparaît
    noires = [i for i, p in enumerate(points) if depart is not None and i > depart and all(v < 12 for v in p)]
    utiles = [im for i, im in enumerate(images) if i == 0 or im.tobytes() != images[i - 1].tobytes()][:48]
    planche = Image.new("RGB", (12 * (l + 4), 4 * (h + 4)), "red")
    for i, im in enumerate(utiles):
        planche.paste(im, ((i % 12) * (l + 4), (i // 12) * (h + 4)))
    planche.save("planche-" + nom + ".png")
    assert len(images) > 20 and depart is not None, "film sans l'écran d'attente (%d images)" % len(images)
    assert not noires, "%s ; écran noir pendant %d ms" % (r, len(noires) * 1000 // ips)
    return r + " ; film de %d images, aucune noire" % len(images)


def ouvrir():
    """Démarrage à froid, puis la page et la Compta gardée."""
    global page
    if page:
        page.fermer()
    arreter()
    demarrer()
    page = Page()
    page.attendre("compta", "typeof ESSAI === 'object' && !document.getElementById('charge')", 30)
    attendre(lambda: temps("écran d'attente retiré après"), 15, "l'écran d'attente reste")
    dessin = temps("page dessinée en")
    return "page chargée à %d ms, écran d'attente retiré à %d ms (%s)" % (temps("page chargée après"), temps("écran d'attente retiré après"), "page dessinée en %d ms" % dessin if dessin else "la WebView n'a pas dit que la page était dessinée")


def etape(nom, f, reprendre=ouvrir):
    """Une étape. Refaite une seule fois, et seulement si Android a fermé l'appli avec les services Google ; « reprendre » remet l'appli
    dans l'état d'avant l'étape."""
    avant, refaite = fermees_avec_google(), ""
    try:
        try:
            r = f()
        except Exception as e:
            fermees = fermees_avec_google() - avant
            if not fermees:
                raise
            print("↻ %s — %s\n  Android a fermé l'appli avec les services Google, l'étape est refaite : %s" % (nom, str(e).split("\n")[0][:200], " | ".join(sorted(fermees))[:400]), flush=True)
            refaite = " (étape refaite : Android avait fermé l'appli avec les services Google)"
            attendre_google(20, 12)   # 12 s : le film de l'étape ratée a le temps de finir
            if reprendre:
                reprendre()
            r = f()
        bilan.append("✔ " + nom + (" → " + str(r) if r else "") + refaite)
    except Exception as e:
        bilan.append("✘ " + nom + refaite + " — " + str(e).split("\n")[0][:400])
        try:
            capture("echec-%d" % len(bilan))
            print(journal()[-3000:])
            print("devant : " + devant() + "\n" + fin_de_l_appli())
        except Exception:
            pass
    print(bilan[-1], flush=True)


def motif(n):
    base = [(j * 31) & 255 for j in range(512)]
    blocs = [bytes((b + k) & 255 for b in base) for k in range(256)]
    return b"".join(blocs[k & 255] for k in range((n >> 9) + 1))[:n]


def mise_a_jour():
    r = adb("install", "-r", NOUVELLE, delai=180)
    assert "Success" in r, "refusée : " + r[-300:]
    demarrer()
    attendre(lambda: temps("page chargée après"), 40, "la page n'arrive pas")
    attendre(lambda: temps("écran d'attente retiré après"), 45, "l'écran d'attente reste")
    assert PAQUET in devant(), "l'appli n'est plus à l'écran"
    return temps("écran d'attente retiré après")


def par_dessus():
    assert "Success" in adb("install", "-r", ANCIENNE, delai=180), "l'ancienne version ne s'installe pas"
    demarrer()
    time.sleep(25)
    ms = [mise_a_jour()]
    attendre(lambda: "Code PIN" in (sh("uiautomator dump /sdcard/ecran.xml") + sh("cat /sdcard/ecran.xml")), 45, "l'écran du code PIN n'est pas là")
    capture("0-installee-par-dessus")
    v = re.search(r"versionName=(\S+)", sh("dumpsys package " + PAQUET)).group(1)
    # Encore quatre fois : le 30.12, l'appli s'est fermée une fois juste après l'installation (Android 14), sans qu'on sache pourquoi.
    ms += [mise_a_jour() for _ in range(4)]
    return "version %s, Compta affichée (code PIN) après %s ms" % (v, ", ".join(map(str, ms)))


provoquees = []


def provoquer():
    """Seulement sur demande (PROVOQUER=oui) : arrête les services Google pendant l'ouverture, jusqu'à ce qu'Android ferme aussi l'appli.
    Android 14 la ferme (au 3e arrêt le 02.01.2027), Android 16 jamais : là, l'étape dit seulement que l'appli est restée ouverte."""
    if provoquees:
        return "appli fermée par Android au %de essai, puis %s" % (provoquees[0], ouvrir())
    for n in range(1, 25):
        google = attendre(lambda: sh("pidof " + GOOGLE).strip(), 60, "les services Google ne reviennent pas")
        time.sleep(6)
        avant = fermees_avec_google()
        arreter()
        sh("logcat -c; am start -n %s/.MainActivity; sleep %.1f; kill -9 $(pidof %s)" % (PAQUET, 0.3 * (n % 12), GOOGLE))
        time.sleep(2)
        if fermees_avec_google() - avant:
            provoquees.append(n)
            raise AssertionError("fermée exprès")
        assert sh("pidof " + GOOGLE).strip() != google, "les services Google n'ont pas été arrêtés : l'essai ne prouve rien"
        attendre(lambda: sh("pidof " + PAQUET).strip(), 10, "l'appli s'est fermée pour une autre raison")
    return "%d arrêts, Android n'a pas fermé l'appli ; %s" % (n, ouvrir())


def couper_google():
    adb("root")
    time.sleep(3)
    adb("wait-for-device")
    sh("cp /system/etc/hosts /data/local/tmp/hosts && for h in script.google.com script.googleusercontent.com; do echo 127.0.0.1 $h >> /data/local/tmp/hosts; echo ::1 $h >> /data/local/tmp/hosts; done; "
       "chcon u:object_r:system_file:s0 /data/local/tmp/hosts; chmod 644 /data/local/tmp/hosts; mount -o bind /data/local/tmp/hosts /system/etc/hosts")
    r = sh("ping -c 1 -W 2 script.google.com; ping6 -c 1 -W 2 script.google.com")
    adresses = set(re.findall(r"\(([0-9a-f]*[.:][0-9a-f.:]*)\)", r))
    if not adresses or adresses - {"127.0.0.1", "::1"}:
        print("Google n'est pas coupé : essai arrêté\n" + r)
        sys.exit(1)


def panne():
    """Rien de gardé et pas de connexion : l'appli le dit, et réessaie quand on touche l'écran."""
    demarrer()
    t = attendre(lambda: temps("pas de connexion, dit après"), 40, "rien n'est dit")
    time.sleep(1)
    capture("0-pas-de-connexion")
    noter_plantages()
    sh("logcat -c")
    sh("input tap 540 1500")
    attendre(lambda: temps("page du réseau demandée après"), 20, "toucher l'écran ne réessaie pas")
    attendre(lambda: temps("pas de connexion, dit après"), 40, "rien n'est dit au second essai")
    return "dit après %d ms (écran d'attente de 30 000 avec la 16)" % t


def premiere():
    global page
    page = Page()
    page.attendre("haut", "!!window.OrigamiComptaLocale", 40)
    assert page.dans("haut", "OrigamiComptaLocale.active()") is True, "la page refuse encore l'appli"
    attendre(lambda: "page_le" in sh("cat " + PREFS), 30, "la page n'est pas gardée sur le téléphone")
    # La page est la vraie, celle que github.io sert à ce moment-là : le journal dit laquelle a été essayée.
    accueil = urllib.request.urlopen("https://sevanegu-pixel.github.io/origami/accueil/index.html", timeout=30).read().decode("utf8")
    version = re.search(r'origami-version" content="([^"]+)', accueil)
    # Sans réseau, sw.js choisit la copie la plus récente d'après l'heure (« date ») que github.io met sur ses réponses (page .117).
    rep = urllib.request.urlopen("https://sevanegu-pixel.github.io/origami/sw.js", timeout=30); sw = rep.read().decode("utf8")
    tetes = " ; ".join("%s: %s" % (n, rep.headers.get(n)) for n in ("date", "age", "last-modified", "etag"))
    lues = page.dans("haut", "caches.keys().then(l => Promise.all(l.map(n => caches.open(n).then(c => c.matchAll()).then(m => m.map(r => r.url.split('/origami/')[1] + ' = ' + r.headers.get('date'))))).then(t => t.flat().join(', ')))")
    assert "= null" not in lues, "copie gardée sans heure : " + lues
    return "page en ligne %s, script de la Compta gardée %s, sw.js %s ; %s ; copies gardées : %s" % (version.group(1) if version else "?", page.dans("haut", "OrigamiComptaLocale.VERSION"), "de la .117" if "plusRecente" in sw else "D'AVANT la .117", tetes, lues)


def garder():
    html = open(os.path.join(ICI, "mini_compta.html"), encoding="utf8").read()
    page.dans("haut", """(() => { const vrai = window.fetch, exec = document.getElementById("app").src.split("?")[0] || "";
      window.fetch = (u, o) => /^https:\\/\\/script\\.google\\.com\\//.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ ok: true, data: { v: %s, url: "", apparence: null, html: %s } }))) : vrai(u, o);
      localStorage.setItem("origami_jeton", %s); OrigamiComptaLocale.verifier({ cid: "compagnie", exec: exec, jeton: %s }); })()""" % (json.dumps(VERSION), json.dumps(html), json.dumps(JETON), json.dumps(JETON)))
    page.attendre("haut", "OrigamiComptaLocale.etat('compagnie').gardee === true", 15)
    time.sleep(12)   # la WebView n'écrit sa mémoire sur le téléphone qu'au bout de quelques secondes, et l'essai suivant l'arrête net


def gardee():
    r = filmer("avec-reseau", ouvrir)
    assert page.attendre("compta", "window.__comptaTel === 1 && !!document.getElementById('compta-tel') && typeof ComptaTel.fichierDebut === 'function'", 8), "retouches absentes"
    assert page.dans("haut", "document.getElementById('app').hasAttribute('srcdoc')") is True
    time.sleep(1)
    capture("1-ouverture")
    return r + " ; " + page.dans("haut", "navigator.userAgent.match(/Chrome\\/[0-9.]+/)[0]")


def echanges():
    r = page.dans("compta", "new Promise(ok => google.script.run.withSuccessHandler(() => ok('une réponse ?')).withFailureHandler(e => ok(e.message)).app_appel('x', 'app_essai', []))")
    assert "network" in r, r
    return "réponse de la page : " + r[:60]


def fichiers():
    return sh("ls -l /sdcard/Download")


def telechargement(bouton, n, nom, max_s):
    sh("rm -f /sdcard/Download/*")
    page.toucher(bouton)
    t = time.time()

    def arrive():
        m = re.search(r"\s(\d+)\s+\d{4}-\d\d-\d\d \d\d:\d\d\s+(\S.*)$", fichiers(), re.M)
        return m if m and int(m.group(1)) == n and not m.group(2).startswith(".pending") else None
    m = attendre(arrive, max_s, "fichier absent ou incomplet : " + fichiers()[-300:])
    t = time.time() - t
    assert m.group(2) == nom, "nom : " + m.group(2)
    empreinte = sh("sha256sum /sdcard/Download/*").split(" ")[0]
    assert empreinte == hashlib.sha256(motif(n)).hexdigest(), "contenu différent"
    return t


def petit():
    telechargement("petit", 12345, "Essai « petit » n° 1.pdf", 20)
    qui = attendre(lambda: (lambda d: d if d and PAQUET not in d else None)(devant()), 10, "« ouvrir avec » pas proposé")
    capture("2-petit-fichier")
    sh("input keyevent 4")
    attendre(lambda: PAQUET in devant(), 10, "pas revenu à la Compta")
    return "contenu identique, puis « ouvrir avec » (" + qui.split("/")[-1] + ")"


def gros():
    moi = page.dans("compta", "ESSAI.id")
    t = telechargement("gros", 100 * 1048576 + 12345, "Essai pièces.zip", 180)
    assert PAQUET in devant(), "l'appli n'est plus devant : " + devant()
    assert page.dans("compta", "ESSAI.id") == moi, "la Compta s'est rechargée"
    capture("3-zip-100-mo")
    sh("rm -f /sdcard/Download/*")
    return "100 Mo, contenu identique, en %.0f s ; la Compta reste ouverte" % t


def retour():
    moi = page.dans("compta", "ESSAI.id")
    for n in (2, 3):
        page.toucher("suivant")
        page.attendre("compta", "ESSAI.ecran === %d" % n, 5)
    for n in (2, 1):
        sh("input keyevent 4")
        page.attendre("compta", "ESSAI.ecran === %d" % n, 5)
        time.sleep(1.5)
        assert page.dans("compta", "ESSAI.id") == moi, "la Compta s'est rechargée au retour"
    assert PAQUET in devant()
    sh("input keyevent 4")
    attendre(lambda: PAQUET not in devant(), 10, "au premier écran, l'appli devrait passer en arrière-plan")
    assert sh("pidof " + PAQUET).strip(), "l'appli s'est fermée"
    sh("am start -n " + PAQUET + "/.MainActivity")
    attendre(lambda: PAQUET in devant(), 10, "pas rouverte")
    assert page.dans("compta", "ESSAI.id") == moi, "la Compta s'est rechargée"
    return "3 → 2 → 1 → arrière-plan, sans rechargement"


def liens():
    vus = []
    for quoi in ("tel", "lien"):
        page.toucher(quoi)
        vus.append(attendre(lambda: (lambda d: d if d and PAQUET not in d else None)(devant()), 15, quoi + " : rien ne s'ouvre"))
        sh("input keyevent 4")
        time.sleep(1)
        sh("am start -n " + PAQUET + "/.MainActivity")
        attendre(lambda: PAQUET in devant(), 10, "pas revenu à la Compta")
    assert page.dans("compta", "ESSAI.ecran") == 1
    return ", ".join(vus)


def choix_fichier():
    page.toucher("fichier")
    qui = attendre(lambda: (lambda d: d if d and PAQUET not in d else None)(devant()), 15, "le choix du fichier ne s'ouvre pas")
    time.sleep(1)
    capture("4-choix-fichier")
    sh("input keyevent 4")
    attendre(lambda: PAQUET in devant(), 10, "pas revenu à la Compta")
    page.toucher("suivant")
    page.attendre("compta", "ESSAI.ecran === 2", 5)
    sh("input keyevent 4")
    page.attendre("compta", "ESSAI.ecran === 1", 5)
    return qui


def clavier():
    sh("settings put secure show_ime_with_hard_keyboard 1")
    page.toucher("texte")
    page.attendre("compta", "document.documentElement.classList.contains('tel-clavier') && getComputedStyle(document.getElementById('nav')).display === 'none'", 25)
    capture("5-clavier")
    sh("input keyevent 4")
    page.attendre("compta", "!document.documentElement.classList.contains('tel-clavier')", 10)
    assert page.dans("compta", "ESSAI.ecran") == 1


def scanner():
    moi = page.dans("compta", "ESSAI.id")
    page.toucher("scan")
    page.attendre("haut", "!!document.querySelector('.osc')", 20)
    page.attendre("haut", "!!(document.querySelector('.osc video') && document.querySelector('.osc video').srcObject)", 30)
    time.sleep(3)
    capture("6-scanner")
    for _ in range(4):
        sh("input keyevent 4")
        time.sleep(1.5)
        if page.dans("haut", "!document.querySelector('.osc')"):
            break
    r = page.attendre("compta", "ESSAI.scan !== 'demandé' && ESSAI.scan", 10)
    assert r == "annulé", r
    assert page.dans("compta", "ESSAI.id") == moi and PAQUET in devant(), "le retour du scanner a quitté la Compta"
    return "caméra ouverte dans la page, fermée par le bouton retour"


def depart():
    """Le cadre quitte la Compta gardée (un lien, par exemple) : la page ne le prend plus pour elle, et rouvre la Compta par Google."""
    page.dans("compta", "setTimeout(() => { location.href = 'https://example.com/'; }, 100), 1")
    page.attendre("haut", "(f => !f.hasAttribute('srcdoc') && /^https:\\/\\/script\\.google\\.com\\//.test(f.src))(document.getElementById('app'))", 20)


def tuee():
    global page
    page.toucher("suivant")
    sh("input keyevent 3")
    time.sleep(2)
    page.fermer()
    page = None
    attendre(lambda: (sh("am kill " + PAQUET), not sh("pidof " + PAQUET).strip())[1], 30, "Android ne l'a pas arrêtée")
    demarrer()
    page = Page()
    page.attendre("compta", "typeof ESSAI === 'object' && ESSAI.ecran === 1", 30)
    return "rouverte en %d ms" % attendre(lambda: temps("écran d'attente retiré après"), 15, "l'écran d'attente reste")


def reseau(oui):
    e = "enable" if oui else "disable"
    sh("svc wifi " + e + "; svc data " + e)
    attendre(lambda: ("Active default network: none" in sh("dumpsys connectivity")) != oui, 60, "réseau " + e)


def sans_reseau():
    reseau(False)
    time.sleep(2)
    r = filmer("sans-reseau", ouvrir)
    assert page.dans("compta", "navigator.onLine") is False, "la Compta se croit en ligne"
    capture("7-sans-reseau")
    return r


def revient():
    page.dans("compta", "ESSAI.online = 0")
    reseau(True)
    page.attendre("compta", "ESSAI.online > 0 && navigator.onLine === true", 60)
    return "la Compta le voit tout de suite"


def muet(oui):
    for t in ("iptables", "ip6tables"):
        for p in ("tcp", "udp"):
            sh("%s -w %s OUTPUT -p %s --dport 443 -j DROP" % (t, "-I" if oui else "-D", p))


def reseau_muet():
    muet(True)
    try:
        r = ouvrir()
        time.sleep(1)
        assert "page du téléphone demandée" in journal(), journal()[-400:]
        assert temps("page chargée après") < 6000, r
        capture("8-reseau-muet")
        return r
    finally:
        muet(False)


def reseau_muet_vieille():
    """Page de plus de 3 jours : l'appli laisse 5 s au réseau, pour prendre la nouvelle, avant de se servir du téléphone."""
    arreter()
    # (réécrit sur place : un fichier neuf, comme en fait sed -i, ne serait plus lisible par l'appli)
    sh("sed 's/\\(name=\"page_le\" value=\"\\)[0-9]*/\\11600000000000/' " + PREFS + " > /data/local/tmp/p; cat /data/local/tmp/p > " + PREFS)
    assert "1600000000000" in sh("cat " + PREFS), "date pas changée"
    muet(True)
    try:
        r = ouvrir()
        assert "page du téléphone demandée" in journal(), journal()[-400:]
        assert 5000 <= temps("page chargée après") < 11000, r
        return r
    finally:
        muet(False)


def sans_plantage():
    noter_plantages()
    assert not plantages, "\n".join(plantages)[:400]


sh("wm size 1080x2280; wm density 420")
attendre_google(40, 100)
if ANCIENNE and NOUVELLE:
    etape("la nouvelle version s'installe par-dessus l'ancienne et ouvre la vraie Compta (écran du code PIN)", par_dessus, None)
    adb("uninstall", PAQUET)
couper_google()
print(adb("install", "-r", APK, delai=180).strip())
sh("pm grant " + PAQUET + " android.permission.CAMERA")
etape("rien de gardé et pas de connexion : l'appli le dit, et réessaie au toucher", panne, arreter)
etape("première ouverture : la page accepte de garder la Compta, et se garde elle-même", premiere, demarrer)
etape("le programme (fictif) est gardé par la page", garder, lambda: (demarrer(), premiere()))
etape("ouverture suivante : la Compta gardée, avec les retouches de l'appli", gardee)
etape("la Compta gardée échange avec la page (Google coupé : la réponse le dit)", echanges)
etape("téléchargement d'un petit fichier", petit)
etape("téléchargement d'un ZIP de 100 Mo", gros)
etape("bouton retour d'Android", retour)
etape("liens : téléphone et page web, ouverts dans l'appli qui convient", liens)
etape("choix d'un fichier ou d'une photo", choix_fichier)
etape("clavier : la barre du bas s'efface", clavier)
etape("scanner avec la caméra, puis bouton retour", scanner)
etape("appli arrêtée par Android en arrière-plan, puis rouverte", tuee)
etape("le cadre part vraiment ailleurs : la page rouvre la Compta comme avant", depart)
etape("ouverture SANS réseau", sans_reseau)
etape("le réseau revient", revient)
etape("ouverture avec un réseau qui ne répond pas", reseau_muet)
etape("même chose avec une page gardée depuis longtemps", reseau_muet_vieille)
if os.environ.get("PROVOQUER") == "oui":
    etape("services Google arrêtés exprès pendant l'ouverture : l'essai voit pourquoi l'appli s'est fermée, et refait l'étape", provoquer)
etape("aucun plantage", sans_plantage, None)
rate = [l for l in bilan if l.startswith("✘")]
bilan.append("%d réussi(s), %d échoué(s)" % (len(bilan) - len(rate), len(rate)))
open("bilan-gardee.txt", "w", encoding="utf8").write("\n".join(bilan) + "\n")
print("\n" + "\n".join(bilan))
sys.exit(1 if rate else 0)
