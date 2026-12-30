package ch.origami.compta

import android.Manifest
import android.app.AlertDialog
import android.provider.Settings
import android.util.Log
import android.annotation.SuppressLint
import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.util.Base64
import android.content.pm.PackageManager
import android.webkit.PermissionRequest
import androidx.core.content.ContextCompat
import android.app.Activity
import android.content.ClipData
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import android.view.Gravity
import android.webkit.ServiceWorkerController
import android.webkit.WebSettings
import android.content.pm.ApplicationInfo
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.IOException
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

/**
 * Compta pour Android : la même Compta que l'appli web installée sur le téléphone (page sevanegu-pixel.github.io/origami/,
 * qui ouvre l'appli Google « accès PIN » et garde le jeton de l'appareil). Rien n'est changé dans la Compta elle-même.
 * Propre au téléphone : rien sous l'heure ni sous les boutons d'Android, ni sous le clavier ; bouton retour qui revient à
 * l'écran d'avant (la Compta pose la question si un formulaire est modifié) ; liens ouverts dans l'appli qui convient.
 * Depuis la 17, la Compta gardée par la page (accueil/compta-locale.js) s'ouvre aussi ici, tout de suite et même sans réseau.
 */
class MainActivity : ComponentActivity() {

    companion object {
        const val ACCUEIL = "https://sevanegu-pixel.github.io/origami/index.html"
        const val HOTE = "sevanegu-pixel.github.io"
        const val PATIENCE = 1_000L            // réseau qui ne répond pas en 1 s : la page vient du téléphone…
        const val FRAICHE = 3 * 86_400_000L    // … sauf si elle y est depuis plus de 3 jours : on laisse alors 5 s au réseau (SECOURS)
        const val SECOURS = 5_000L             // page toujours pas là 5 s après avoir été demandée : on essaie l'autre chemin
    }

    private lateinit var vue: WebView
    private lateinit var haut: View
    private lateinit var bas: View
    private var choix: ValueCallback<Array<Uri>>? = null
    private var photo: Uri? = null
    private var photoFichier: File? = null
    private var apresCamera: ((Boolean) -> Unit)? = null
    @Volatile private var etatCamera = ""
    @Volatile private var scannerOuvert = false
    private var fenetreReglages: AlertDialog? = null
    private var voile: View? = null
    private var direPanne: (() -> Unit)? = null
    private var enPanne = false
    private var zoneAttente: View? = null
    private val animations = mutableListOf<android.animation.Animator>()
    private val minuterie = Handler(Looper.getMainLooper())
    private val debut = SystemClock.elapsedRealtime()
    @Volatile private var scriptsPoses = false
    private var pageLa = false             // la page github.io est arrivée, avec ses scripts (coquille.js)
    private var depuisTelephone = false    // elle a été ouverte depuis le téléphone, sans rien demander au réseau
    private var secoursEssaye = false

    // Permission « appareil photo » d'Android, demandée la première fois qu'elle sert (scanner, photo d'un justificatif).
    private val permissionCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        val a = apresCamera
        apresCamera = null
        a?.invoke(ok)
        // Refus définitif (« Ne plus demander ») : Android ne repose plus la question, on propose d'ouvrir les réglages de l'appli.
        if (!ok && !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) proposerReglagesCamera()
    }

    private fun proposerReglagesCamera() {
        if (isFinishing || fenetreReglages?.isShowing == true) return
        fenetreReglages = AlertDialog.Builder(this)
            .setTitle("Caméra refusée")
            .setMessage("Android a refusé la caméra pour Compta. Pour scanner un justificatif, autorise-la dans les réglages de l'appli (Autorisations › Appareil photo), puis réessaie.")
            .setPositiveButton("Ouvrir les réglages") { _, _ ->
                try { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))) } catch (_: Exception) {}
            }
            .setNegativeButton("Plus tard", null)
            .show()
    }

    private fun cameraPermise(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    private fun avecCamera(suite: (Boolean) -> Unit) {
        if (cameraPermise()) { suite(true); return }
        apresCamera?.invoke(false)
        apresCamera = suite
        try { permissionCamera.launch(Manifest.permission.CAMERA) } catch (e: Exception) { apresCamera = null; suite(false) }
    }

    private val choisirFichier = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        var res: Array<Uri>? = null
        if (r.resultCode == Activity.RESULT_OK) {
            val d = r.data
            val clip = d?.clipData
            res = when {
                clip != null && clip.itemCount > 0 -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                d?.data != null -> arrayOf(d.data!!)
                photo != null && (photoFichier?.length() ?: 0L) > 0L -> arrayOf(photo!!)
                else -> null
            }
        }
        choix?.onReceiveValue(res)
        choix = null
        photo = null
        photoFichier = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val patience = if (System.currentTimeMillis() - pageLe() in 0..FRAICHE) PATIENCE else SECOURS
        val sonde = if (pageLe() > 0) FutureTask { reseauRepond(patience) }.also { Thread(it).start() } else null
        WindowCompat.setDecorFitsSystemWindows(window, false)

        // Une bande en haut (place de l'heure et de la batterie), la Compta, une bande en bas (place des boutons d'Android ou du clavier).
        val racine = LinearLayout(this)
        racine.orientation = LinearLayout.VERTICAL
        haut = View(this)
        bas = View(this)
        vue = WebView(this)
        racine.addView(haut, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
        racine.addView(vue, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        racine.addView(bas, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))

        // Écran de démarrage = celui de la Compta (logo Origami, « COMPTA », barre bleue qui glisse, « Chargement des données… »),
        // montré dès l'ouverture et retiré quand la Compta est là (pret) : un seul écran de chargement, sans écran noir.
        // Mêmes mesures que dans la Compta (en dp = px CSS), mêmes couleurs que la dernière fois (gardées par couleursChargement).
        val dp = resources.displayMetrics.density
        val reg = getSharedPreferences("demarrage", MODE_PRIVATE)
        val cFond = reg.getInt("fond", Color.rgb(22, 22, 22))
        val cLogo = reg.getInt("logo", Color.WHITE)
        val cDoux = reg.getInt("doux", Color.rgb(163, 163, 163))
        val cLigne = reg.getInt("ligne", Color.rgb(53, 53, 53))
        val cAccent = reg.getInt("accent", Color.rgb(74, 176, 255))
        mettreCouleurs(cFond, cFond)
        val attente = FrameLayout(this)
        attente.setBackgroundColor(cFond)
        attente.isClickable = true
        val zone = FrameLayout(this)   // la place de la page : entre la bande du haut et celle du bas
        zoneAttente = zone
        attente.addView(zone, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val colonne = LinearLayout(this)
        colonne.orientation = LinearLayout.VERTICAL
        colonne.gravity = Gravity.CENTER_HORIZONTAL
        colonne.setPadding((16 * dp).toInt(), 0, (16 * dp).toInt(), 0)
        zone.addView(colonne, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
        val bloc = LinearLayout(this)
        bloc.orientation = LinearLayout.VERTICAL
        val logo = ImageView(this)
        logo.setImageResource(R.drawable.logo_origami)
        logo.scaleType = ImageView.ScaleType.FIT_XY
        logo.setColorFilter(cLogo, android.graphics.PorterDuff.Mode.SRC_IN)
        bloc.addView(logo, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
        val nom = TextView(this)
        nom.text = "COMPTA"
        nom.setTextColor(cDoux)
        nom.setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP, 15f)
        nom.letterSpacing = 4f / 15f
        nom.includeFontPadding = false
        nom.gravity = Gravity.CENTER_VERTICAL
        nom.maxLines = 1
        bloc.addView(nom, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.round(19.5f * dp)).also { it.topMargin = Math.round(4 * dp) })
        colonne.addView(bloc, LinearLayout.LayoutParams((300 * dp).toInt(), ViewGroup.LayoutParams.WRAP_CONTENT))
        // Largeur du bloc comme dans la Compta : min(380, 80 % de la largeur), ou 72 % sur une largeur de 400 au plus.
        fun largeurBloc(px: Int) {
            val large = px / dp
            val w = minOf(380f, large * (if (large <= 400f) 0.72f else 0.8f))
            if (bloc.layoutParams.width == (w * dp).toInt()) return
            bloc.layoutParams = bloc.layoutParams.also { it.width = (w * dp).toInt() }
            logo.layoutParams = (logo.layoutParams as LinearLayout.LayoutParams).also { it.height = (w * 121f / 520f * dp).toInt() }
            nom.setPadding(Math.round((w * 0.0973f - 2f) * dp), 0, 0, 0)   // - 2 : Android met la moitié de l'espacement avant la 1re lettre
        }
        largeurBloc(resources.displayMetrics.widthPixels)
        zone.addOnLayoutChangeListener { v, l, _, r, _, _, _, _, _ ->
            val w = r - l - v.paddingLeft - v.paddingRight
            if (w > 0) v.post { largeurBloc(w) }
        }
        val piste = FrameLayout(this)
        piste.background = android.graphics.drawable.GradientDrawable().also { it.setColor(cLigne); it.cornerRadius = 3 * dp }
        piste.clipToOutline = true
        val trait = View(this)
        trait.setBackgroundColor(cAccent)
        piste.addView(trait, FrameLayout.LayoutParams(Math.round(56 * dp), ViewGroup.LayoutParams.MATCH_PARENT))
        colonne.addView(piste, LinearLayout.LayoutParams(Math.round(140 * dp), Math.round(3 * dp)).also { it.topMargin = Math.round(18 * dp) })
        val mot = TextView(this)
        mot.text = "Chargement des données…"
        mot.setTextColor(cDoux)
        mot.setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP, 13f)
        mot.includeFontPadding = false
        colonne.addView(mot, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).also { it.topMargin = Math.round(12 * dp) })
        // La barre glisse (1,1 s) et le logo « respire » (1,6 s), comme dans la Compta.
        // Animations coupées dans Android : tout reste immobile, comme la Compta le fait aussi dans ce cas.
        if (Build.VERSION.SDK_INT < 26 || android.animation.ValueAnimator.areAnimatorsEnabled()) {
            animations.add(android.animation.ObjectAnimator.ofFloat(trait, "translationX", -56 * dp, 145.6f * dp).also {
            it.duration = 1100; it.repeatCount = android.animation.ValueAnimator.INFINITE
            it.interpolator = android.view.animation.AccelerateDecelerateInterpolator(); it.start()
        })
        animations.add(android.animation.ObjectAnimator.ofPropertyValuesHolder(bloc,
            android.animation.PropertyValuesHolder.ofFloat("scaleX", 1f, 1.05f),
            android.animation.PropertyValuesHolder.ofFloat("scaleY", 1f, 1.05f)).also {
            it.duration = 800; it.repeatCount = android.animation.ValueAnimator.INFINITE
            it.repeatMode = android.animation.ValueAnimator.REVERSE
            it.interpolator = android.view.animation.AccelerateDecelerateInterpolator(); it.start()
        })
        }
        val cadre = FrameLayout(this)
        cadre.addView(racine, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        // Version d'essai seulement : « sans_voile » montre ce que la page affiche elle-même pendant le chargement.
        val essai = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        if (!(essai && intent.getBooleanExtra("sans_voile", false))) {
            cadre.addView(attente, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            voile = attente
        }
        minuterie.postDelayed({ if (!enPanne) cacherVoile() }, 30_000)   // au pire, la page se montre telle qu'elle est
        // Rien n'a pu s'ouvrir (pas de réseau, et la Compta n'est pas encore gardée) : le dire ici, au lieu d'une page d'erreur illisible.
        direPanne = {
            animations.forEach { it.cancel() }
            animations.clear()
            bloc.scaleX = 1f
            bloc.scaleY = 1f
            piste.visibility = View.INVISIBLE
            mot.gravity = Gravity.CENTER_HORIZONTAL
            mot.text = "Pas de connexion à internet.\nTouche l'écran pour réessayer."
            attente.setOnClickListener { recreate() }
        }
        setContentView(cadre)
        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true)   // version d'essai seulement

        ViewCompat.setOnApplyWindowInsetsListener(racine) { v, insets ->
            val b = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
            )
            v.setPadding(b.left, 0, b.right, 0)
            haut.layoutParams = (haut.layoutParams as LinearLayout.LayoutParams).also { it.height = b.top }
            bas.layoutParams = (bas.layoutParams as LinearLayout.LayoutParams).also { it.height = b.bottom }
            zoneAttente?.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val s = vue.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.setSupportMultipleWindows(true)
        s.javaScriptCanOpenWindowsAutomatically = true
        s.userAgentString = s.userAgentString + " ComptaAndroid/" + BuildConfigNumero.texte(this)

        vue.addJavascriptInterface(Pont(), "ComptaTel")
        poserScripts()

        vue.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                val web = u.scheme == "https" || u.scheme == "http"
                if (request.isForMainFrame) {
                    if (web && u.host == HOTE && (u.path ?: "").startsWith("/origami/")) return false
                    ouvrirAilleurs(u)
                    return true
                }
                if (web || u.scheme == "about" || u.scheme == "blob") return false   // about: = le cadre de la Compta gardée
                ouvrirAilleurs(u)   // tel:, sms:, mailto:… dans un cadre
                return true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                if (request.isForMainFrame && depuisTelephone && !secoursEssaye) { autreChemin(); return }   // elle n'est plus sur le téléphone
                // Pas de réseau : le dire au lieu d'attendre (la page, ou la Compta demandée à Google).
                if (request.isForMainFrame || (request.method == "GET" && request.url.host == "script.google.com")) pasDeConnexion()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                recreate()   // la page a planté (mémoire) : on la rouvre au lieu de fermer l'appli
                return true
            }
        }

        // Téléchargement d'une adresse web (pas une adresse blob:, que cadre.js confie à l'appli) : ouvert dans l'appli qui convient.
        vue.setDownloadListener { url, _, _, _, _ ->
            val u = Uri.parse(url)
            if (u.scheme == "https" || u.scheme == "http") ouvrirAilleurs(u)
        }

        vue.webChromeClient = object : WebChromeClient() {
            // Fenêtre nouvelle (PDF, Drive, Gmail, WhatsApp, téléphone…) : ouverte dans l'appli qui convient.
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                val temp = WebView(this@MainActivity)
                var fait = false
                fun traiter(url: String?): Boolean {
                    if (fait || url == null || url == "about:blank" || url.isEmpty()) return false
                    fait = true
                    val u = Uri.parse(url)
                    if ((u.scheme == "https") && u.host == HOTE && (u.path ?: "").startsWith("/origami/")) vue.loadUrl(url)
                    else ouvrirAilleurs(u)
                    temp.post { temp.stopLoading(); temp.destroy() }
                    return true
                }
                temp.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean = traiter(r.url.toString()) || true
                    override fun onPageStarted(v: WebView, url: String?, favicon: android.graphics.Bitmap?) { traiter(url) }
                }
                val transport = resultMsg.obj as WebView.WebViewTransport
                transport.webView = temp
                resultMsg.sendToTarget()
                return true
            }

            // Justificatif : photo ou fichier du téléphone.
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                choix?.onReceiveValue(null)
                choix = cb
                val types = params.acceptTypes.joinToString(",")
                val image = types.isBlank() || types.contains("image")
                // L'appareil photo n'est proposé qu'avec la permission d'Android (demandée une fois) ; sinon fichiers et galerie.
                if (image && !cameraPermise()) { avecCamera { ok -> lancerChoix(params, ok) }; return true }
                return lancerChoix(params, image)
            }

            // Scanner de la Compta (caméra en direct dans la page) : permis seulement aux cadres Google de la Compta.
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    // Android donne parfois l'origine de la page principale (github.io) et non celle du cadre de la Compta :
                    // les deux sont acceptées. Seule la caméra est accordée, et la page principale ne peut être que github.io/origami.
                    // 30.11 : l'origine peut aussi être « null » (cadre isolé de Google). La page principale ne peut être que
                    // github.io/origami (shouldOverrideUrlLoading) : la caméra est accordée à ce qu'elle contient, et rien d'autre (pas le micro).
                    Log.i("ComptaCamera", "demande de '" + (request.origin?.toString() ?: "") + "' : " + request.resources.joinToString())
                    if (!request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { request.deny(); return@runOnUiThread }
                    avecCamera { ok -> if (ok) request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else request.deny() }
                }
            }
        }

        // Bouton retour d'Android : la Compta revient à l'écran d'avant (ou ferme la fenêtre ouverte) ; si un formulaire est
        // modifié, elle pose la question avant. À l'écran de départ, l'appli passe en arrière-plan sans se fermer.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // Scanner ouvert dans la page principale : retour = « Échap » du scanner (fermer une question, revenir aux pages, annuler).
                if (scannerOuvert) { vue.evaluateJavascript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))", null); return }
                if (vue.canGoBack()) vue.goBack() else moveTaskToBack(true)
            }
        })

        ouvrirAccueil(sonde, patience)
    }

    /**
     * La page se garde elle-même sur le téléphone (son « service worker », sw.js), mais ne s'en sert que quand le réseau dit non :
     * avec un réseau très lent ou qui ne répond pas (train, sous-sol), elle attendrait des minutes. L'appli regarde donc d'abord
     * si le réseau répond tout de suite, pendant qu'elle se prépare. Oui : la page vient du réseau, toujours à jour. Non : elle
     * vient du téléphone. (La Compta elle-même et ses chiffres sont gardés par accueil/compta-locale.js.)
     */
    private fun ouvrirAccueil(sonde: FutureTask<Boolean>?, patience: Long) {
        if (sonde == null) { charger(false); return }   // rien de gardé (première ouverture)
        val reste = maxOf(1L, patience - (SystemClock.elapsedRealtime() - debut))
        Thread {
            val repond = try { sonde.get(reste, TimeUnit.MILLISECONDS) } catch (e: Exception) { false }
            minuterie.post { if (!isDestroyed) charger(!repond) }
        }.start()
    }

    /** Date de la dernière ouverture par le réseau dont tout ce qu'il faut est gardé sur le téléphone ; 0 : rien de gardé. */
    private fun pageLe(): Long = getSharedPreferences("demarrage", MODE_PRIVATE).getLong("page_le", 0L)

    private fun reseauRepond(patience: Long): Boolean = try {
        val c = URL(ACCUEIL).openConnection() as HttpURLConnection
        c.requestMethod = "HEAD"
        c.connectTimeout = patience.toInt()
        c.readTimeout = patience.toInt()
        try { c.responseCode == 200 } finally { c.disconnect() }
    } catch (e: Exception) { false }

    private fun charger(telephone: Boolean) {
        Log.i("Compta", (if (telephone) "le réseau ne répond pas : page du téléphone" else "page du réseau") + " demandée après " + (SystemClock.elapsedRealtime() - debut) + " ms")
        depuisTelephone = telephone
        reseauPourLaPage(!telephone)
        vue.loadUrl(ACCUEIL)
        if (!secoursEssaye && pageLe() > 0) minuterie.postDelayed({ if (!pageLa) autreChemin() }, SECOURS)
    }

    private fun autreChemin() {
        if (secoursEssaye) return
        secoursEssaye = true
        vue.stopLoading()
        charger(!depuisTelephone)
    }

    /** non : ce que la page demande (elle-même, ses scripts) n'est cherché que sur le téléphone. */
    private fun reseauPourLaPage(oui: Boolean) {
        ServiceWorkerController.getInstance().serviceWorkerWebSettings.cacheMode = if (oui) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_CACHE_ONLY
    }

    private fun lancerChoix(params: WebChromeClient.FileChooserParams, image: Boolean): Boolean {
                return try {
                    val chooser = Intent.createChooser(params.createIntent(), "Photo ou fichier")
                    if (image && cameraPermise()) {
                        // Prendre la photo du justificatif tout de suite, comme dans Chrome.
                        try {
                            val dossier = File(cacheDir, "photos").apply { mkdirs() }
                            dossier.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 86400000L) it.delete() }
                            val f = File(dossier, "justificatif-" + System.currentTimeMillis() + ".jpg")
                            val u = FileProvider.getUriForFile(this@MainActivity, "$packageName.photos", f)
                            val cam = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                            cam.putExtra(MediaStore.EXTRA_OUTPUT, u)
                            cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            cam.clipData = ClipData.newRawUri("photo", u)
                            if (cam.resolveActivity(packageManager) != null) {
                                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cam))
                                photo = u
                                photoFichier = f
                            }
                        } catch (e: Exception) { photo = null; photoFichier = null }
                    }
                    choisirFichier.launch(chooser)
                    true
                } catch (e: Exception) {
                    choix?.onReceiveValue(null)
                    choix = null
                    false
                }
    }


    /** Un fichier qui arrive de la page par morceaux (cadre.js) : écrit au fur et à mesure, montré seulement une fois entier. */
    private class Arrivee(val nom: String, val genre: String, val taille: Long, val uri: Uri, val sortie: OutputStream, val fichier: File?) {
        var recu = 0L
    }

    private val arrivees = ConcurrentHashMap<String, Arrivee>()

    /** Android 10+ : dossier « Téléchargements » du téléphone. Avant : dossier Téléchargements propre à l'appli. */
    private fun ouvrirTelechargement(nom: String, genre: String, taille: Long): Arrivee? {
        if (Build.VERSION.SDK_INT >= 29) {
            val v = ContentValues()
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom)
            v.put(MediaStore.MediaColumns.MIME_TYPE, genre)
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            v.put(MediaStore.MediaColumns.IS_PENDING, 1)
            val u = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: return null
            val sortie = try { contentResolver.openOutputStream(u) } catch (e: Exception) { null }
            if (sortie == null) { contentResolver.delete(u, null, null); return null }
            return Arrivee(nom, genre, taille, u, sortie, null)
        }
        val dossier = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: File(filesDir, "telechargements"), "").apply { mkdirs() }
        val f = File(dossier, nom)
        return Arrivee(nom, genre, taille, FileProvider.getUriForFile(this, "$packageName.photos", f), f.outputStream(), f)
    }

    private fun terminer(a: Arrivee): Boolean = try {
        a.sortie.close()
        if (a.recu != a.taille) throw IOException("reçu ${a.recu} sur ${a.taille}")
        if (a.fichier == null) contentResolver.update(a.uri, ContentValues().also { it.put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        true
    } catch (e: Exception) { effacer(a); false }

    private fun effacer(a: Arrivee) {
        try { a.sortie.close() } catch (_: Exception) {}
        try { if (a.fichier != null) a.fichier.delete() else contentResolver.delete(a.uri, null, null) } catch (_: Exception) {}
    }

    private fun dire(texte: String) { runOnUiThread { Toast.makeText(this, texte, Toast.LENGTH_LONG).show() } }

    private fun poserScripts() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        try {
            fun lire(nom: String) = assets.open(nom).bufferedReader().use { it.readText() }
            val cadre = lire("cadre.js")
            val camera = lire("camera.js")
            // La Compta gardée vit dans un cadre fermé, sans adresse : coquille.js y met cadre.js lui-même.
            val coquille = lire("coquille.js").replace("\"__CADRE__\"", JSONObject.quote(cadre))
            WebViewCompat.addDocumentStartJavaScript(vue, camera, setOf("https://*.googleusercontent.com", "https://$HOTE"))
            WebViewCompat.addDocumentStartJavaScript(vue, cadre, setOf("https://*.googleusercontent.com"))
            WebViewCompat.addDocumentStartJavaScript(vue, coquille, setOf("https://$HOTE"))
            scriptsPoses = true
        } catch (e: Exception) {
            // sans ces retouches, la Compta marche quand même (servie par Google à chaque ouverture)
        }
    }

    private fun ouvrirAilleurs(u: Uri) {
        val i = when (u.scheme) {
            "tel" -> Intent(Intent.ACTION_DIAL, u)
            "mailto", "sms", "smsto" -> Intent(Intent.ACTION_SENDTO, u)
            "intent" -> try { Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME) } catch (e: Exception) { null }
            "http", "https" -> Intent(Intent.ACTION_VIEW, u)
            else -> Intent(Intent.ACTION_VIEW, u)
        } ?: return
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { startActivity(i) } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, "Aucune appli du téléphone ne sait ouvrir ce lien.", Toast.LENGTH_LONG).show()
        }
    }

    private fun mettreCouleurs(h: Int, b: Int) {
        haut.setBackgroundColor(h)
        bas.setBackgroundColor(b)
        window.decorView.setBackgroundColor(h)
        val c = WindowInsetsControllerCompat(window, window.decorView)
        c.isAppearanceLightStatusBars = clair(h)
        c.isAppearanceLightNavigationBars = clair(b)
    }

    private fun clair(c: Int): Boolean =
        (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) > 150

    private fun lireCouleur(t: String): Int? {
        val m = Regex("""rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)""").find(t) ?: return null
        val (r, g, bl) = m.destructured
        return Color.rgb(r.toInt().coerceIn(0, 255), g.toInt().coerceIn(0, 255), bl.toInt().coerceIn(0, 255))
    }

    /** Appelé par cadre.js : couleurs de la barre du haut et de celle du bas de la Compta (selon l'apparence choisie). */
    inner class Pont {
        @JavascriptInterface
        fun couleurs(h: String, b: String) {
            val ch = lireCouleur(h) ?: return
            val cb = lireCouleur(b) ?: ch
            runOnUiThread { mettreCouleurs(ch, cb) }
        }

        /**
         * La page demande si l'appli sait ouvrir la Compta gardée sur le téléphone (accueil/compta-locale.js). Oui, si ses retouches
         * sont posées : sans elles, ce cadre n'aurait ni téléchargement, ni Boîte mail, ni scanner.
         */
        @JavascriptInterface
        fun comptaLocale(): Boolean = scriptsPoses

        /** La page est arrivée, avec ses scripts (coquille.js). */
        @JavascriptInterface
        fun pageChargee() {
            runOnUiThread {
                if (pageLa) return@runOnUiThread
                pageLa = true
                Log.i("Compta", "page chargée après " + (SystemClock.elapsedRealtime() - debut) + " ms" + (if (depuisTelephone) ", depuis le téléphone" else ""))
                if (depuisTelephone) minuterie.postDelayed({ reseauPourLaPage(true) }, 5_000)   // le temps qu'elle passe à une autre Compta (accueil/)
            }
        }

        /** Tout ce qu'il faut à la page pour s'ouvrir sans réseau est sur le téléphone (coquille.js). */
        @JavascriptInterface
        fun pageGardee() {
            runOnUiThread { if (!depuisTelephone || pageLe() == 0L) getSharedPreferences("demarrage", MODE_PRIVATE).edit().putLong("page_le", System.currentTimeMillis()).apply() }
        }

        /**
         * Fichier fabriqué par la Compta (PDF, pièce, ZIP ; cadre.js), enregistré dans Téléchargements : début, morceaux, fin.
         * Rend le numéro du fichier, ou « » s'il ne peut pas être enregistré (la personne en est avertie).
         */
        @JavascriptInterface
        fun fichierDebut(nom: String, type: String, taille: Double): String {
            val propre = nom.replace(Regex("""[\\/:*?"<>|\u0000-\u001f]"""), "_").trim().take(120).ifEmpty { "document.pdf" }
            val genre = if (Regex("""^[a-z]+/[a-z0-9.+-]+$""").matches(type)) type else "application/octet-stream"
            val octets = taille.toLong()
            val libre = try { Environment.getExternalStorageDirectory().usableSpace } catch (e: Exception) { Long.MAX_VALUE }
            if (octets > 0 && libre in 1 until octets) { dire("Pas assez de place sur le téléphone pour « $propre »."); return "" }
            val a = if (octets > 0) try { ouvrirTelechargement(propre, genre, octets) } catch (e: Exception) { null } else null
            if (a == null) { dire("Le fichier n'a pas pu être enregistré."); return "" }
            val id = UUID.randomUUID().toString()
            arrivees[id] = a
            return id
        }

        @JavascriptInterface
        fun fichierMorceau(id: String, b64: String): Boolean {
            val a = arrivees[id] ?: return false
            return try {
                val octets = Base64.decode(b64, Base64.DEFAULT)
                if (octets.isEmpty() || a.recu + octets.size > a.taille) throw IOException("morceau inattendu")
                a.sortie.write(octets)
                a.recu += octets.size
                true
            } catch (e: Exception) { fichierAnnuler(id); false }
        }

        @JavascriptInterface
        fun fichierAnnuler(id: String) {
            arrivees.remove(id)?.let { effacer(it); dire("« ${it.nom} » n'a pas pu être enregistré.") }
        }

        @JavascriptInterface
        fun fichierFin(id: String) {
            val a = arrivees.remove(id) ?: return
            if (!terminer(a)) { dire("« ${a.nom} » n'a pas pu être enregistré."); return }
            dire("« ${a.nom} » est dans Téléchargements.")
            if (a.genre == "application/zip") return   // « Tout télécharger » : il arrive pendant qu'on travaille, parfois en plusieurs fichiers
            runOnUiThread {
                val voir = Intent(Intent.ACTION_VIEW).setDataAndType(a.uri, a.genre)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                try { startActivity(Intent.createChooser(voir, a.nom).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) {}
            }
        }

        /** La Compta est là (cadre.js) : l'écran d'attente s'efface. */
        @JavascriptInterface
        fun pret() { runOnUiThread { quandDessinee { cacherVoile() } } }

        /** Couleurs de l'écran de chargement de la Compta (cadre.js), gardées pour le prochain démarrage. */
        @JavascriptInterface
        fun couleursChargement(fond: String, logo: String, doux: String, ligne: String, accent: String) {
            val e = getSharedPreferences("demarrage", MODE_PRIVATE).edit()
            lireCouleur(fond)?.let { e.putInt("fond", it) }
            lireCouleur(logo)?.let { e.putInt("logo", it) }
            lireCouleur(doux)?.let { e.putInt("doux", it) }
            lireCouleur(ligne)?.let { e.putInt("ligne", it) }
            lireCouleur(accent)?.let { e.putInt("accent", it) }
            e.apply()
        }

        /** Caméra du scanner (cadre.js) : la permission d'Android est demandée avant que la page ouvre la caméra. */
        @JavascriptInterface
        fun cameraPermise(): Boolean = this@MainActivity.cameraPermise()

        @JavascriptInterface
        fun demanderCamera() {
            etatCamera = "attente"
            runOnUiThread { avecCamera { ok -> etatCamera = if (ok) "oui" else "non" } }
        }

        @JavascriptInterface
        fun etatCamera(): String = etatCamera

        /** Le scanner est ouvert dans la page principale (coquille.js) : le bouton retour d'Android lui revient. */
        @JavascriptInterface
        fun scannerOuvert(ouvert: Boolean) { scannerOuvert = ouvert }

        @JavascriptInterface
        fun avis(texte: String) { runOnUiThread { Toast.makeText(this@MainActivity, texte.take(200), Toast.LENGTH_LONG).show() } }

        /** La page n'a pas pu ouvrir la caméra : si c'est la permission d'Android, un bouton mène tout droit aux réglages de l'appli. */
        @JavascriptInterface
        fun cameraRefusee(detail: String) {
            Log.i("ComptaCamera", "refus dans la page : " + detail.take(200))
            runOnUiThread { if (!this@MainActivity.cameraPermise()) proposerReglagesCamera() }
        }

        /** L'appli Boîte mail Android est-elle installée (elle reçoit les adresses boitemail://) ? */
        @JavascriptInterface
        fun boiteInstallee(): Boolean = try {
            packageManager.queryIntentActivities(Intent(Intent.ACTION_VIEW, Uri.parse("boitemail://ouvrir")), 0).isNotEmpty()
        } catch (e: Exception) { false }

        /** « Ouvrir dans Boîte mail » : seulement un brouillon (boitemail://brouillon?…), rien d'autre. */
        @JavascriptInterface
        fun ouvrirBoite(url: String): Boolean {
            if (url.length > 2000 || !Regex("""^boitemail://brouillon\?(boite=[A-Za-z0-9._%+-]{3,400}&)?conversation=[A-Za-z0-9_-]{6,40}&fenetre=seule$""").matches(url)) return false
            if (!boiteInstallee()) return false
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runOnUiThread {
                try { startActivity(i) } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "La Boîte mail ne s'est pas ouverte.", Toast.LENGTH_LONG).show()
                }
            }
            return true
        }
    }

    /** Laisse à la WebView le temps de dessiner la page telle qu'elle est maintenant (sinon un éclair noir, vu sur le téléphone virtuel). */
    private fun quandDessinee(suite: () -> Unit) {
        if (voile == null) return
        val depuis = SystemClock.elapsedRealtime()
        vue.postVisualStateCallback(0L, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) {
                if (voile != null) Log.i("Compta", "page dessinée en " + (SystemClock.elapsedRealtime() - depuis) + " ms")
                vue.postOnAnimation { vue.postOnAnimation { suite() } }
            }
        })
        minuterie.postDelayed({ suite() }, 3_000)   // au cas où elle ne le dirait pas
    }

    private fun pasDeConnexion() {
        if (voile == null || enPanne) return
        enPanne = true
        Log.i("Compta", "pas de connexion, dit après " + (SystemClock.elapsedRealtime() - debut) + " ms")
        direPanne?.invoke()
    }

    private fun cacherVoile() {
        val v = voile ?: return
        voile = null
        Log.i("Compta", "écran d'attente retiré après " + (SystemClock.elapsedRealtime() - debut) + " ms")
        v.animate().alpha(0f).setDuration(200).withEndAction { v.visibility = View.GONE; animations.forEach { it.cancel() }; animations.clear() }.start()
    }

    override fun onDestroy() {
        minuterie.removeCallbacksAndMessages(null)
        arrivees.keys.toList().forEach { id -> arrivees.remove(id)?.let { effacer(it) } }
        animations.forEach { it.cancel() }
        try { vue.destroy() } catch (e: Exception) {}
        super.onDestroy()
    }
}

object BuildConfigNumero {
    fun texte(a: ComponentActivity): String = try {
        a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: "?"
    } catch (e: Exception) { "?" }
}
