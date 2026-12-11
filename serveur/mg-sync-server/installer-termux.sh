#!/bin/sh
# Prépare la tablette 1 en une commande : paquets, droits d'exécution, certificat, copie de ca.crt.
#   ./installer-termux.sh                 devine l'adresse du point d'accès (sinon 192.168.43.1)
#   ./installer-termux.sh 192.168.43.1    force l'adresse (celle de la « Passerelle » vue sur la tablette 2)
# À lancer avec le point d'accès Wi-Fi ACTIVÉ pour que l'adresse soit détectée, mais le téléchargement
# des paquets exige Internet : si les paquets manquent, faites d'abord « pkg install » sur votre Wi-Fi.
cd "$(dirname "$0")" || exit 1
say() { printf '\n== %s\n' "$1"; }

say "1/6  Paquets"
MISSING=""
for c in node openssl unzip; do command -v "$c" >/dev/null 2>&1 || MISSING="$MISSING $c"; done
if [ -n "$MISSING" ]; then
  if command -v pkg >/dev/null 2>&1; then
    echo "Manque :$MISSING -> installation (Internet requis)"
    pkg install -y nodejs openssl-tool unzip net-tools || { echo "Échec de l'installation : vérifiez la connexion Internet puis relancez."; exit 1; }
  else
    echo "Manque :$MISSING (et 'pkg' est absent : ce script est prévu pour Termux)."; exit 1
  fi
else
  echo "Déjà installés."
fi
command -v ifconfig >/dev/null 2>&1 || { command -v pkg >/dev/null 2>&1 && pkg install -y net-tools >/dev/null 2>&1; }

say "2/6  Accès aux Téléchargements"
if [ ! -d "$HOME/storage/downloads" ]; then
  command -v termux-setup-storage >/dev/null 2>&1 && termux-setup-storage && sleep 3
fi
[ -d "$HOME/storage/downloads" ] && echo "OK : ~/storage/downloads" || echo "Non accessible : acceptez l'autorisation Termux, puis relancez."

say "3/6  Droits d'exécution"
chmod +x ./*.sh && echo "OK"

say "4/6  Adresse du serveur"
IP="$1"
if [ -z "$IP" ]; then
  CAND=$( { ifconfig 2>/dev/null | sed -n 's/.*inet \(addr:\)\{0,1\}\([0-9.]*\).*/\2/p'; ip -4 -o addr 2>/dev/null | sed -n 's/.*inet \([0-9.]*\).*/\1/p'; } | grep -E '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' | sort -u)
  IP=$(printf '%s\n' "$CAND" | grep -E '\.1$' | head -1)
  [ -z "$IP" ] && IP=$(printf '%s\n' "$CAND" | head -1)
  if [ -z "$IP" ]; then IP="192.168.43.1"; echo "Aucune adresse détectée (point d'accès éteint ?) : valeur habituelle $IP."; else echo "Détectée : $IP"; fi
else
  echo "Imposée : $IP"
fi
case "$IP" in *[!0-9.]*|"") echo "Adresse invalide : $IP"; exit 1;; esac
echo "Si ce n'est pas la « Passerelle » affichée sur la tablette 2, relancez :  ./installer-termux.sh <bonne adresse>"

say "5/6  Certificat"
./make-certs.sh "$IP" || exit 1
if [ -d "$HOME/storage/downloads" ]; then
  cp certs/ca.crt "$HOME/storage/downloads/ca.crt" && echo "ca.crt copié dans les Téléchargements."
fi

say "6/6  Démarrage en une touche et au démarrage de la tablette"
./auto-demarrage.sh || echo "Facultatif : relancez ./auto-demarrage.sh plus tard."

cat <<EOF

================================================================
 Terminé. Adresse du serveur : wss://$IP:8443/sync
 Il reste :
  1. Installer ca.crt sur LES DEUX tablettes
     (Paramètres > Sécurité > Chiffrement et identifiants >
      Installer un certificat > Certificat d'autorité (CA)).
     Le fichier est dans les Téléchargements : envoyez-le à la tablette 2.
  2. Démarrer le serveur :   ./start-termux.sh
  3. Lire l'adresse et le code (2e session Termux) :   ./infos-serveur.sh
  4. iPhone, SANS rien taper et sans certificat : dans MG Multimédia > Réglages > Synchronisation,
     touchez « Connecter l'iPhone », puis scannez le QR avec l'appareil photo de l'iPhone.
  Le raccourci « MG-Serveur » (widget Termux:Widget, 1 touche) et le démarrage au boot (Termux:Boot) viennent d'être installés
  (applications Termux:Widget / Termux:Boot à installer depuis F-Droid) : ./auto-demarrage.sh --retirer pour les enlever.
 Pas à pas complet : docs/TUTORIEL-SYNCHRONISATION.md
================================================================
EOF
