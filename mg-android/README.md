# MG Divertissement : enveloppe Android

Cette enveloppe affiche l'application web en plein écran et lui donne ce qu'une page web ne peut pas avoir :

- la **liste des applications installées** sur la tablette (avec leurs vraies icônes) ;
- l'**ouverture directe** de n'importe quelle application, par son nom de paquet (YouTube, Netflix, Waze, VLC, etc.) ;
- le sélecteur de fichiers pour importer films, musiques et photos.

**Statut : ce code source n'a ni été compilé ni testé sur une tablette.** Le côté web (onglet Applications) a été testé avec un faux pont « MGNative » ; le côté Android reste à valider chez vous. Si la compilation signale une erreur de version, mettez à jour les versions dans `build.gradle.kts` et `app/build.gradle.kts` comme le propose Android Studio.

## Construire l'application

1. Installez **Android Studio** (gratuit) sur un ordinateur.
2. Ouvrez le dossier `mg-android` (File > Open). Laissez la synchronisation Gradle se terminer.
3. Ouvrez `app/build.gradle.kts` et remplacez l'adresse `START_URL` par celle de votre application web :
   - serveur sur la tablette 1 : `https://192.168.43.1:8443/` (voir `mg-sync-server`) ;
   - ou l'adresse où vous hébergez le dossier `mg-multimedia`.
4. Branchez la tablette (débogage USB activé) puis Run, ou Build > Build APK(s), puis installez le fichier `app-debug.apk` sur chaque tablette.
5. Premier lancement : l'application s'ouvre en plein écran. Réglages > Applications indique « Direct : N applications installées détectées ».

## Certificat de la synchronisation

L'enveloppe fait confiance aux certificats installés par l'utilisateur. Si vous utilisez le serveur de synchronisation en https avec `make-certs.sh`, installez `ca.crt` sur la tablette (Réglages Android > Sécurité > Chiffrement et identifiants > Installer un certificat > Certificat d'autorité de certification).

## Fonctionnement

| Côté web | Côté Android |
|---|---|
| `window.MGNative.apps()` | liste JSON `[{pkg, name, icon}]` des applications avec icône de lanceur |
| `window.MGNative.launch(pkg)` | ouvre l'application, retourne `false` si absente |
| `window.MGNative.openSettings()` | ouvre les réglages Android |

Le pont n'est exposé qu'à l'adresse `START_URL` : les autres adresses sont ouvertes dans le navigateur. N'utilisez cette enveloppe qu'avec votre propre serveur.

## Limites

- Les données de la version installée depuis Chrome (bibliothèque importée) ne sont pas transférées : l'enveloppe a son propre stockage, il faut réimporter les médias.
- Sans carte de stockage ou accès aux fichiers, l'import passe par le sélecteur de documents Android.
