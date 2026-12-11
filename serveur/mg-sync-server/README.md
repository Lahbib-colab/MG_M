# MG Divertissement – synchronisation double tablette

Ce dossier contient le serveur local et la documentation. Le module client (`sync.js`) est dans `mg-multimedia/`.

| Fichier | Rôle |
|---|---|
| `sync-server.js` | Serveur local (Node.js ≥ 18, **aucune dépendance**) |
| `make-certs.sh` | Crée l'autorité locale et le certificat du serveur |
| `start-termux.sh` | Démarrage sous Termux (garde l'appareil éveillé) |
| `installer-termux.sh` | Prépare la tablette 1 en une commande : paquets, droits, certificat, copie de `ca.crt` dans Téléchargements |
| `infos-serveur.sh` | Affiche l'adresse du serveur, le **code d'appairage** (avec le temps restant), l'état du serveur et du certificat, les tablettes appairées |
| `docs/LECTEUR-M3U8.md` | Lecteur m3u8, chaînes TV, extraction de vidéos et jaquettes depuis un lien |
| `docs/TUTORIEL-SYNCHRONISATION.md` | **Tutoriel pas à pas** : de Termux à deux tablettes synchronisées |
| `config.example.json` | Réglages optionnels (copier dans `data/config.json`) |
| `docs/INSTALLATION.md` | Installation sur les deux tablettes |
| `docs/CONNEXION.md` | Appairage et utilisation |
| `docs/GUIDE-DE-TEST.md` | Protocole de test sur 2 vrais appareils + mesure du décalage |
| `docs/DOCUMENTATION-TECHNIQUE.md` | Protocole, algorithmes, sécurité, limites |
| `docs/MODIFICATIONS.md` | Liste exacte des changements de l'application existante |
| `docs/media/sync-test-2min.webm` | Vidéo de mesure (éclair + bip chaque seconde + code temporel) |
| `test/e2e.py` | Tests de bout en bout **en simulation** (2 navigateurs, 1 ordinateur) |
| `test/infos_serveur.py` | Vérifie `infos-serveur` et le renouvellement automatique du code |

**État :** testé en simulation uniquement. Aucune fonction n'est à considérer comme validée tant que le guide de test n'a pas été déroulé sur les deux tablettes.
