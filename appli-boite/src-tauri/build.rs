// Les commandes de l'appli sont nommées ici (30.11.2026) : chacune n'est permise qu'aux fenêtres que capabilities/ cite.
// La fenêtre « google » (page Origami en ligne) n'a que la passerelle de connexion à Google ; les fenêtres locales ont le reste.
fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "dossier_telechargements",
        "enregistrer_fichier",
        "montrer_fichier",
        "ouvrir_fichier",
        "ecran_garder",
        "ecran_oublier",
        "imprimer",
        "fenetre_privee",
        "pont_google",
        "pont_annuler",
        "notifier",
        "correcteur_lire",
        "correcteur_regler",
    ])))
    .expect("préparation de l'appli");
}
