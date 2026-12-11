#!/bin/sh
# Génère une autorité locale (ca.crt) et un certificat serveur valable pour les adresses indiquées.
# Usage : ./make-certs.sh 192.168.43.1 [autre.ip ...]
set -e
[ $# -ge 1 ] || { echo "Usage : $0 <adresse IP du serveur> [autres IP]"; exit 1; }
cd "$(dirname "$0")"; mkdir -p certs; cd certs
SAN="DNS:localhost,IP:127.0.0.1"; for ip in "$@"; do SAN="$SAN,IP:$ip"; done
openssl genrsa -out ca.key 2048 2>/dev/null
openssl req -x509 -new -nodes -key ca.key -sha256 -days 3650 -subj "/CN=MG Sync CA locale" -out ca.crt
openssl genrsa -out server.key 2048 2>/dev/null
openssl req -new -key server.key -subj "/CN=mg-sync" -out server.csr
printf "subjectAltName=%s\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n" "$SAN" > ext.cnf
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out server.crt -days 825 -sha256 -extfile ext.cnf 2>/dev/null
rm -f server.csr ext.cnf ca.srl; chmod 600 ca.key server.key
echo "Certificats créés dans $(pwd)"
echo "Installez certs/ca.crt sur CHAQUE tablette (Paramètres > Sécurité > Installer un certificat > Certificat d'autorité)."
