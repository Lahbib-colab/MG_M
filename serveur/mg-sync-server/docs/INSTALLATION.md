# Installation (serveur sur la tablette 1, point d'accès Wi-Fi + Termux)

Tablette 1 = passager gauche = héberge le point d'accès **et** le serveur. Tablette 2 se connecte à ce point d'accès. Aucun Internet n'est nécessaire une fois tout installé.

## 1. Sur la tablette 1
1. Installez **Termux** (depuis F-Droid) puis ouvrez-le et tapez :
   `pkg update && pkg install nodejs openssl-tool unzip`
2. Autorisez l'accès aux fichiers : `termux-setup-storage`
3. Copiez `mg-sync-server.zip` et `mg-multimedia.zip` dans le dossier Téléchargements de la tablette, puis :
   ```
   cd ~ && unzip ~/storage/downloads/mg-sync-server.zip && unzip ~/storage/downloads/mg-multimedia.zip
   ```
   Les dossiers `mg-sync-server/` et `mg-multimedia/` doivent être **côte à côte**.
   Rendez les scripts exécutables (sinon « Permission denied ») : `chmod +x ~/mg-sync-server/*.sh`
4. Activez le **point d'accès Wi-Fi** de la tablette (Paramètres > Connexions > Point d'accès). Relevez son adresse IP (souvent `192.168.43.1`, parfois `10.x.x.x` ou `192.168.x.1` ; visible dans les réglages du point d'accès ou dans l'affichage au démarrage du serveur).
5. (Raccourci : `./installer-termux.sh` fait les étapes 1 à 5 d'un coup, détecte l'adresse du point d'accès et copie `ca.crt` dans Téléchargements.) Créez les certificats avec **cette adresse** :
   `cd ~/mg-sync-server && ./make-certs.sh 192.168.43.1`
6. Dans Android : Paramètres > Applications > Termux > Batterie > **Sans restriction** (idem pour Chrome).

## 2. Installer le certificat sur les DEUX tablettes
Le fichier est `mg-sync-server/certs/ca.crt` (ne partagez jamais `ca.key` ni `server.key`).
1. Copiez-le dans Téléchargements : `cp ~/mg-sync-server/certs/ca.crt ~/storage/downloads/`
2. Envoyez-le à la tablette 2 (Bluetooth, partage à proximité, câble USB).
3. Sur chaque tablette : Paramètres > Sécurité > Chiffrement et identifiants > **Installer un certificat > Certificat d'autorité** > choisir `ca.crt`. (Le chemin varie selon la marque ; Android affiche un avertissement normal : c'est votre propre autorité.)

## 3. Démarrer le serveur
`cd ~/mg-sync-server && ./start-termux.sh`
Le serveur affiche ses adresses, le **code d'appairage à 6 chiffres** et écoute en HTTPS sur le port 8443. Laissez Termux ouvert (la notification Termux doit rester présente).

Pour relire à tout moment l'adresse à saisir dans l'application et le code (dans une 2e session Termux) : `./infos-serveur.sh` (`--suivre` pour le voir se rafraîchir, `--copier` pour l'enregistrer dans Téléchargements). Pas à pas détaillé : `docs/TUTORIEL-SYNCHRONISATION.md`.

## 4. Tester le réseau (obligatoire avant le reste)
Sur chaque tablette, dans Chrome : `https://192.168.43.1:8443/diag`
Vous devez voir « contexte sécurisé ✔ », « WebSocket ouvert ✔ » et une qualité « excellente » ou « correcte ». Sinon, voir « Dépannage ».

## 5. Installer l'application sur chaque tablette
Ouvrez `https://192.168.43.1:8443/` dans Chrome, puis menu ⋮ > **Installer l'application**.

> **Important – bibliothèque propre à chaque adresse.** L'application ouverte depuis le serveur est une installation distincte de celle qui vient d'ailleurs (GitHub Pages, par exemple) : ses films, musiques et profils sont stockés séparément. Réimportez vos médias dedans.
> Variante : garder l'application d'origine et saisir `wss://192.168.43.1:8443/sync` dans le panneau Synchronisation. Chrome peut bloquer ce cas selon sa version (accès d'un site public à un réseau privé) : testez-le, et si la connexion échoue, utilisez l'application servie par le serveur.

## Dépannage
- **/diag n'ouvre pas** : tablette 2 bien connectée au point d'accès ? Adresse IP correcte ? Serveur démarré ?
- **Avertissement de certificat** : `ca.crt` non installé sur cette tablette, ou certificat créé avec une autre adresse IP (relancez `make-certs.sh` avec la bonne adresse, puis réinstallez `ca.crt`).
- **Le serveur s'arrête** : économies d'énergie de Termux/Android ; gardez la notification Termux, branchez la tablette, désactivez l'optimisation de batterie.
- **Pas d'adresse affichée au démarrage** : Android limite parfois cette liste ; relevez l'adresse dans les réglages du point d'accès.
- **Mode secours sans HTTPS** : `node sync-server.js --plain --app ../mg-multimedia` (HTTP, port 8080). Chrome n'autorise alors ni l'installation de l'application ni la lecture hors connexion : réservé aux essais.
