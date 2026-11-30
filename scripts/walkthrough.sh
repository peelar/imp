#!/bin/sh
# The walkthrough: Imp driven end to end as a person meets it, every screen photographed, for whoever changed the app
# to look at before handing it over (AGENTS.md says when). Each test runs against the real host with test-host.ts's
# scripted model, its self-approving ChatGPT and GitHub sign-ins and the local computer, on fresh data. Playwright drives
# it (client/playwright.config.ts).
#
#   sh scripts/walkthrough.sh        the web app in Chromium (client/walkthrough/web.spec.ts), at a wide window, the Mac
#                                    app's smallest window and a phone: onboarding, connecting GitHub, managing apps,
#                                    the app directory, home, chat, threads, routines, tricks, the computer, Settings,
#                                    the keyboard, and the imp building an app the person previews and saves
#   sh scripts/walkthrough.sh mac    the Mac app in Electron (client/walkthrough/mac.spec.ts), on macOS after
#                                    `sh scripts/setup.sh mac`: each shot the whole window with its title bar, through
#                                    onboarding, ⌘'s hints, Your Mac, a meeting handed to the imp, and an app the imp
#                                    changes, saves and builds
#
# The screenshots land in client/walkthrough/shots/, emptied first; it ends by listing them.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/client/walkthrough/shots"
part=${1:-web}

fail() {
	echo "walkthrough: $*" >&2
	exit 1
}

rm -rf "$out"
mkdir -p "$out"
cd "$root/client"
node scripts/build.ts >/dev/null

case $part in
web)
	npx playwright install chromium >/dev/null
	npx playwright test --project web
	;;
mac)
	[ "$(uname -s)" = Darwin ] || fail "the Mac app's walkthrough runs on macOS (after sh scripts/setup.sh mac)"
	node desktop/build.ts
	npx playwright test --project mac
	;;
*) fail "unknown part $part: web, or mac" ;;
esac

echo
echo "walkthrough: $(find "$out" -name '*.png' | wc -l | tr -d ' ') screenshots in $out. Look at every one before you hand the change over:"
find "$out" -name '*.png' | sort
