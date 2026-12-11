# Serveur MG (tablette 1) et télécommande iPhone

Dans Termux, sur la tablette 1 (première installation comme mise à jour) :

    sh -c "$(curl -fsSL https://raw.githubusercontent.com/Lahbib-colab/MG_M/main/serveur/installer.sh)"

Puis, dans MG Multimédia > Réglages > Synchronisation : « Connecter l'iPhone » et scanner le QR avec l'iPhone.
Le serveur n'est jamais exposé sur Internet : il n'écoute que le Wi-Fi local de la tablette. Ce dossier ne contient que du code (ni certificat, ni jeton, ni données).
