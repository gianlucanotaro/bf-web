#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(cd "$(dirname "$0")/.." && pwd)
host=${API_HOST:-${1:-}}
openssl_bin=${OPENSSL:-openssl}
signing="$root/signing"
tls="$root/deploy/tls"

if [[ ${#host} -gt 19 || ! $host =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]]; then
    echo "Set API_HOST to a lowercase DNS hostname of at most 19 characters." >&2
    exit 1
fi

# Refuse to replace a deployed pair accidentally, even if it is near expiry.
for output in "$tls/leaf.pem" "$tls/leaf.key"; do
    if [[ -e $output || -L $output ]]; then
        echo "Move $output aside before minting a replacement." >&2
        exit 1
    fi
done

mkdir -p "$signing" "$tls"
scratch=$(mktemp -d "$signing/.bf-ca.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
ca="$signing/bf-root-ca.pem"
key="$signing/bf-root-ca.key"

if [[ ! -e $ca && ! -L $ca && ! -e $key && ! -L $key ]]; then
    cat > "$scratch/root.cnf" <<'CONF'
[req]
prompt = no
distinguished_name = dn
x509_extensions = root_ca
[dn]
CN = BF Root CA
[root_ca]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
CONF
    "$openssl_bin" ecparam -name prime256v1 -genkey -noout -out "$scratch/root.key"
    "$openssl_bin" req -new -x509 -sha256 -days 7300 -config "$scratch/root.cnf" \
        -key "$scratch/root.key" -out "$scratch/root.pem"
    ln "$scratch/root.key" "$key"
    ln "$scratch/root.pem" "$ca" || { rm -f "$key"; exit 1; }
elif [[ ! -f $ca || ! -f $key || -L $ca || -L $key ]]; then
    echo "Expected both regular CA files in $signing. Recover the existing pair." >&2
    exit 1
fi
chmod 600 "$key"

mint="$root/work/server-src/bf-private-server/tools/mint_leaf_cert.sh"
version=$("$openssl_bin" version)
if [[ -f $mint && $version =~ ^OpenSSL\ ([0-9]+)\.([0-9]+) ]] &&
    (( BASH_REMATCH[1] > 3 || (BASH_REMATCH[1] == 3 && BASH_REMATCH[2] >= 4) )); then
    # The repo tool writes beside the CA. Give it a private staging directory.
    ln -s "$ca" "$scratch/bf-root-ca.pem"
    ln -s "$key" "$scratch/bf-root-ca.key"
    SIGNING_DIR="$scratch" OPENSSL="$openssl_bin" bash "$mint" "$host"
else
    cat > "$scratch/leaf.cnf" <<CONF
[leaf]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:$host
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid:always
CONF
    "$openssl_bin" ecparam -name prime256v1 -genkey -noout -out "$scratch/$host.key"
    "$openssl_bin" req -new -sha256 -subj "/CN=$host" \
        -key "$scratch/$host.key" -out "$scratch/leaf.csr"
    "$openssl_bin" x509 -req -sha256 -days 825 -in "$scratch/leaf.csr" \
        -CA "$ca" -CAkey "$key" -set_serial "0x$("$openssl_bin" rand -hex 16)" \
        -extfile "$scratch/leaf.cnf" -extensions leaf -out "$scratch/$host.pem"
    "$openssl_bin" verify -CAfile "$ca" -purpose sslserver -verify_hostname "$host" "$scratch/$host.pem"
fi

ln "$scratch/$host.key" "$tls/leaf.key"
ln "$scratch/$host.pem" "$tls/leaf.pem" || { rm -f "$tls/leaf.key"; exit 1; }
printf '%s\n' "Pin $ca in the client. Keep $key offline." \
    "Add deploy/tls/*.key to .gitignore before generating or managing leaf keys."
