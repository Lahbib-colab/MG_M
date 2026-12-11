#!/usr/bin/env python3
"""Copie serveur + télécommande dans <depot>/serveur/ (dépôt GitHub de l'application), sans tests, données ni certificats.
Usage : python3 outils/preparer-depot.py /chemin/du/depot"""
import os, shutil, sys
SD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
dest = os.path.join(sys.argv[1], "serveur")
if os.path.isdir(dest): shutil.rmtree(dest)
ign = lambda d, names: [n for n in names if n in ("test", "data", "certs", "node_modules", "__pycache__") or n.endswith((".zip", ".pyc"))]
shutil.copytree(SD, os.path.join(dest, "mg-sync-server"), ignore=lambda d, n: ign(d, n) + (["docs"] if d == SD else []))
os.makedirs(os.path.join(dest, "mg-sync-server", "docs"))
for f in ("TUTORIEL-SYNCHRONISATION.md", "TELECOMMANDE.md", "INSTALLATION.md"):
    if os.path.exists(os.path.join(SD, "docs", f)): shutil.copy(os.path.join(SD, "docs", f), os.path.join(dest, "mg-sync-server", "docs", f))
shutil.copytree(os.path.join(SD, "..", "mg-remote"), os.path.join(dest, "mg-remote"), ignore=ign)
shutil.copy(os.path.join(SD, "installer-en-ligne.sh"), os.path.join(dest, "installer.sh"))
open(os.path.join(dest, "README.md"), "w", encoding="utf-8").write("""# Serveur MG (tablette 1) et télécommande iPhone

Dans Termux, sur la tablette 1 (première installation comme mise à jour) :

    sh -c "$(curl -fsSL https://raw.githubusercontent.com/Lahbib-colab/MG_M/main/serveur/installer.sh)"

Puis, dans MG Multimédia > Réglages > Synchronisation : « Connecter l'iPhone » et scanner le QR avec l'iPhone.
Le serveur n'est jamais exposé sur Internet : il n'écoute que le Wi-Fi local de la tablette. Ce dossier ne contient que du code (ni certificat, ni jeton, ni données).
""")
print("OK ->", dest)
