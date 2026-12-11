# Télécommande iPhone (MG Remote)

Depuis l'iPhone, vous pilotez la ou les tablettes : **Lancer Synchro / Pause** à l'instant précis, **Autoriser / Bloquer** le contenu, **volume**, **annonces vocales** (ceinture, interdiction de manger, volume, message libre), avec l'état en direct (batterie, volume, média) et un journal.

## Ce qu'il faut

- Le serveur à jour (`mg-sync-server`) lancé dans Termux sur la tablette 1.
- L'application des tablettes à jour (**build 42 ou plus**), connectée au serveur (Réglages > Synchronisation > Connecter).
- L'application **MG Remote** (dossier `mg-remote`) sur l'iPhone, adresse du serveur en `wss://…` (voir `mg-remote/README.md`).

## Connexion simple de l'iPhone par QR code (recommandée)

Plus d'adresse ni de code à taper, plus de certificat à installer sur l'iPhone.

1. Serveur démarré sur la tablette 1 (raccourci **MG-Serveur**, ou démarrage automatique).
2. Sur la tablette 1 : **MG Multimédia › Réglages › Synchronisation › Connecter l'iPhone**. Un QR code s'affiche.
3. Sur l'iPhone : ouvrez l'**appareil photo**, visez le QR, touchez le lien. Safari ouvre la télécommande, qui se connecte toute seule (adresse et code sont dans le lien).
4. Les fois suivantes : rouvrez simplement la même page (ou son marque-page) : l'iPhone est reconnu, sans QR ni code.

À savoir :
- Le QR contient le code de jumelage : il est à usage unique et change toutes les 10 minutes ; il ne s'affiche que sur la tablette qui héberge le serveur.
- Le serveur ouvre un second port, **8080 en HTTP simple**, réservé à la télécommande (aucune tablette ne peut s'y authentifier). Les échanges de l'iPhone y circulent sans chiffrement, sur le Wi-Fi protégé de la tablette. Pour le désactiver : `--remote-port 0` (l'iPhone devra alors installer le certificat).
- Le dossier `mg-remote` doit se trouver à côté de `mg-sync-server` (comme `mg-multimedia`).
- Si le QR vise la mauvaise adresse : `./start-termux.sh --addr 192.168.43.1`.
- Sans la tablette sous la main : `https://ADRESSE:8443/connexion` s'ouvre dans Chrome de la tablette 1 (page plein écran avec le QR et l'état de la connexion).
- Sur iPhone, l'icône « Sur l'écran d'accueil » a son propre espace de stockage : le premier jumelage doit être refait depuis cette icône (même QR).

## Démarrer le serveur plus simplement

1. Une seule fois sur la tablette 1 : `./auto-demarrage.sh` (installez aussi les applications **Termux:Widget** et **Termux:Boot**, ouvrez Termux:Boot une fois).
2. Ensuite : touchez le widget **MG-Serveur** (ou rien : il démarre seul au boot de la tablette).
3. Sur l'iPhone : scannez le QR (voir ci-dessus), ou ouvrez l'adresse `/remote/` affichée par `infos-serveur.sh` et saisissez le code.
4. Dans les réglages des deux applications, le voyant indique « Serveur local en marche » ou « injoignable » ; « Ouvrir Termux » copie la commande à coller si le raccourci n'est pas installé.

Les applications ne peuvent pas lancer Termux elles-mêmes sans intervention : « Ouvrir Termux » ouvre l'application, il reste à toucher le raccourci ou à coller la commande.

## Tester avec UNE seule tablette

1. Mettez à jour le serveur : remplacez le dossier `mg-sync-server` puis relancez `./start-termux.sh`.
2. Mettez à jour l'application de la tablette (build 42) et connectez-la au serveur comme d'habitude. Elle devient la **Tablette 1**.
3. Sur la tablette, **touchez l'écran une fois** (Android n'autorise la voix qu'après un geste) et chargez un morceau ou un film.
4. Sur l'iPhone, dans MG Remote > ⚙ Réglages : serveur `wss://adresse:8443/sync`, code de jumelage affiché par `./infos-serveur.sh`, désactivez « Mode démonstration », puis « Enregistrer et connecter ».
5. La pastille passe à « Connecté ». La carte **Tablette 1** affiche le nom, la batterie, le volume et le média. La carte **Tablette 2** indique « Non connectée » : c'est normal, les commandes « Les 2 tablettes » l'ignorent sans erreur.
6. Essayez dans cet ordre : volume, annonce « Ceinture de sécurité », **Stop / Bloquer** (écran de blocage sur la tablette), **Autoriser le contenu**, **Lancer Synchro / Pause**.

`./infos-serveur.sh` affiche la ligne **TÉLÉCOMMANDE** (connectée ou non).

## Comportement sur la tablette

| Commande | Effet |
|---|---|
| **Lancer Synchro / Pause** | Lecture ou pause à l'instant demandé, corrigé du décalage d'horloge de la tablette (mesuré : quelques millisecondes entre la consigne et le démarrage en simulation). Agit sur le lecteur actif : la vidéo si le lecteur vidéo est ouvert (y compris Chaînes TV), sinon la musique chargée. Rien à lire : refus clair. |
| **Stop / Bloquer** | Pause immédiate, écran « Contenu bloqué », interface inerte. **L'état est conservé** si la tablette est rechargée ou redémarrée, et aucune lecture ne peut démarrer. |
| **Autoriser le contenu** | Retire l'écran de blocage (sans relancer la lecture). |
| **Volume** | Règle le volume de l'application. |
| **Annonces vocales** | Lues avec la voix choisie dans les réglages (français). Le son du média est **baissé à 25 %** pendant l'annonce puis rétabli, et le texte s'affiche en bandeau sur la tablette. |

**Déblocage de secours** (télécommande perdue ou en panne) : touchez **7 fois le cadenas** de l'écran de blocage en moins de 5 secondes.

**Voix** : si Android refuse la voix (« voix non autorisée »), touchez une fois l'écran de la tablette, puis renvoyez l'annonce. Le bandeau s'affiche quand même.

## Sécurité

- La télécommande est un appareil **jumelé** (code à 6 chiffres, comme une tablette) ; ensuite elle s'identifie avec un jeton. Quatre télécommandes au maximum, qui **ne comptent pas** dans la limite de deux tablettes.
- Sans jumelage, aucune commande n'est acceptée. Les commandes sont validées par le serveur (volume 0–100, texte de 240 caractères au maximum, 30 commandes par seconde au plus).
- Le jumelage se révoque en supprimant `data/state.json` (efface aussi les tablettes) ou, sur l'iPhone, « Oublier le jumelage ».

## Limites

- Testé en simulation (serveur réel, application réelle de la tablette dans Chromium, interface iPhone en émulation) : pas encore sur de vrais appareils.
- La précision de la synchro dépend du Wi-Fi et du temps de démarrage du lecteur Android ; une consigne dans le futur (≥ 0,5 s) absorbe la latence réseau, pas un démarrage matériel lent.
- La télémétrie n'est envoyée que lorsqu'une télécommande est connectée (économie de batterie).
- Une tablette dont l'application n'est pas à jour répond « cette version de l'application ne gère pas la télécommande ».
