#!/usr/bin/env bash
# Adds Linux packages to the apt repository in <dir> and signs it (D-134). Used by apt.yml.
#
#   .github/scripts/apt-repo.sh <dir> <mantado.deb>...
#
# Layout: <dir>/pool/main/m/mantado/*.deb, <dir>/dists/stable/{Release,InRelease,Release.gpg},
# <dir>/mantado.gpg (public key for "Signed-By"). The newest KEEP versions stay (default 5), so
# an older one can still be installed with apt install mantado=<version>.
# Needs apt-ftparchive (apt-utils), dpkg-deb and gpg with the signing key as the only secret key.
set -euo pipefail

DIR=${1:?usage: apt-repo.sh <dir> <deb>...}
shift
KEEP=${KEEP:-5}
POOL="$DIR/pool/main/m/mantado"
mkdir -p "$POOL" "$DIR/dists/stable/main/binary-amd64"

[ "$(gpg --batch --list-secret-keys --with-colons | grep -c '^sec')" = 1 ] || {
  echo "gpg must have exactly one secret key, the signing key" >&2
  exit 1
}

for deb in "$@"; do
  pkg=$(dpkg-deb -f "$deb" Package)
  ver=$(dpkg-deb -f "$deb" Version)
  arch=$(dpkg-deb -f "$deb" Architecture)
  [ "$pkg" = mantado ] && [ "$arch" = amd64 ] || { echo "$deb is not mantado for amd64" >&2; exit 1; }
  cp "$deb" "$POOL/${pkg}_${ver}_${arch}.deb"
done

# Only the newest versions stay.
find "$POOL" -name 'mantado_*_amd64.deb' -printf '%f\n' | sort -V | head -n "-$KEEP" | while read -r old; do
  rm -- "$POOL/$old"
done

cd "$DIR"
apt-ftparchive packages pool > dists/stable/main/binary-amd64/Packages
gzip -9nkf dists/stable/main/binary-amd64/Packages
rm -f dists/stable/Release dists/stable/Release.gpg dists/stable/InRelease
apt-ftparchive \
  -o APT::FTPArchive::Release::Origin=Mantado \
  -o APT::FTPArchive::Release::Label=Mantado \
  -o APT::FTPArchive::Release::Suite=stable \
  -o APT::FTPArchive::Release::Codename=stable \
  -o APT::FTPArchive::Release::Architectures=amd64 \
  -o APT::FTPArchive::Release::Components=main \
  -o "APT::FTPArchive::Release::Description=Mantado for Linux" \
  release dists/stable > Release.tmp
mv Release.tmp dists/stable/Release
gpg --batch --yes --armor --detach-sign -o dists/stable/Release.gpg dists/stable/Release
gpg --batch --yes --clearsign -o dists/stable/InRelease dists/stable/Release
gpg --batch --yes --export -o mantado.gpg
gpg --batch --yes --armor --export -o mantado.asc
echo "apt repository in $DIR:"
find pool -name '*.deb' | sort -V
