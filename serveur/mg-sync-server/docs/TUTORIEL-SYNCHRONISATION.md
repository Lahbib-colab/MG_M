# Synchroniser deux tablettes MG avec le serveur Termux

À la fin de ce tutoriel, deux tablettes lisent la même musique ou le même film au même instant, grâce à un petit serveur qui tourne dans Termux sur la tablette 1.

## Avant de commencer

La tablette 1 (passager gauche) crée un réseau Wi-Fi et fait tourner le serveur. La tablette 2 s'y connecte. Chaque tablette s'appaire avec un code à 6 chiffres, puis le serveur transmet les commandes de lecture de l'une à l'autre.

- **Matériel :** deux tablettes Android avec Chrome à jour.
- **Logiciels :** Termux (version F-Droid), `mg-sync-server.zip` et `mg-multimedia.zip`.
- **Internet :** nécessaire à l'étape 1 seulement (téléchargement des paquets). Faites-la sur votre Wi-Fi de maison, avant d'activer le point d'accès.
- **Durée :** environ 30 minutes la première fois.

Cette fonction n'a été testée qu'en simulation (33 vérifications réussies). C'est vous qui allez la valider sur les vraies tablettes : notez tout ce qui échoue.

## Étape 1 · Préparer Termux (tablette 1)

1. Installez **Termux depuis F-Droid**. La version du Play Store n'est plus à jour.
2. Ouvrez Termux et tapez ces commandes, une ligne à la fois :

```
pkg update -y && pkg upgrade -y
pkg install -y nodejs openssl-tool unzip net-tools
termux-setup-storage
```

3. `termux-setup-storage` demande une autorisation : acceptez. Elle crée le dossier `~/storage/downloads`, qui correspond aux Téléchargements de la tablette.
4. Copiez `mg-sync-server.zip` et `mg-multimedia.zip` dans les Téléchargements de la tablette 1, puis décompressez-les :

```
cd ~
unzip -o ~/storage/downloads/mg-sync-server.zip
unzip -o ~/storage/downloads/mg-multimedia.zip
chmod +x ~/mg-sync-server/*.sh
```

5. Vérifiez : `ls ~` doit montrer `mg-sync-server` et `mg-multimedia` côte à côte, et `node -v` doit afficher v18 ou plus.
6. Dans Android, ouvrez Paramètres > Applications > Termux > Batterie et choisissez **Sans restriction**. Faites de même pour Chrome, et laissez la tablette 1 branchée.

Si `unzip` ne trouve pas le fichier, vérifiez son nom exact avec `ls ~/storage/downloads` : un téléchargement répété s'appelle souvent `mg-sync-server (1).zip`.

## Étape 2 · Point d'accès, certificat et installation

**Point d'accès.** Activez le point d'accès Wi-Fi de la tablette 1 (Paramètres > Connexions > Point d'accès), puis connectez la tablette 2 à ce Wi-Fi. Relevez ensuite l'adresse IP de la tablette 1, de l'une de ces deux façons :

- Sur la tablette 2 : Wi-Fi > touchez le réseau > Avancé > **Passerelle**. C'est l'adresse de la tablette 1, souvent `192.168.43.1`, mais pas toujours.
- Dans Termux : `sh ~/mg-sync-server/infos-serveur.sh`.

**Certificat.** Chrome n'ouvre une connexion sécurisée vers le serveur que s'il fait confiance à son certificat, et ce certificat est lié à l'adresse IP. Créez-le avec **votre** adresse :

```
cd ~/mg-sync-server
./make-certs.sh 192.168.43.1
```

Le fichier à installer est `certs/ca.crt`. N'envoyez jamais `ca.key` ni `server.key`.

**Raccourci.** Une seule commande fait les paquets, les droits d'exécution, le certificat et la copie de `ca.crt` dans les Téléchargements : `./installer-termux.sh` (il devine l'adresse du point d'accès) ou `./installer-termux.sh 192.168.43.1` pour l'imposer. Il ne remplace que la partie « création » : il reste à installer `ca.crt` sur les deux tablettes.

**Installer `ca.crt` sur les deux tablettes :**

1. Sur la tablette 1, copiez-le dans les Téléchargements : `cp ~/mg-sync-server/certs/ca.crt ~/storage/downloads/`
2. Envoyez-le à la tablette 2 (Bluetooth, partage à proximité ou câble USB).
3. Sur chaque tablette : Paramètres > Sécurité et confidentialité > Chiffrement et identifiants > Installer un certificat > **Certificat d'autorité (CA)** > Installer quand même > choisissez `ca.crt`.

Android exige un verrouillage d'écran (code ou schéma) pour installer un certificat. Les noms de menus varient selon la marque ; sur Samsung : Autres paramètres de sécurité > Installer depuis la mémoire de l'appareil > Certificat CA.

Si l'adresse IP change plus tard (autre point d'accès, autre tablette), relancez `./make-certs.sh` avec la nouvelle adresse et réinstallez `ca.crt` sur les deux tablettes.

## Étape 3 · Démarrer le serveur, lire l'adresse et le code

Dans Termux sur la tablette 1 :

```
cd ~/mg-sync-server
./start-termux.sh
```

Vous voyez un encadré avec le code d'appairage, puis l'adresse du serveur. Laissez cette fenêtre ouverte, et gardez la notification Termux affichée.

Pour relire l'adresse et le code à tout moment, ouvrez une **deuxième session** (glissez depuis le bord gauche de Termux > Nouvelle session) et tapez :

```
cd ~/mg-sync-server
./infos-serveur.sh
```

Ce fichier `infos-serveur.sh` affiche :

- l'état du serveur (en marche ou arrêté) et celui du certificat, avec l'adresse pour laquelle il est valable ;
- **l'adresse à saisir dans l'application**, sous la forme `wss://192.168.43.1:8443/sync` ;
- **le code d'appairage** à 6 chiffres, avec le temps restant avant son expiration ;
- les tablettes déjà appairées, et les liens à ouvrir dans Chrome (`/diag` et l'application).

Le code se renouvelle tout seul toutes les 10 minutes et après chaque appairage réussi. Deux options pratiques : `./infos-serveur.sh --suivre` rafraîchit l'écran toutes les 2 secondes pendant l'appairage, et `./infos-serveur.sh --copier` enregistre le résultat dans `MG-serveur-infos.txt` (Téléchargements), lisible depuis le gestionnaire de fichiers.

Si le script signale que le certificat n'est pas valable pour l'adresse détectée, refaites l'étape 2 avec cette adresse.

## Étape 4 · Tester le réseau

Ne passez pas à la suite tant que ce test n'est pas bon. Sur **chaque** tablette, ouvrez dans Chrome la page de diagnostic (avec votre adresse) :

```
https://192.168.43.1:8443/diag
```

Vous devez lire :

- « contexte sécurisé ✔ » : Chrome fait confiance au certificat ;
- « WebSocket ouvert ✔ » : la connexion de synchronisation passe ;
- une qualité « excellente » (délai médian sous 30 ms) ou « correcte » (sous 80 ms).

Un avertissement de certificat, ou une page qui ne s'ouvre pas, a une cause connue : voir le tableau de dépannage plus bas.

## Étape 5 · Ouvrir l'application et appairer les tablettes

**Choisissez d'où l'application s'ouvre :**

- **Option A (recommandée) : depuis le serveur.** Sur chaque tablette, ouvrez `https://192.168.43.1:8443/` dans Chrome, puis menu ⋮ > Installer l'application. L'adresse du serveur se remplit toute seule. Cette installation a sa propre bibliothèque (films, musiques, profils), séparée de celle de GitHub Pages : réimportez vos médias dedans.
- **Option B : depuis GitHub Pages.** Gardez `https://lahbib-colab.github.io/MG_M/index.html` et saisissez `wss://192.168.43.1:8443/sync` dans le champ « Serveur ». Depuis avril 2026 (Chrome 147), Chrome demande une autorisation avant qu'un site Internet se connecte à un appareil de votre réseau local : acceptez **Autoriser**. Si vous avez refusé, touchez l'icône à gauche de l'adresse > Paramètres du site > Réseau local > Autoriser. Je n'ai pas pu tester cette option sur vos tablettes ; si elle échoue, utilisez l'option A.

**Appairer, tablette 1 d'abord :**

1. Ouvrez Réglages > Synchronisation.
2. Vérifiez l'adresse dans le champ « Serveur ».
3. Donnez un nom à la tablette, par exemple « Tablette gauche ».
4. Touchez **Connecter**, puis saisissez le code à 6 chiffres lu avec `./infos-serveur.sh`.
5. Le message « Appairage réussi » s'affiche. L'état est orange (« Connecté, l'autre tablette est absente ») : normal, il manque la tablette 2. La première tablette appairée devient le **maître**.

**Puis la tablette 2 :** mêmes gestes, avec le **nouveau** code. Il a changé dès que la tablette 1 s'est appairée : relancez `./infos-serveur.sh`. Quand les deux sont appairées, l'état passe au vert (« Connecté et synchronisé »). Les connexions suivantes sont automatiques, sans code.

## Étape 6 · Tester la synchronisation

Mettez le même fichier de musique et le même film sur les deux tablettes (ou transférez-les avec la bibliothèque commune, ci-dessous). Cochez au fur et à mesure :

- [ ] Les deux tablettes affichent l'état vert « Connecté et synchronisé ».
- [ ] Touchez **Synchronisé** dans « Mode » sur l'une : l'autre passe aussi en mode synchronisé.
- [ ] Lancez une musique sur l'une : l'autre démarre au même instant. Pause, reprise et déplacement sont partagés.
- [ ] Même test avec un film.
- [ ] Écoutez les deux tablettes côte à côte. Si l'une sonne en retard (haut-parleur, Bluetooth), réglez « Compensation audio de cette tablette » en millisecondes.
- [ ] Touchez **Synchroniser maintenant** : les deux lectures se recalent.
- [ ] Désactivez « Suivre la session » sur l'une : elle reprend le contrôle individuel. Réactivez-la pour rejoindre.
- [ ] Touchez **Échanger les rôles** : maître et secondaire permutent.
- [ ] Dans « Bibliothèque commune », envoyez ou recevez un média. L'autre tablette peut refuser si « Partage de fichiers » est désactivé.
- [ ] Dans Jeux, choisissez un jeu puis « Autre tablette » : l'autre reçoit une invitation à accepter.
- [ ] Coupez le Wi-Fi de la tablette 2 pendant 10 secondes, puis rétablissez-le : elle se reconnecte seule, sans nouveau code.
- [ ] Arrêtez le serveur (Ctrl+C) puis relancez `./start-termux.sh` : les tablettes se reconnectent seules.

Le protocole complet de mesure du décalage est dans `docs/GUIDE-DE-TEST.md`.

Si un test échoue, notez le message exact affiché dans l'application et envoyez-moi ces trois éléments : la sortie de `./infos-serveur.sh`, le résultat de la page `/diag`, et les 20 dernières lignes du journal (`tail -20 ~/mg-sync-server/data/logs/sync.log`).

## Dépannage

Commencez toujours par `./infos-serveur.sh` : il signale le serveur arrêté et un certificat qui ne correspond pas à l'adresse.

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| « Connexion impossible. Vérifiez l'adresse, le serveur et le certificat » | Serveur arrêté, mauvaise adresse, point d'accès coupé ou `ca.crt` absent | Vérifiez que `infos-serveur.sh` affiche « Serveur en marche », puis ouvrez `/diag` dans Chrome. |
| Chrome affiche un avertissement de certificat | `ca.crt` non installé sur cette tablette, ou certificat créé pour une autre adresse | Lancez `./make-certs.sh <adresse>` puis réinstallez `ca.crt` sur les deux tablettes. |
| « Code incorrect » | Code expiré, ou ancien code (il change après chaque appairage) | Relisez-le avec `./infos-serveur.sh` et saisissez les 6 chiffres sans espace. |
| « Trop de tentatives, patientez une minute » | Plus de 5 essais en une minute | Attendez 60 secondes. |
| « Nombre maximal d'appareils atteint » | Deux tablettes sont déjà appairées et l'une a perdu son identité (données effacées) | Arrêtez le serveur (Ctrl+C), tapez `rm ~/mg-sync-server/data/state.json`, relancez-le et réappairez les deux. |
| « Cette tablette n'est plus appairée » | `state.json` a été supprimé | Reconnectez-la avec le nouveau code. |
| `/diag` ne s'ouvre pas sur la tablette 2 | Pas connectée au point d'accès, ou mauvaise adresse | Vérifiez le Wi-Fi et la « Passerelle » (étape 2). |
| Le serveur s'arrête quand l'écran s'éteint | Android met Termux en veille | Termux et Chrome en « Sans restriction », tablette branchée, notification Termux visible. |
| Option B : la connexion depuis GitHub Pages échoue | Autorisation « Réseau local » refusée dans Chrome | Icône à gauche de l'adresse > Paramètres du site > Réseau local > Autoriser. Sinon, option A. |
| `Permission denied` en lançant un script | Droit d'exécution perdu à la décompression | `chmod +x ~/mg-sync-server/*.sh`, ou lancez `sh ./nom-du-script.sh`. |
| `infos-serveur.sh` n'affiche pas l'adresse | Android masque la liste des adresses | Relevez la « Passerelle » sur la tablette 2 ; le script déduit l'adresse du certificat. |

## Aide-mémoire

Toutes les commandes se tapent dans Termux sur la tablette 1, depuis `~/mg-sync-server`.

| Commande | Rôle |
| --- | --- |
| `./start-termux.sh` | Démarre le serveur (laisser la fenêtre ouverte) |
| `./infos-serveur.sh` | Affiche l'adresse, le code d'appairage et l'état |
| `./infos-serveur.sh --suivre` | Même affichage, rafraîchi toutes les 2 secondes |
| `./infos-serveur.sh --copier` | Copie le résultat dans Téléchargements (`MG-serveur-infos.txt`) |
| `cat data/pairing-code.txt` | Affiche le code seul |
| `./make-certs.sh <adresse>` | Crée le certificat (à refaire si l'adresse change) |
| `cp certs/ca.crt ~/storage/downloads/` | Prépare `ca.crt` pour l'envoyer à l'autre tablette |
| `tail -20 data/logs/sync.log` | Affiche les 20 dernières lignes du journal |
| `rm data/state.json` | Efface tous les appairages (serveur arrêté) |
| Ctrl+C | Arrête le serveur |
