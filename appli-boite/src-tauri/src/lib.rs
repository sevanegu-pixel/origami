// Appli Boîte mail : une fenêtre qui affiche la coquille locale (www/index.html).
// Chaque compte relié est une boîte à part (son moteur chez Google). Liens « boitemail://relier?c=… » : ajout d'un compte.
// Fichiers téléchargés (pièces jointes) : la coquille confie les octets à « enregistrer_fichier », qui les écrit dans le dossier
// choisi dans les Réglages (par défaut « Téléchargements ») ou à l'endroit choisi dans la fenêtre « Enregistrer sous ».
use base64::Engine;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Manager;

mod pont;

/// Chemins écrits pendant cette séance : seuls ceux-là peuvent être montrés dans le Finder ou ouverts.
#[derive(Default)]
struct Enregistres(Mutex<Vec<String>>);

/// Nom de fichier sans rien qui puisse le faire sortir de son dossier.
fn nom_sur(nom: &str) -> String {
    let propre: String = nom
        .chars()
        .map(|c| if c == '/' || c == '\\' || c == ':' || c.is_control() { '-' } else { c })
        .collect();
    let propre = propre.trim().trim_start_matches('.').trim().to_string();
    if propre.is_empty() { "fichier".to_string() } else { propre.chars().take(180).collect() }
}

/// « Dossier.pdf » déjà là : « Dossier (2).pdf », « Dossier (3).pdf »…
fn chemin_libre(dossier: &Path, nom: &str) -> PathBuf {
    let premier = dossier.join(nom);
    if !premier.exists() {
        return premier;
    }
    let p = Path::new(nom);
    let base = p.file_stem().and_then(|s| s.to_str()).unwrap_or("fichier").to_string();
    let ext = p.extension().and_then(|s| s.to_str()).map(|e| format!(".{}", e)).unwrap_or_default();
    for n in 2..1000 {
        let essai = dossier.join(format!("{} ({}){}", base, n, ext));
        if !essai.exists() {
            return essai;
        }
    }
    premier
}

#[tauri::command]
fn dossier_telechargements(app: tauri::AppHandle) -> Result<String, String> {
    app.path().download_dir().map(|p| p.to_string_lossy().to_string()).map_err(|e| e.to_string())
}

/// Écrit un fichier téléchargé. `chemin` (choisi dans « Enregistrer sous ») l'emporte ; sinon `dossier` ; sinon « Téléchargements ».
#[tauri::command]
fn enregistrer_fichier(
    app: tauri::AppHandle,
    etat: tauri::State<'_, Enregistres>,
    nom: String,
    base64: String,
    dossier: Option<String>,
    chemin: Option<String>,
) -> Result<String, String> {
    let octets = base64::engine::general_purpose::STANDARD
        .decode(base64.as_bytes())
        .map_err(|_| "fichier illisible".to_string())?;
    let cible = match chemin.filter(|c| !c.trim().is_empty()) {
        Some(c) => PathBuf::from(c),
        None => {
            let d = match dossier.filter(|d| !d.trim().is_empty()) {
                Some(d) if Path::new(&d).is_dir() => PathBuf::from(d),
                _ => app.path().download_dir().map_err(|e| e.to_string())?,
            };
            chemin_libre(&d, &nom_sur(&nom))
        }
    };
    if !cible.is_absolute() {
        return Err("emplacement invalide".to_string());
    }
    std::fs::write(&cible, &octets).map_err(|e| e.to_string())?;
    let texte = cible.to_string_lossy().to_string();
    if let Ok(mut l) = etat.0.lock() {
        l.push(texte.clone());
        if l.len() > 200 {
            l.remove(0);
        }
    }
    Ok(texte)
}

fn connu(etat: &tauri::State<'_, Enregistres>, chemin: &str) -> bool {
    etat.0.lock().map(|l| l.iter().any(|x| x == chemin)).unwrap_or(false)
}

/// Montre dans le Finder un fichier que l'appli vient d'enregistrer.
#[tauri::command]
fn montrer_fichier(etat: tauri::State<'_, Enregistres>, chemin: String) -> Result<(), String> {
    if !connu(&etat, &chemin) {
        return Err("fichier inconnu".to_string());
    }
    std::process::Command::new("open").arg("-R").arg(&chemin).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Ouvre (avec l'appli habituelle du Mac) un fichier que l'appli vient d'enregistrer.
#[tauri::command]
fn ouvrir_fichier(etat: tauri::State<'_, Enregistres>, chemin: String) -> Result<(), String> {
    if !connu(&etat, &chemin) {
        return Err("fichier inconnu".to_string());
    }
    std::process::Command::new("open").arg(&chemin).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/* ---------- Écran de chaque boîte gardé sur ce Mac (version 22) ----------
   La coquille confie l'écran d'un compte (page HTML venue de son moteur) ; il est servi à l'adresse boite://<compte>/,
   une origine par compte (chacun garde sa propre mémoire), sans passer par Google à l'ouverture. */
fn compte_sur(c: &str) -> bool {
    !c.is_empty() && c.len() <= 40 && c.chars().all(|x| x.is_ascii_lowercase() || x.is_ascii_digit())
}

fn dossier_ecrans<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join("ecrans");
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

#[tauri::command]
fn ecran_garder(app: tauri::AppHandle, compte: String, html: String) -> Result<(), String> {
    if !compte_sur(&compte) || html.len() > 30_000_000 {
        return Err("écran refusé".to_string());
    }
    let d = dossier_ecrans(&app)?;
    let provisoire = d.join(format!("{}.tmp", compte));
    std::fs::write(&provisoire, html.as_bytes()).map_err(|e| e.to_string())?;
    std::fs::rename(&provisoire, d.join(format!("{}.html", compte))).map_err(|e| e.to_string())
}

/// « Imprimer » un mail (24.11) : la page à imprimer est gardée comme un écran (« impression »), ouverte dans une petite fenêtre
/// de l'appli, puis la fenêtre d'impression du Mac s'ouvre dès que la page est chargée.
#[tauri::command]
async fn imprimer(app: tauri::AppHandle, html: String, titre: String) -> Result<(), String> {
    if html.len() > 30_000_000 {
        return Err("mail trop lourd pour l'impression".to_string());
    }
    let d = dossier_ecrans(&app)?;
    std::fs::write(d.join("impression.html"), html.as_bytes()).map_err(|e| e.to_string())?;
    let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|x| x.as_millis()).unwrap_or(0);
    let url = tauri::Url::parse("boite://impression/index.html").map_err(|e| e.to_string())?;
    let titre: String = titre.chars().take(120).collect();
    tauri::WebviewWindowBuilder::new(&app, format!("impression-{}", ms), tauri::WebviewUrl::CustomProtocol(url))
        .title(if titre.is_empty() { "Imprimer".to_string() } else { titre })
        .inner_size(820.0, 900.0)
        .on_page_load(|w, p| {
            if matches!(p.event(), tauri::webview::PageLoadEvent::Finished) {
                let _ = w.print();
            }
        })
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn ecran_oublier(app: tauri::AppHandle, compte: String) -> Result<(), String> {
    if !compte_sur(&compte) {
        return Err("compte inconnu".to_string());
    }
    let d = dossier_ecrans(&app)?;
    let _ = std::fs::remove_file(d.join(format!("{}.html", compte)));
    Ok(())
}

// Fenêtre privée (27.11) : la copie du modèle s'ouvrait sur le compte Google déjà connecté dans le navigateur
// (« authuser » ne suffit pas, vu chez Sévane). Dans une fenêtre privée, seul le compte voulu est connecté.
// Seulement les pages Google utiles. Rend le nom du navigateur ouvert. Safari ne sait pas le faire par commande.
const NAVIGATEURS_PRIVES: [(&str, &str, &str); 4] = [
    ("Google Chrome", "Google Chrome.app", "--incognito"),
    ("Brave", "Brave Browser.app", "--incognito"),
    ("Microsoft Edge", "Microsoft Edge.app", "--inprivate"),
    ("Firefox", "Firefox.app", "--private-window"),
];

#[tauri::command]
fn fenetre_privee(url: String) -> Result<String, String> {
    let permis = ["https://accounts.google.com/", "https://docs.google.com/", "https://script.google.com/"];
    if !permis.iter().any(|d| url.starts_with(d)) || url.len() > 900 || url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"' || c == '\'' || c == '\\') {
        return Err("Adresse refusée.".into());
    }
    let mut dossiers = vec![std::path::PathBuf::from("/Applications")];
    if let Some(m) = std::env::var_os("HOME") {
        dossiers.push(std::path::PathBuf::from(m).join("Applications"));
    }
    for (nom, dossier, drapeau) in NAVIGATEURS_PRIVES.iter() {
        for d in dossiers.iter() {
            let chemin = d.join(dossier);
            if !chemin.exists() {
                continue;
            }
            let ok = std::process::Command::new("/usr/bin/open")
                .arg("-na").arg(&chemin).arg("--args").arg(drapeau).arg(&url)
                .status().map(|s| s.success()).unwrap_or(false);
            if ok {
                return Ok(nom.to_string());
            }
        }
    }
    Err("aucun-navigateur".into())
}

// ---------- « Continuer avec Google » dans la fenêtre de l'appli (30.11.2026, Sévane) : voir pont.rs ----------
// La page Origami « boite-google » s'ouvre dans une fenêtre de l'appli (étiquette « google ») ; Google refuse sa connexion dans une
// appli : seule cette connexion passe par le navigateur du Mac, puis revient ici par la passerelle locale, et tout le reste
// (installation, autorisation, liaison) se fait sous les yeux, dans la fenêtre.
#[derive(serde::Serialize)]
struct Pont {
    port: u16,
    secret: String,
    id: String,
}

#[derive(serde::Serialize, Clone)]
struct PontJeton {
    pour: String,
    jeton: String,
    duree: u64,
    drive: bool,
}

#[tauri::command]
fn pont_google(app: tauri::AppHandle) -> Result<Pont, String> {
    use tauri::Emitter;
    let id = pont::hasard(8)?;
    let (a2, i2) = (app.clone(), id.clone());
    let (port, secret) = pont::ouvrir(move |r| {
        let _ = a2.emit("origami-pont", PontJeton { pour: i2.clone(), jeton: r.jeton, duree: r.duree, drive: r.drive });
        if let Some(w) = a2.get_webview_window("google").or_else(|| a2.get_webview_window("main")) {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    })?;
    Ok(Pont { port, secret, id })
}

#[tauri::command]
fn pont_annuler() {
    pont::fermer();
}

fn reponse(code: u16, sorte: &str, corps: Vec<u8>) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(code)
        .header("Content-Type", sorte)
        .header("Cache-Control", "no-store")
        .body(corps)
        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

// ---------- Nouveaux mails plus vite (25.12.2026, Sévane : « ça met beaucoup de temps », « jamais reçu de notification ») ----------
// Le Mac freine les minuteries d'une appli en arrière-plan (App Nap, WebKit) : la vérification des 90 s pouvait prendre plusieurs minutes.
// L'appli reste éveillée (sans empêcher la mise en veille du Mac) et c'est elle qui donne le rythme : un « boite-tic » toutes les
// 20 s à la fenêtre principale, qui demande alors à chaque moteur ce qui est arrivé (nouveauxMails, très léger).
#[cfg(target_os = "macos")]
fn garder_eveille() {
    use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
    let info = NSProcessInfo::processInfo();
    let raison = NSString::from_str("Nouveaux mails et notifications");
    let jeton = info.beginActivityWithOptions_reason(NSActivityOptions::UserInitiatedAllowingIdleSystemSleep, &raison);
    std::mem::forget(jeton); // gardé pour toute la séance
}
#[cfg(not(target_os = "macos"))]
fn garder_eveille() {}

const TIC_SECONDES: u64 = 20;

fn lancer_tic<R: tauri::Runtime>(app: tauri::AppHandle<R>) {
    use tauri::Emitter;
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(TIC_SECONDES));
        let _ = app.emit_to("main", "boite-tic", TIC_SECONDES);
    });
}

/// Notification du Mac, envoyée par l'appli elle-même (plus sûr que par la page).
#[tauri::command]
fn notifier(app: tauri::AppHandle, titre: String, texte: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    let titre: String = titre.chars().take(120).collect();
    let texte: String = texte.chars().take(200).collect();
    app.notification().builder().title(titre).body(texte).show().map_err(|e| e.to_string())
}

// ---------- Correcteur d'orthographe du Mac (30.12.2026, Sévane : « elle ne corrige rien surtout ») ----------
// La page de l'appli (WebKit) ne souligne les fautes que si la préférence de l'appli « WebContinuousSpellCheckingEnabled » est allumée ;
// elle est lue une seule fois, à la première page, et vaut « non » tant que personne ne l'a écrite. On la déclare donc allumée au tout
// début (registerDefaults : un choix déjà fait par la personne, clic droit ou Réglages, passe toujours devant).
// La correction automatique suit le réglage du Mac (Réglages Système › Clavier) tant que « WebAutomaticSpellingCorrectionEnabled »
// n'est pas écrite. Les deux se règlent dans la boîte, carte « Correcteur » : WebKit bascule tout de suite et garde lui-même le choix.
#[derive(serde::Serialize)]
struct Correcteur {
    souligner: bool,
    corriger: bool,
}

#[cfg(target_os = "macos")]
mod correcteur_mac {
    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2::{msg_send, sel};
    use objc2_foundation::{NSDictionary, NSNumber, NSString, NSUserDefaults};

    const SOULIGNER: &str = "WebContinuousSpellCheckingEnabled";
    const CORRIGER: &str = "WebAutomaticSpellingCorrectionEnabled";

    pub fn allumer_d_office() {
        let cle = NSString::from_str(SOULIGNER);
        let oui = NSNumber::new_bool(true);
        let valeur: &AnyObject = &oui;
        let choix: Retained<NSDictionary<NSString, AnyObject>> = NSDictionary::from_slices(&[&*cle], &[valeur]);
        unsafe { NSUserDefaults::standardUserDefaults().registerDefaults(&choix) };
    }

    fn lu(cle: &str) -> bool {
        NSUserDefaults::standardUserDefaults().boolForKey(&NSString::from_str(cle))
    }

    pub fn souligne() -> bool {
        lu(SOULIGNER)
    }

    pub fn corrige() -> bool {
        if NSUserDefaults::standardUserDefaults().objectForKey(&NSString::from_str(CORRIGER)).is_some() {
            return lu(CORRIGER);
        }
        match AnyClass::get(c"NSSpellChecker") {
            Some(classe) => unsafe { msg_send![classe, isAutomaticSpellingCorrectionEnabled] },
            None => false,
        }
    }

    /// Sur le fil principal. `vue` est la page (WKWebView) d'une fenêtre. La première bascule le choix, commun à toute l'appli ;
    /// les autres fenêtres ouvertes l'apprennent par deux bascules, qui ne changent rien d'autre.
    pub fn poser(vue: *mut AnyObject, souligner: Option<bool>, corriger: Option<bool>) {
        let Some(vue) = (unsafe { vue.as_ref() }) else { return };
        let rien: Option<&AnyObject> = None;
        if let Some(v) = souligner {
            if unsafe { msg_send![vue, respondsToSelector: sel!(toggleContinuousSpellChecking:)] } {
                for _ in 0..(if souligne() == v { 2 } else { 1 }) {
                    let _: () = unsafe { msg_send![vue, toggleContinuousSpellChecking: rien] };
                }
            }
        }
        if let Some(v) = corriger {
            if unsafe { msg_send![vue, respondsToSelector: sel!(toggleAutomaticSpellingCorrection:)] } {
                for _ in 0..(if corrige() == v { 2 } else { 1 }) {
                    let _: () = unsafe { msg_send![vue, toggleAutomaticSpellingCorrection: rien] };
                }
            }
        }
    }

    /// Le choix est écrit même si la page n'a pas pu basculer : il vaudra alors au prochain lancement.
    pub fn garder(souligner: Option<bool>, corriger: Option<bool>) {
        let prefs = NSUserDefaults::standardUserDefaults();
        if let Some(v) = souligner {
            if souligne() != v {
                prefs.setBool_forKey(v, &NSString::from_str(SOULIGNER));
            }
        }
        if let Some(v) = corriger {
            if corrige() != v {
                prefs.setBool_forKey(v, &NSString::from_str(CORRIGER));
            }
        }
    }
}

#[cfg(target_os = "macos")]
fn lire_correcteur() -> Result<Correcteur, String> {
    Ok(Correcteur { souligner: correcteur_mac::souligne(), corriger: correcteur_mac::corrige() })
}
#[cfg(not(target_os = "macos"))]
fn lire_correcteur() -> Result<Correcteur, String> {
    Err("pas sur un Mac".to_string())
}

#[tauri::command]
fn correcteur_lire() -> Result<Correcteur, String> {
    lire_correcteur()
}

#[tauri::command]
fn correcteur_regler(app: tauri::AppHandle, souligner: Option<bool>, corriger: Option<bool>) -> Result<Correcteur, String> {
    #[cfg(target_os = "macos")]
    {
        for fenetre in app.webview_windows().values() {
            let _ = fenetre.with_webview(move |w| correcteur_mac::poser(w.inner().cast(), souligner, corriger));
        }
        let _ = app.run_on_main_thread(move || correcteur_mac::garder(souligner, corriger)); // après les bascules, dans le même ordre
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (&app, souligner, corriger);
    lire_correcteur()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    correcteur_mac::allumer_d_office(); // avant la première page
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(Enregistres::default())
        .setup(|app| {
            garder_eveille();
            lancer_tic(app.handle().clone());
            Ok(())
        })
        .register_uri_scheme_protocol("boite", |ctx, requete| {
            let compte = requete.uri().host().unwrap_or("").to_ascii_lowercase();
            let chemin = requete.uri().path().to_string();
            if !compte_sur(&compte) || !(chemin == "/" || chemin == "/index.html") {
                return reponse(404, "text/plain; charset=utf-8", b"introuvable".to_vec());
            }
            match dossier_ecrans(ctx.app_handle()).and_then(|d| std::fs::read(d.join(format!("{}.html", compte))).map_err(|e| e.to_string())) {
                Ok(octets) => reponse(200, "text/html; charset=utf-8", octets),
                Err(_) => reponse(404, "text/plain; charset=utf-8", b"pas encore garde".to_vec()),
            }
        })
        .invoke_handler(tauri::generate_handler![dossier_telechargements, enregistrer_fichier, montrer_fichier, ouvrir_fichier, ecran_garder, ecran_oublier, imprimer, fenetre_privee, pont_google, pont_annuler, notifier, correcteur_lire, correcteur_regler])
        .run(tauri::generate_context!())
        .expect("Boîte mail n'a pas pu démarrer");
}
