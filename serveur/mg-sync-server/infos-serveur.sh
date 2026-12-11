#!/bin/sh
# Affiche l'adresse du serveur, le code d'appairage et l'état de la synchronisation.
#   ./infos-serveur.sh            une fois
#   ./infos-serveur.sh --suivre   se rafraîchit toutes les 2 s
#   ./infos-serveur.sh --copier   copie aussi le résultat dans Téléchargements
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js est absent. Dans Termux : pkg install nodejs openssl-tool"; exit 1; }
exec node infos-serveur.js "$@"
