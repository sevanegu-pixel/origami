# Compta pour Android

Petite appli Android (Kotlin, sans Tauri) qui ouvre la **même page** que l'appli web Compta installée sur le téléphone :
`https://sevanegu-pixel.github.io/origami/index.html` (racine de ce dépôt), qui ouvre la Compta « accès PIN » et garde le jeton
de l'appareil. **La Compta (Apps Script) n'est pas modifiée**, ni la page d'accueil : tout ce qui suit n'existe que dans l'APK.

Fabriquée et essayée par `.github/workflows/appli-compta-android.yml` à chaque poussée dans ce dossier. Publiée (version
`appli-compta-android-N`, fichier `Compta-Android.apk`, + captures) seulement si tous les essais passent et si N, le numéro du
fichier `VERSION`, n'est pas déjà publié : **pour essayer sans publier, laisser dans `VERSION` le dernier numéro publié**.

| Fichier | Rôle |
| --- | --- |
| `app/src/main/java/ch/origami/compta/MainActivity.kt` | la fenêtre : bandes pour l'heure/batterie en haut et les boutons d'Android (ou le clavier) en bas, à la couleur de l'apparence ; bouton retour (historique de la page : la Compta y pose déjà sa « sentinelle » `google.script.history`, et demande avant de quitter un formulaire modifié ; à l'écran de départ, l'appli passe en arrière-plan sans se fermer) ; liens et fenêtres nouvelles (PDF, Drive, Gmail, téléphone, SMS, WhatsApp) ouverts dans l'appli qui convient ; photo ou fichier pour les justificatifs (appareil photo proposé) ; caméra en direct pour le scanner commun (28.11) : `onPermissionRequest` accorde VIDEO_CAPTURE aux seuls cadres Google de la Compta, après la permission CAMERA d’Android (demandée la première fois) ; version 6 (29.11) : Android donne parfois l’origine de la page principale (github.io) au lieu du cadre Google, elle est donc acceptée aussi (la caméra était refusée : « La caméra n’est pas autorisée ici ») ; si la permission a été refusée pour de bon, l’appli propose d’ouvrir ses réglages |
| `app/src/main/assets/cadre.js` | posé dans les cadres Google de la Compta (`*.googleusercontent.com`) et, depuis la 17, par `coquille.js` dans la Compta gardée sur le téléphone : champs à remplir plus petits (14 px, 40 px de haut), barre des onglets et « + » cachés quand le clavier est ouvert, couleurs des barres envoyées à Android |
| « Télécharger le PDF » (28.11, Compta @98) | la Compta crée un lien `blob:` + `download` ; `cadre.js` intercepte `a.click()` (et les clics), lit le fichier et le passe à l'appli par morceaux de 1,5 Mo (`ComptaTel.fichierDebut` / `fichierMorceau` / `fichierFin` depuis la 17, `enregistrer` avant) → Téléchargements du téléphone (MediaStore, Android 10+) puis proposé à l'ouverture (sauf les ZIP). Les téléchargements d'adresses web passent par le `DownloadListener` → appli qui convient |
| `app/src/main/assets/coquille.js` | posé dans la page d'accueil : pas de bandeau « Installer Compta » dans l'appli ; « Ouvrir dans Boîte mail » (28.11) : répond à `boite-demande` (dispo si l'appli Boîte mail Android est installée, `directe: false`) et confie `boitemail://brouillon?boite=…&conversation=…&fenetre=seule` à Android (`ComptaTel.ouvrirBoite`, qui n'accepte que cette forme). Chemin direct fermé : Android interdit de rouvrir la Boîte mail depuis l'arrière-plan quand le PDF arrive |
| `cle.py` | copie de celle de la Boîte mail Android : même secret `ANDROID_GRAINE`, même clé de signature |

Pas de réduction du code (R8) : c'est elle qui avait fait planter la Boîte mail Android au démarrage (version 5).
Aucun nouveau droit Google, aucun service en plus. Pas sur téléphone : fenêtre « Détacher » (elle s'ouvre à la place de l'écran),
aperçu dans une autre fenêtre.

**Plusieurs Comptas (28.11, page accueil .98+)** : la page d'accueil peut passer d'elle-même dans l'appli Compta seule
(`/origami/accueil/?fenetre=compta`, même adresse github.io, permise par l'appli) quand d'autres Comptas sont connues de l'appareil.
`coquille.js` y répond aussi à « Ouvrir dans Boîte mail » (et coupe la réponse de la page, qui ne connaît la Boîte mail que sur le Mac).
Limite : dans l'appli Android, Google refuse la connexion « Continuer avec Google » (fenêtre ouverte dans le navigateur, elle ne revient pas) :
une autre Compta s'ajoute en collant son adresse (Outils › Accès par code PIN › Copier l'adresse), puis son code PIN.

## Version 7 (30.11)

- Caméra du scanner : la caméra est accordée à ce que contient la page github.io/origami quelle que soit l'origine annoncée par Android (elle peut être « null » pour un cadre isolé de Google) ; jamais le micro. `cadre.js` enveloppe `navigator.mediaDevices.getUserMedia` : la permission CAMERA d'Android est demandée avant (ComptaTel.demanderCamera / etatCamera), et un refus faute de permission ouvre une fenêtre avec un bouton « Ouvrir les réglages » (ComptaTel.cameraRefusee).
- Écran d'attente (icône, « Ouverture de la Compta… ») au lieu de l'écran noir pendant que la Compta arrive de chez Google ; il s'efface quand un cadre Google de la Compta est chargé (ComptaTel.pret, cadre.js), sur la page accueil/ une fois chargée (coquille.js), en cas d'erreur réseau, ou au bout de 30 s.
- Essai automatique de la caméra : la fabrication fait aussi une version d'essai (debug, jamais publiée, WebView ouverte au débogage) ; sur le téléphone virtuel, `essai/camera.py` passe par les outils de développement de la WebView et essaie getUserMedia dans chaque cadre du vrai chemin (écran PIN), avec la permission accordée. Résultat dans le journal du travail « essai ».

### Cause trouvée (30.11, essai sur le téléphone virtuel)

Google interdit la caméra à ses cadres : le cadre `sandboxFrame` de script.google.com a un `allow` SANS camera (ni micro), donc getUserMedia est refusé dans la Compta quoi que fasse l'appli (et aussi dans la Compta web, sur ordinateur comme sur téléphone). Seules la page github.io et script.google.com y ont droit.
Solution de l'appli : `cadre.js` met un relais à la place de `window.OrigamiScanner` (piège get/set : le vrai scanner se pose quand même, il sert de secours) ; `ouvrir()` envoie « scanner-ouvrir » à la page principale, où `coquille.js` charge accueil/scanner.js et l'ouvre (la caméra y marche) ; le résultat revient (« scanner-prep », « scanner-resultat », « scanner-lecture », Blobs tels quels, `base64()` refait dans le cadre). Sans réponse en 1,5 s : scanner d'origine dans le cadre. Bouton retour d'Android pendant le scan = Échap du scanner.

## Version 8 (30.11) : un seul écran de chargement

- L'écran d'attente de l'appli est maintenant le même que celui de la Compta : logo Origami (`res/drawable-nodpi/logo_origami.png`, blanc sur transparent, teinté), « COMPTA » espacé, barre bleue qui glisse, « Chargement des données… », mêmes tailles en dp que les px CSS de la Compta (bloc = min(380, 80 % de la largeur), 72 % sous 400), centré dans la même place que la page (entre les bandes du haut et du bas). La barre glisse et le logo respire comme dans la Compta ; immobiles si les animations d'Android sont coupées.
- Couleurs : celles de l'écran de chargement de la Compta la dernière fois (selon l'apparence choisie), relevées par `cadre.js` (ComptaTel.couleursChargement) et gardées dans les préférences « demarrage » ; au premier lancement, le thème sombre.
- Il s'efface seulement quand la Compta affiche son propre écran de chargement (ou un autre écran à elle) : `cadre.js` ne compte plus la page de départ de Google, il attend (jusqu'à 30 s) puis laisse deux images passer avant ComptaTel.pret. On passe donc de l'écran de l'appli au même écran dessiné par la Compta, puis au code PIN.
- Android 12 et plus : l'écran de lancement d'Android a le fond de la Compta (#161616) et une icône vide (`values-v31/themes.xml`), pour ne pas montrer un autre écran avant.
- Essai : la fabrication filme aussi le démarrage normal (essai-7-demarrage.png, essai-8-demarrage-images.zip) à côté du chargement sans l'écran de l'appli (essai-5, essai-6), pour comparer les deux.

## Version 17 (30.12) : la Compta gardée sur le téléphone

La page garde le programme de la Compta et l'ouvre tout de suite, sans attendre Google (`accueil/compta-locale.js`, 21.12), mais pas
dans l'appli tant que `ComptaTel.comptaLocale()` ne dit pas oui. La 17 dit oui. La première ouverture passe encore par Google, les
suivantes non ; une nouvelle version de la Compta arrive à l'ouverture d'après.

- **Cadre gardé** : il est fermé (« srcdoc », origine « null »), Android ne sait pas y poser un script. `coquille.js` met donc `cadre.js`
  en tête du programme au moment où la page l'ouvre (l'appli lui en donne le texte à la place de `__CADRE__`), et reconnaît ses messages
  par `OrigamiComptaLocale.vientDe` (Boîte mail, scanner). `ComptaTel` est présent dans tous les cadres, y compris celui-là.
- **Bouton retour** : quand l'historique recule dans un cadre fermé, Chromium redit « load » sur ce cadre alors que la Compta n'a pas
  bougé. `compta-locale.js` la croit partie et la rouvre par Google (écran et saisie perdus). `coquille.js` arrête ce « load »-là. Un
  vrai départ du cadre s'annonce avant (« locale-partie », avec un code tiré au hasard : à ce moment-là le navigateur ne dit plus de
  quel cadre vient le message) ; dès l'annonce, ce que dit ce cadre n'est plus écouté, et la page rouvre la Compta comme avant.
- **Ouverture** (`MainActivity.ouvrirAccueil`) : `sw.js` demande toujours le réseau d'abord et ne se sert de la page gardée que si le
  réseau dit non ; avec un réseau qui ne répond pas, il attendrait sans fin. L'appli envoie donc une petite demande (HEAD) pendant qu'elle
  se prépare : réponse en 1 s → page du réseau, toujours à jour ; sinon → page du téléphone (`LOAD_CACHE_ONLY` pour le « service
  worker », remis à la normale 5 s après). Page gardée depuis plus de 3 jours : 5 s au lieu d'1. Page toujours pas là 5 s après avoir
  été demandée : l'autre chemin, une fois.
- **Rien de gardé et pas de réseau** : l'écran d'attente dit « Pas de connexion à internet. Touche l'écran pour réessayer. » (avant : 30 s
  d'attente, puis une page d'erreur noire sur noir).
- **Écran d'attente** : il ne s'efface qu'une fois la page dessinée (`postVisualStateCallback`, au plus tard 3 s après « prête ») ; sinon
  un éclair noir, la Compta gardée étant prête avant que la WebView ait dessiné sa première image.
- **Page gardée** : à sa toute première ouverture, la page ne se garde pas elle-même. `coquille.js` complète 5 s après (page, scripts,
  scanner), retire les anciennes versions d'un même fichier (sans réseau, `sw.js` prendrait la première trouvée), puis le dit à l'appli
  (`ComptaTel.pageGardee`, date « page_le » des préférences « demarrage »).
- **Téléchargements par morceaux** : un ZIP de « Tout télécharger » fait 100 Mo, l'ancien pont refusait plus de 40 Mo. Le fichier est écrit
  au fur et à mesure et n'apparaît dans Téléchargements qu'une fois entier.
- **`ACCESS_NETWORK_STATE`** (permission sans question) : sans elle, une WebView se croit toujours en ligne ; la Compta ne montrait pas
  « Hors connexion » tout de suite et ne reprenait pas ses téléchargements au retour du réseau.
- Journal : `adb logcat -s Compta` donne le chemin choisi et les temps (page demandée, page chargée, écran d'attente retiré).
- Limite : sans réseau, un PDF gardé sur l'appareil ne s'affiche pas dans l'aperçu (le lecteur PDF vient d'internet) ; une image, si.

### Essais

`essai/gardee.py` (téléphones virtuels, Android 14 et 16) : la vraie page github.io avec une petite Compta **fictive**
(`essai/mini_compta.html` ; ce dépôt est public, l'écran de la Compta n'y va jamais) et Google coupé sur le téléphone (fichier hosts).
Ouverture gardée (filmée : aucune image noire), réseau coupé, réseau muet (iptables), retour, téléchargements (contenu comparé, 100 Mo),
scanner, liens, clavier, appli arrêtée par Android, installation par-dessus la dernière version publiée. La WebView n'écrit sa mémoire
(`localStorage`) sur le téléphone qu'après quelques secondes : l'essai attend avant d'arrêter l'appli. Le travail « google » garde les essais d'avant (vraie
page, vrai écran du code PIN, caméra). `essai/captures.py` écrit les captures dans le journal du travail, et les relit.

Sur un téléphone virtuel neuf, les services Google Play redémarrent souvent une minute après l'allumage. La WebView leur demande des polices
à l'ouverture, et Android ferme alors l'appli avec eux (« depends on provider com.google.android.gms/… in dying proc ») : ce n'est pas un
plantage. Depuis le 02.01.2027, `gardee.py` attend que ces services soient calmes, et refait l'étape une fois si Android a noté cette
raison-là ; le bilan le dit. Tout autre échec reste un échec. « [services google] » dans le message du commit provoque exprès ce cas
(Android 14 ferme l'appli, Android 16 non).

Chaque fabrication ratée envoie un mail « Run failed » à Sévane : pousser une fois, après le banc. Un changement de `.md` seul ne lance rien.

La branche `claude/project-thread-lzgpwm` (versions 1 à 16) a encore l'ancienne fabrication : y pousser publierait une version au
numéro plus grand que 17 avec l'ancien code.
