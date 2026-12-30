#!/bin/bash
# Après la publication, sur une copie d'essai jamais publiée : le correcteur du Mac dans l'appli (essai.js dit les étapes).
cd "$(dirname "$0")/.." || exit 1
node -e "const fs=require('fs'),f='www/index.html',s=fs.readFileSync(f,'utf8'),i=s.lastIndexOf('</body>');fs.writeFileSync(f,s.slice(0,i)+'<script>'+fs.readFileSync('essai-mac/essai.js','utf8')+'</'+'script>'+s.slice(i))"
npx tauri build --target aarch64-apple-darwin --bundles app > /tmp/fabrication-essai.txt 2>&1 || { tail -30 /tmp/fabrication-essai.txt; echo "::warning title=Correcteur::copie d'essai pas fabriquée"; exit 1; }
pip3 install --quiet --break-system-packages pillow numpy 2>&1 | tail -1
A="src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Boîte mail.app"; B=$(ls "$A/Contents/MacOS/" | head -1); D=$HOME/Downloads; rm -f "$D"/essai-*.txt
vite() { perl -e 'alarm 15; exec @ARGV' "$@"; }
"$A/Contents/MacOS/$B" > /tmp/journal-essai.txt 2>&1 & P=$!
for n in 1 2 3 4 5; do
  for i in $(seq 1 100); do [ -s "$D/essai-$n.txt" ] && break; sleep 0.3; done
  if [ ! -s "$D/essai-$n.txt" ]; then echo "::warning title=Correcteur::étape $n jamais dite"; kill -0 $P 2>/dev/null || echo "l'appli s'est arrêtée"; break; fi
  echo "ÉTAPE $n $(cat "$D/essai-$n.txt")"
  if [ $n = 1 ]; then
    vite osascript -e "tell application \"System Events\" to set frontmost of (first process whose unix id is $P) to true" 2>&1; sleep 1
    vite osascript -e 'tell application "System Events" to keystroke "Hello, this is a wordd and a zxqvkj here. "' 2>&1
  fi
  if [ $n != 1 ] && [ $n != 5 ]; then sleep 0.5; vite screencapture -x "/tmp/essai-$n.png" 2>&1; fi
done
kill -0 $P 2>/dev/null && echo "APPLI EN VIE À LA FIN" || echo "APPLI ARRÊTÉE"
tail -20 /tmp/journal-essai.txt; kill $P 2>/dev/null
python3 - "$D/essai-1.txt" <<'P'
import base64, io, json, os, sys
import numpy as np
from PIL import Image
try:
    d = json.load(open(sys.argv[1])); X, Y, _, OH, _, IH, SL, SH = d['ecran']; x, y, w, h = d['zone']
except Exception as e: d = None; print('étape 1 illisible : %s' % e)
for n in (2, 3, 4):
    f = '/tmp/essai-%d.png' % n
    if not os.path.exists(f): print('CAPTURE %d absente' % n); continue
    im = Image.open(f).convert('RGB'); t = np.asarray(im).astype(int); rouge = (t[..., 0] > 190) & (t[..., 1] < 125) & (t[..., 2] < 125); dans = -1
    if d:
        k = im.width / SL; haut = Y + (OH - IH) + y; z = rouge[max(0, int((haut - 6) * k)):int((haut + 110) * k), max(0, int((X + x - 6) * k)):int((X + x + w) * k)]; dans = int(z.sum())
    print('CAPTURE %d %dx%d points rouges sous le texte %d, en tout %d' % (n, im.width, im.height, dans, int(rouge.sum())))
    p = im.copy(); p.thumbnail((1100, 1100)); b = io.BytesIO(); p.save(b, 'JPEG', quality=55); s = base64.b64encode(b.getvalue()).decode()
    for i in range(0, len(s), 4000): print('IMG%d:%s' % (n, s[i:i + 4000]))
P
