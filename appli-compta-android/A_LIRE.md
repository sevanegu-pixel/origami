# Compta pour Android

Petite appli Android (Kotlin, sans Tauri) qui ouvre la **même page** que l'appli web Compta installée sur le téléphone :
`https://sevanegu-pixel.github.io/origami/index.html` (racine de ce dépôt), qui ouvre la Compta « accès PIN » et garde le jeton
de l'appareil. **La Compta (Apps Script) n'est pas modifiée**, ni la page d'accueil : tout ce qui suit n'existe que dans l'APK.

Fabriquée par `.github/workflows/appli-compta-android.yml` à chaque poussée dans ce dossier → version `appli-compta-android-N`,
fichier `Compta-Android.apk` (+ captures de l'essai sur téléphone virtuel).

| Fichier | Rôle |
| --- | --- |
| `app/src/main/java/ch/origami/compta/MainActivity.kt` | la fenêtre : bandes pour l'heure/batterie en haut et les boutons d'Android (ou le clavier) en bas, à la couleur de l'apparence ; bouton retour (historique de la page : la Compta y pose déjà sa « sentinelle » `google.script.history`, et demande avant de quitter un formulaire modifié ; à l'écran de départ, l'appli passe en arrière-plan sans se fermer) ; liens et fenêtres nouvelles (PDF, Drive, Gmail, téléphone, SMS, WhatsApp) ouverts dans l'appli qui convient ; photo ou fichier pour les justificatifs (appareil photo proposé) ; caméra en direct pour le scanner commun (28.11) : `onPermissionRequest` accorde VIDEO_CAPTURE aux seuls cadres Google de la Compta, après la permission CAMERA d’Android (demandée la première fois) ; version 6 (29.11) : Android donne parfois l’origine de la page principale (github.io) au lieu du cadre Google, elle est donc acceptée aussi (la caméra était refusée : « La caméra n’est pas autorisée ici ») ; si la permission a été refusée pour de bon, l’appli propose d’ouvrir ses réglages |
| `app/src/main/assets/cadre.js` | posé dans les cadres Google de la Compta (`*.googleusercontent.com`) : champs à remplir plus petits (14 px, 40 px de haut), barre des onglets et « + » cachés quand le clavier est ouvert, couleurs des barres envoyées à Android |
| « Télécharger le PDF » (28.11, Compta @98) | la Compta crée un lien `blob:` + `download` ; `cadre.js` intercepte `a.click()` (et les clics), lit le fichier et le passe à `ComptaTel.enregistrer` → Téléchargements du téléphone (MediaStore, Android 10+) puis proposé à l'ouverture. Les téléchargements d'adresses web passent par le `DownloadListener` → appli qui convient |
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
