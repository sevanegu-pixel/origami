# Planche de captures (chargement de la Compta, image par image) : python3 planche.py a.png b.png … sortie.png
import sys
from PIL import Image
entrees, sortie = sys.argv[1:-1], sys.argv[-1]
images = [Image.open(f).convert("RGB") for f in sorted(entrees)]
images = [im.resize((im.width // 2, im.height // 2)) for im in images]
w, h = images[0].size
col = 8
lignes = (len(images) + col - 1) // col
planche = Image.new("RGB", (col * w, lignes * h), "white")
for i, im in enumerate(images):
    planche.paste(im, ((i % col) * w, (i // col) * h))
planche.save(sortie)
print("planche", sortie, planche.size)
