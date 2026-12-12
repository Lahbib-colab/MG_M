#!/bin/sh
# Installe le démarrage simplifié du serveur MG sous Termux :
#   ./auto-demarrage.sh          raccourci « MG-Serveur » (widget Termux:Widget) + démarrage automatique au boot
#   ./auto-demarrage.sh --retirer   supprime les deux
# Il faut les applications Termux:Widget et/ou Termux:Boot (F-Droid, même source que Termux).
DIR="$(cd "$(dirname "$0")" && pwd)"
SC="$HOME/.shortcuts"; BOOT="$HOME/.termux/boot"
if [ "$1" = "--retirer" ]; then
  rm -f "$SC/MG-Serveur" "$BOOT/mg-serveur.sh"; echo "Raccourci et démarrage automatique retirés."; exit 0
fi
mkdir -p "$SC" "$BOOT" || exit 1
# Autorise l'application Android MG à démarrer le serveur en arrière-plan (sans ouvrir Termux).
mkdir -p "$HOME/.termux"; touch "$HOME/.termux/termux.properties"
grep -q '^ *allow-external-apps *= *true' "$HOME/.termux/termux.properties" || { sed -i '/^ *#\? *allow-external-apps/d' "$HOME/.termux/termux.properties" 2>/dev/null; echo "allow-external-apps = true" >> "$HOME/.termux/termux.properties"; }
command -v termux-reload-settings >/dev/null 2>&1 && termux-reload-settings
cat > "$SC/MG-Serveur" <<EOT
#!/bin/sh
exec "$DIR/start-termux.sh"
EOT
cat > "$BOOT/mg-serveur.sh" <<EOT
#!/bin/sh
# Lancé par Termux:Boot au démarrage de la tablette.
termux-wake-lock 2>/dev/null
sleep 20
"$DIR/start-termux.sh" >"$DIR/data/boot.log" 2>&1 &
EOT
mkdir -p "$DIR/data"
chmod +x "$SC/MG-Serveur" "$BOOT/mg-serveur.sh" "$DIR"/*.sh
cat <<EOT

Installé.
 • L'application Android MG peut maintenant démarrer le serveur seule (autorisation Termux demandée une fois dans l'application).
 • Widget : ajoutez le widget « Termux:Widget » à l'écran d'accueil, puis touchez « MG-Serveur » -> le serveur démarre (1 touche).
 • Démarrage automatique : installez « Termux:Boot » et OUVREZ-LE une fois ; le serveur démarrera seul 20 s après l'allumage.
   (Désactivez l'optimisation de batterie pour Termux dans les réglages Android.)
 • Retirer :  ./auto-demarrage.sh --retirer
EOT
