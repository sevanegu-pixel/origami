# Banc sans téléphone : la mécanique « étape refaite » de gardee.py, à passer avant de pousser. Usage : python3 banc_etape.py gardee.py
import sys, types
src = open(sys.argv[1], encoding="utf8").read().split('\nsh("wm size')[0]
sys.modules["websocket"] = types.ModuleType("websocket"); sys.argv = ["gardee.py", "x.apk"]
g = {"__file__": "/tmp/banc/gardee.py", "__name__": "banc"}; exec(compile(src, "gardee", "exec"), g)
ev, horloge, pids = [], [1000.0], {"p": "50"}
class T:
    time = staticmethod(lambda: horloge[0]); sleep = staticmethod(lambda s: horloge.__setitem__(0, horloge[0] + s))
g["time"] = T; redem = []
def sh(c, delai=90):
    if "pidof com.google" in c and "kill" not in c:
        for t, p in redem:
            if horloge[0] >= t: pids["p"] = p
        return pids["p"]
    return "\n".join(ev) if "-b events" in c else ""
g["sh"] = sh; g["capture"] = lambda n: None; g["journal"] = lambda: ""; g["devant"] = lambda: ""; g["fin_de_l_appli"] = lambda: ""
G = "12-30 02:28:34.434 I/am_kill (  526): [0,%d,ch.origami.compta,0,depends on provider com.google.android.gms/.fonts.provider.FontsProvider in dying proc com.google.android.gms.persistent (adj -10000)]"
I = "12-30 02:28:10.173 I/am_kill (  526): [0,3093,ch.origami.compta,0,stop ch.origami.compta due to installPackageLI]"
def scenario(nom, kills, attendu, appels_attendus):
    n = [0]; rep = []
    def f():
        k = kills[n[0]] if n[0] < len(kills) else None; n[0] += 1
        if k is None: return "fait"
        if k: ev.append(k % (len(ev) + 100) if "%d" in k else k)
        raise AssertionError("délai dépassé")
    g["bilan"].clear(); g["etape"](nom, f, lambda: rep.append(1)); b = g["bilan"][0]
    print("OK " if b.startswith(attendu) and n[0] == appels_attendus else "RATÉ", nom, "→", b, "| appels", n[0], "| remises", len(rep)); ev.append("coupure")
scenario("tout va bien", [], "✔", 1)
scenario("fermée avec Google une fois", [G], "✔", 2)
scenario("fermée avec Google deux fois", [G, G.replace("34.434", "55.1")], "✘", 2)
scenario("vrai défaut, sans fermeture", [""], "✘", 1)
scenario("arrêtée pour une autre raison", [I], "✘", 1)
scenario("ancienne fermeture déjà vue, puis vrai défaut", [""], "✘", 1)
t0 = horloge[0]; redem[:] = [(t0 + 64, "51"), (t0 + 90, "52")]; g["attendre_google"](40, 100); print("OK " if 128 <= horloge[0] - t0 <= 136 else "RATÉ", "attente :", horloge[0] - t0, "s")
t0 = horloge[0]; g["attendre_google"](40, 100); print("OK " if 99 <= horloge[0] - t0 <= 103 else "RATÉ", "attente sans redémarrage :", horloge[0] - t0, "s")

# provoquer : trois téléphones (14 : fermée au 3e arrêt ; 16 : jamais ; kill refusé) et une appli fermée pour une autre raison
def tel(ferme_au, kill_marche=True, appli_vit=True):
    e = {"g": 50, "n": 0}; ev.clear(); g["provoquees"].clear(); g["bilan"].clear(); g["ouvrir"] = lambda: "rouverte"; g["arreter"] = lambda: None
    def sh(c, delai=90):
        if "kill -9" in c:
            e["n"] += 1
            if kill_marche: e["g"] += 1
            if e["n"] == ferme_au: ev.append(G % (900 + e["n"]))
            return ""
        if "pidof com.google" in c: return str(e["g"])
        if "pidof ch." in c: return "77" if appli_vit else ""
        return "\n".join(ev) if "-b events" in c else ""
    g["sh"] = sh; g["etape"]("provoquer", g["provoquer"], lambda: None); return g["bilan"][0], e["n"]
for nom, a, signe in (("Android 14", (3,), "✔"), ("Android 16", (0,), "✔"), ("kill refusé", (0, False), "✘"), ("fermée pour une autre raison", (0, True, False), "✘")):
    r, n = tel(*a); print("OK " if r.startswith(signe) else "RATÉ", nom, "→", r, "| arrêts", n)
