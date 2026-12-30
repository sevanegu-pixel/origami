#!/bin/bash
# Avant de publier : l'appli fabriquée s'ouvre et reste ouverte (Mac de GitHub). ouvrir.sh <Boîte mail.app>
A=$1; B=$(ls "$A/Contents/MacOS/" | head -1)
"$A/Contents/MacOS/$B" > /tmp/journal-appli.txt 2>&1 &
P=$!; sleep 15
if ! kill -0 $P 2>/dev/null; then wait $P; echo "::error title=Appli::arrêtée toute seule, code $?"; tail -40 /tmp/journal-appli.txt; exit 1; fi
F=$(perl -e 'alarm 10; exec @ARGV' osascript -e "tell application \"System Events\" to get {name, size} of windows of (first process whose unix id is $P)" 2>&1)
echo "::notice title=Appli::ouverte, en vie après 15 s ; fenêtres : $F"
echo "soulignement (réglage écrit par l'appli) : $(defaults read ch.origami.boitemail WebContinuousSpellCheckingEnabled 2>&1 | tail -1)"
tail -20 /tmp/journal-appli.txt; kill $P; sleep 2; kill -9 $P 2>/dev/null; true
