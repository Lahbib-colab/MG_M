# MG Divertissement : connecter la tablette et l'iPhone

## À faire une seule fois
1. **Tablette 1** : installer l'APK « MG Multimédia » (GitHub → Actions → `MG-Multimedia-apk`). Désinstaller Termux, il ne sert plus.
2. **iPhone** : installer « MG Remote » (GitHub → Actions → `MG-Remote-ipa`) avec AltStore ou Sideloadly. L'IPA n'est pas signé : avec un Apple ID gratuit, il faut le réinstaller tous les 7 jours.

## À chaque trajet : 3 étapes
1. **Réseau commun** : activer le point d'accès Wi-Fi de la tablette 1 (ou utiliser le Wi-Fi de la voiture), puis connecter l'iPhone à ce Wi-Fi.
2. **Tablette 1** : ouvrir MG Multimédia, puis Réglages → Synchronisation. Le point vert « Télécommande iPhone » affiche une **adresse** (ex. `192.168.43.1:8080`) et un **code à 6 chiffres**.
3. **iPhone** : ouvrir MG Remote, saisir l'adresse et le code, toucher **Se connecter**. Au premier lancement, accepter « réseau local ».

Les fois suivantes, MG Remote se reconnecte tout seul : il suffit d'ouvrir les deux applications sur le même Wi-Fi.

Une fois connecté, la tablette 1 affiche « iPhone » dans la liste des appareils. Sur l'iPhone, les deux voyants (Tablette 1, Tablette 2) indiquent ce qui est joignable.

## Pour que les commandes agissent
* Sur la tablette, **charger un film ou un morceau** (sinon « rien à lire »).
* « Autoriser » / « Bloquer » commande l'accès au contenu.
* Le volume de la tablette n'est pas encore commandé par MG Remote.

## En cas de problème
| Symptôme | Solution |
|---|---|
| MG Remote reste sur « Connexion… » ou affiche une cause en orange | Lire la cause affichée. Vérifier : même Wi-Fi que la tablette, adresse exacte (celle de la carte, qui change selon le réseau : `192.168.1.x` à la maison, `192.168.43.1` en point d'accès), Réglages iPhone → MG Remote → **Réseau local** activé, et « isolation des clients » désactivée sur la box. |
| « Code d'appairage incorrect » | Relire le code sur la tablette (il change avec « Nouveau code »). 5 erreurs = attendre 1 minute. |
| « Port 8080 indisponible » (carte de la tablette) | Redémarrer la tablette, puis « Redémarrer le serveur ». |
| Connecté mais rien ne bouge | Charger un média sur la tablette ; vérifier que le contenu n'est pas bloqué. |
| iPhone coupé après veille | Rouvrir MG Remote : il se reconnecte. |
| L'application iPhone ne s'ouvre plus après 7 jours | Réinstaller l'IPA avec AltStore / Sideloadly (Apple ID gratuit). |

## Sécurité
Le serveur n'est accessible que sur le Wi-Fi local, protégé par le code. Ne jamais l'ouvrir vers Internet.

## Tablette 2
Pas encore de bouton de connexion dédié sur la tablette 2 (le serveur l'accepte, mais l'interface reste à écrire).

*Testé en simulation seulement ; à valider sur les vraies tablettes et l'iPhone.*
