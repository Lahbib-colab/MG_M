#!/bin/sh
# MG Divertissement à bord : installation ET mise à jour du serveur en UNE commande (Termux, tablette 1).
# Première fois ou mise à jour, c'est la même commande :
#   sh -c "$(curl -fsSL https://raw.githubusercontent.com/Lahbib-colab/MG_M/main/serveur/installer.sh)"
# Elle télécharge l'application, le serveur et la télécommande depuis GitHub, les place dans ~/mg-multimedia,
# ~/mg-sync-server et ~/mg-remote, prépare le certificat (première fois), installe le démarrage automatique
# puis (re)démarre le serveur. Les certificats et les données (data/, certs/) ne sont jamais écrasés.
# Variables facultatives : MG_REPO (Lahbib-colab/MG_M)  MG_BRANCH (main)  MG_SRC (zip local ou URL)
#                          MG_HOME (dossier d'installation, défaut ~)  MG_NOSTART=1 (ne pas démarrer)
REPO="${MG_REPO:-Lahbib-colab/MG_M}"; BR="${MG_BRANCH:-main}"
SRC="${MG_SRC:-https://github.com/$REPO/archive/refs/heads/$BR.zip}"
H="${MG_HOME:-$HOME}"
say() { printf '\n== %s\n' "$1"; }
fail() { printf '\nÉCHEC : %s\n' "$1"; exit 1; }

say "1/4  Outils nécessaires"
MISSING=""
for c in curl unzip node openssl; do command -v "$c" >/dev/null 2>&1 || MISSING="$MISSING $c"; done
if [ -n "$MISSING" ]; then
  command -v pkg >/dev/null 2>&1 || fail "il manque :$MISSING (et 'pkg' est absent : prévu pour Termux)."
  pkg install -y curl unzip nodejs openssl-tool net-tools || fail "installation des paquets impossible (Internet ?)."
else echo "Déjà installés."; fi

say "2/4  Téléchargement"
TMP="$(mktemp -d 2>/dev/null || echo "${TMPDIR:-/tmp}/mg-$$")"; mkdir -p "$TMP"; trap 'rm -rf "$TMP"' EXIT
case "$SRC" in
  http*) curl -fsSL -o "$TMP/mg.zip" "$SRC" || fail "téléchargement impossible : $SRC (Internet ? point d'accès éteint ?)";;
  *) cp "$SRC" "$TMP/mg.zip" || fail "fichier introuvable : $SRC";;
esac
unzip -q "$TMP/mg.zip" -d "$TMP/x" || fail "archive illisible."
T="$(ls -d "$TMP"/x/*/ 2>/dev/null | head -1)"; T="${T%/}"
[ -f "$T/serveur/mg-sync-server/sync-server.js" ] && [ -f "$T/serveur/mg-remote/index.html" ] && [ -f "$T/index.html" ] || fail "archive incomplète (dossier serveur/ absent du dépôt)."
echo "OK"

say "3/4  Installation dans $H"
FIRST=1; [ -f "$H/mg-sync-server/certs/server.crt" ] && FIRST=0
mkdir -p "$H/mg-multimedia" "$H/mg-sync-server" "$H/mg-remote" || fail "dossiers non créés."
for f in index.html sw.js sync.js player.js manifest.webmanifest; do [ -f "$T/$f" ] && cp "$T/$f" "$H/mg-multimedia/$f"; done
[ -d "$T/icons" ] && cp -R "$T/icons" "$H/mg-multimedia/"
cp -R "$T/serveur/mg-sync-server/." "$H/mg-sync-server/" || fail "copie du serveur impossible."
cp -R "$T/serveur/mg-remote/." "$H/mg-remote/" || fail "copie de la télécommande impossible."
chmod +x "$H"/mg-sync-server/*.sh
if [ "$FIRST" = 1 ]; then
  echo "Première installation : certificat, démarrage automatique…"
  ( cd "$H/mg-sync-server" && ./installer-termux.sh "$@" ) || fail "installer-termux.sh a échoué."
else
  echo "Mise à jour : certificats et données conservés."
  ( cd "$H/mg-sync-server" && HOME="$H" ./auto-demarrage.sh >/dev/null 2>&1 )
fi

say "4/4  Démarrage du serveur"
if [ "${MG_NOSTART:-0}" = 1 ]; then echo "(non démarré : MG_NOSTART=1)"; else
  pkill -f "sync-server.js" 2>/dev/null; sleep 1
  mkdir -p "$H/mg-sync-server/data"
  ( cd "$H/mg-sync-server" && nohup ./start-termux.sh >"data/serveur.log" 2>&1 & )
  sleep 3
  ( cd "$H/mg-sync-server" && ./infos-serveur.sh 2>/dev/null | head -20 )
fi
cat <<'EOT'

================================================================
 Terminé. Il ne reste que :
  1. (première fois seulement) installer ca.crt sur les tablettes
     (Téléchargements > Paramètres > Sécurité > Installer un certificat > CA).
  2. Dans MG Multimédia > Réglages > Synchronisation : « Connecter l'iPhone »,
     puis scanner le QR avec l'appareil photo de l'iPhone. Rien à taper.
  Plus tard : le serveur démarre seul au démarrage de la tablette (Termux:Boot)
  et cette même commande met tout à jour.
================================================================
EOT
