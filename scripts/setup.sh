#!/bin/sh
# Sets up a checkout to run Imp and work on it: `sh scripts/setup.sh` at the root, then `pnpm start`.
#
#   scripts/setup.sh       the dependencies and the web app (client/dist), which the host serves
#   scripts/setup.sh mac   that, and the Mac app (client/desktop/out) with its Swift helper, on macOS
#
# Only Node 24+ and git must be there first; this installs pnpm when it is missing. The Mac app also needs Xcode's
# command line tools, for swiftc. Run it again after a pull.
set -eu

fail() {
	echo "setup: $*" >&2
	exit 1
}
step() { printf '\n==> %s\n' "$*"; }

case "${1:-web}" in
web) mac=false ;;
mac)
	[ "$(uname -s)" = Darwin ] || fail "the Mac app builds on macOS"
	command -v swiftc >/dev/null || fail "swiftc is missing: install Xcode's command line tools (xcode-select --install)"
	mac=true
	;;
*) fail "usage: scripts/setup.sh [web|mac]" ;;
esac
root=$(cd "$(dirname "$0")/.." && pwd)

step "Node and pnpm"
command -v node >/dev/null || fail "Node 24 or newer is missing: https://nodejs.org"
major=$(node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 24 ] || fail "Node $(node -v) is too old: Imp needs 24 or newer"
# Where pnpm's installer puts it, which also adds it to the shell's profile.
if [ -z "${PNPM_HOME:-}" ]; then
	[ "$(uname -s)" = Darwin ] && PNPM_HOME="$HOME/Library/pnpm" || PNPM_HOME="$HOME/.local/share/pnpm"
fi
export PNPM_HOME
PATH="$PNPM_HOME/bin:$PATH"
if ! command -v pnpm >/dev/null; then
	# The version the root's package.json pins; pnpm switches to a newer pin by itself.
	version=$(sed -n 's/.*"packageManager": "pnpm@\([^"]*\)".*/\1/p' "$root/package.json")
	curl -fsSL https://get.pnpm.io/install.sh | env PNPM_VERSION="$version" sh -
fi
echo "node $(node -v), pnpm $(pnpm -v)"

step "The workspaces' dependencies"
cd "$root"
pnpm install --frozen-lockfile

step "The web app"
(cd "$root/client" && node scripts/build.ts)

if [ "$mac" = true ]; then
	step "The Mac app and its Swift helper"
	(cd "$root/client" && node desktop/build.ts)
fi

cat <<EOF

Ready. Start the host with \`pnpm start\` and open http://localhost:8787. MACHINE=local pnpm start gives the imp a
directory on this computer instead of one you pick in Settings.
EOF
if [ "$mac" = true ]; then
	echo "Open the Mac app on it with: cd client && IMP_HOST=http://localhost:8787 pnpm exec electron desktop/out"
fi
