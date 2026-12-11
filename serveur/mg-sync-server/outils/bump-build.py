#!/usr/bin/env python3
"""Incrémente le numéro de build de l'application (sw.js ET index.html), à lancer avant de publier de nouveaux fichiers.
Usage : python3 bump-build.py [dossier mg-multimedia]   (par défaut ../../mg-multimedia)
Sans ce changement, les tablettes ne détectent pas la nouvelle version."""
import re, sys, pathlib
d = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent.parent / "mg-multimedia")
sw, ix = d / "sw.js", d / "index.html"
t = sw.read_text(encoding="utf-8"); m = re.search(r"mg-media-v(\d+)", t)
n = int(m.group(1)) + 1
sw.write_text(t.replace(m.group(0), "mg-media-v%d" % n), encoding="utf-8")
h = ix.read_text(encoding="utf-8"); h2 = re.sub(r"APP_BUILD=\d+", "APP_BUILD=%d" % n, h, count=1)
assert h != h2 or ("APP_BUILD=%d" % n) in h, "APP_BUILD introuvable dans index.html"
ix.write_text(h2, encoding="utf-8"); print("Build %d : sw.js et index.html mis à jour." % n)
