#!/bin/sh
# Met à jour l'application, le serveur et la télécommande depuis GitHub, puis redémarre le serveur.
exec sh -c "$(curl -fsSL https://raw.githubusercontent.com/Lahbib-colab/MG_M/main/serveur/installer.sh)"
