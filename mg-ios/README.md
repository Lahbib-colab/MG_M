# MG Remote (iPhone, SwiftUI)

Télécommande native de la tablette arrière. Elle se connecte en `ws://IP:8080` au serveur intégré à l'APK
(protocole : `mg-android/docs/SYNC-NATIF.md`) avec le rôle `remote` et le code à 6 chiffres.

Fonctions : lecture / pause, ±10 s, barre de position, annonces, rappel ceinture, autoriser / bloquer le contenu,
état des tablettes 1 et 2, reconnexion automatique, adresse et code mémorisés.

## Obtenir l'IPA

GitHub → onglet **Actions** → « IPA MG Remote » → dernier run → artefact **MG-Remote-ipa** (`MG-Remote.ipa`).
Compilation par XcodeGen + xcodebuild sur un runner macOS ; aucun projet Xcode à maintenir (`project.yml`).

## Installation : l'IPA n'est PAS signé

Apple n'installe que des apps signées. Options :
* **AltStore / Sideloadly** avec un Apple ID gratuit : signe l'IPA à l'installation, validité 7 jours (à renouveler).
* **Compte Apple Developer payant (99 €/an)** : signature, TestFlight, validité 1 an.
* Mac + Xcode : ouvrir `project.yml` avec XcodeGen, choisir votre équipe, lancer sur l'iPhone.

## Utilisation
1. Tablette 1 : ouvrir l'APK MG (le serveur démarre ; notification « Serveur actif »).
2. Wi-Fi de la voiture ou point d'accès de la tablette ; iPhone sur le même réseau.
3. MG Remote : adresse (`MGNative.serverInfo().ip`) + code, **Se connecter**. Accepter l'accès au réseau local.

Non testé sur un iPhone réel : seule la compilation est vérifiée par GitHub Actions.
