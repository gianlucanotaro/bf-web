#!/usr/bin/env bash
# Build the game-server image for x86_64 (the VPS) on this Mac and push it to GitHub's
# container registry (private). The server's install.sh then downloads it instead of building.
#   deploy/web/make_release.sh      # first: stages release/bf-web/server-build
#   deploy/web/publish_image.sh     # build (emulated amd64, ~1 h first time) + push
# Needs: gh auth refresh -s write:packages,read:packages
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CTX="$ROOT/release/bf-web/server-build"
OWNER="${OWNER:-$(gh api user --jq .login)}"
IMAGE="ghcr.io/$OWNER/bf-server"
TAG="$(git -C "$ROOT" rev-parse --short HEAD)"
PLATFORM="${PLATFORM:-linux/amd64}"

[[ -f "$CTX/prod/Dockerfile" ]] || { echo "run deploy/web/make_release.sh first" >&2; exit 1; }
# Separate build cache per platform (a shared /build cache mixes arm64 and amd64 CMake state).
sed "s#--mount=type=cache,target=/build#--mount=type=cache,id=bf-build-${PLATFORM//\//-},target=/build#" \
  "$CTX/prod/Dockerfile" > "$CTX/prod/Dockerfile.publish"

gh auth token | docker login ghcr.io -u "$OWNER" --password-stdin >/dev/null
docker buildx build --platform "$PLATFORM" --build-arg "JOBS=${JOBS:-3}" \
  -f "$CTX/prod/Dockerfile.publish" -t "$IMAGE:$TAG" -t "$IMAGE:latest" --push "$CTX"
echo "Pushed $IMAGE:$TAG and :latest (private). On the server: sudo /opt/bf/release/install.sh"
