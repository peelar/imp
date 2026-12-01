#!/bin/sh
# Builds one part of a release into <out>, as .github/workflows/release.yml does for a new version:
#
#   scripts/package.sh host <tag> <out>   imp-host-<tag>.tar.gz (the host, its production dependencies and the built
#                                         web client) and install-host.sh; on Linux or macOS
#   scripts/package.sh mac <tag> <out>    Imp-macos.zip, the ad-hoc signed Mac app (Electron, with the Swift helper);
#                                         on macOS with Xcode
#
# Both need Node and the workspace's dependencies (pnpm install).
set -eu

fail() { echo "package: $*" >&2; exit 1; }
[ $# -eq 3 ] || fail "usage: scripts/package.sh host|mac <tag> <out>"
what=$1 tag=$2
# A release's tag, or main-<commit> for the build of main's newest commit (.github/workflows/unreleased.yml).
case "$tag" in v[0-9]*.[0-9]*.[0-9]*) version=${tag#v} ;; main-*) version="0.0.0-$tag" ;; *) fail "the tag is vX.Y.Z or main-<commit>, not $tag" ;; esac
mkdir -p "$3"
out=$(cd "$3" && pwd)
root=$(cd "$(dirname "$0")/.." && pwd)
# The shell, which the host serves and the Mac app carries: client/dist.
(cd "$root/client" && node scripts/build.ts)

case "$what" in
host)
	stage=$(mktemp -d)
	trap 'rm -rf "$stage"' EXIT
	# The repository's files the host reads, as git lists them (tracked, and new ones not ignored): the host, the SDK
	# the imp builds apps against, the apps Imp ships, and the Mac installer it serves. Then the built shell.
	(cd "$root" && git ls-files --cached --others --exclude-standard -- LICENSE host sdk client/apps client/recipes scripts/install-mac.sh |
		tar -cf - -T -) | tar -xf - -C "$stage"
	cp -R "$root/client/dist" "$stage/client/dist"
	# The host's production dependencies, as the workspace lockfile pins them (pnpm deploy). They go in
	# host/node_modules, where every release has had them; the rest of the deployed copy is not shipped. Its links
	# point inside node_modules, so they hold after the move.
	(cd "$root" && pnpm --filter @imp/host deploy --prod "$stage/.deployed" >/dev/null)
	mv "$stage/.deployed/node_modules" "$stage/host/node_modules"
	rm -rf "$stage/.deployed"
	echo "$tag" > "$stage/VERSION"
	tar -czf "$out/imp-host-$tag.tar.gz" -C "$stage" .
	cp "$root/scripts/install-host.sh" "$out/install-host.sh"
	echo "$out/imp-host-$tag.tar.gz"
	;;
mac)
	[ "$(uname -s)" = Darwin ] || fail "the Mac app builds on macOS"
	work=$(mktemp -d)
	trap 'rm -rf "$work"' EXIT
	app=$(cd "$root/client" && node desktop/build.ts --package "$version" "$work" | tail -1)
	[ -d "$app" ] || fail "the Mac build made no app"
	codesign --verify --deep --strict "$app"
	rm -f "$out/Imp-macos.zip"
	# ditto, not zip, which breaks the bundle's symlinks and its signature.
	ditto -c -k --sequesterRsrc --keepParent "$app" "$out/Imp-macos.zip"
	echo "$out/Imp-macos.zip"
	;;
*) fail "usage: scripts/package.sh host|mac <tag> <out>" ;;
esac
