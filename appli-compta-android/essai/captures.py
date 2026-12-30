# Captures de l'essai, réduites et écrites dans le journal (base64) : le journal se lit par l'API de GitHub, pas les fichiers joints.
# python3 captures.py gardee-*.png ; pour les relire : python3 captures.py --lire journal.txt dossier
import base64, io, os, re, sys

if sys.argv[1] == "--lire":
    morceaux = {}
    for l in open(sys.argv[2], encoding="utf8", errors="replace"):
        m = re.search(r"CAPTURE (\S+) \d+/\d+ ([A-Za-z0-9+/=]+)", l)
        if m:
            morceaux.setdefault(m.group(1), []).append(m.group(2))
    os.makedirs(sys.argv[3], exist_ok=True)
    for nom, l in morceaux.items():
        with open(os.path.join(sys.argv[3], os.path.basename(nom) + ".jpg"), "wb") as f:
            f.write(base64.b64decode("".join(l)))
    print(len(morceaux), "captures :", ", ".join(morceaux))
else:
    from PIL import Image
    for f in sorted(sys.argv[1:]):
        try:
            im = Image.open(f).convert("RGB")
        except Exception as e:
            print("illisible :", f, e)
            continue
        im.thumbnail((1400, 1100) if im.width > im.height else (480, 1100))
        s = io.BytesIO()
        im.save(s, "JPEG", quality=70)
        t = base64.b64encode(s.getvalue()).decode()
        l = [t[i:i + 8000] for i in range(0, len(t), 8000)]
        for i, x in enumerate(l):
            print("CAPTURE %s %d/%d %s" % (os.path.splitext(f)[0], i + 1, len(l), x))
