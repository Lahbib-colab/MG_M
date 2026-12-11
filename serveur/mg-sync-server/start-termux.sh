#!/bin/sh
# Démarrage du serveur sous Termux (garde l'appareil éveillé).
# Sans danger si le serveur tourne déjà : il le dit et s'arrête.
cd "$(dirname "$0")" || exit 1
if [ -f certs/server.crt ] && [ -f certs/server.key ]; then P=8443; S=https; else P=8080; S=http; fi
if node -e 'const m=require(process.argv[1]);const o={hostname:"127.0.0.1",port:+process.argv[2],path:"/healthz",rejectUnauthorized:false,timeout:1500};m.get(o,r=>{let b="";r.on("data",d=>b+=d);r.on("end",()=>process.exit(/mgsync/.test(b)?0:1))}).on("error",()=>process.exit(1)).on("timeout",function(){this.destroy()})' "$S" "$P" 2>/dev/null; then
  echo "Le serveur MG tourne déjà (port $P). Rien à faire."; exit 0
fi
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
EXTRA=""
[ -d ../mg-remote ] && EXTRA="--remote ../mg-remote"
exec node sync-server.js --app ../mg-multimedia $EXTRA "$@"
