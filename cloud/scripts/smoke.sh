#!/bin/sh
# Checks a deployed Imp's cloud answers as it should to someone signed out (docs/cloud.md, under Production): the
# landing page with its sign-in at its root, Better Auth under /api/auth, and a 401 from every other /api route. CI runs it after each
# deploy; run it by hand to see whether production is up.
#
#   sh cloud/scripts/smoke.sh https://imp.example.com
set -eu

url=${1:?usage: cloud/scripts/smoke.sh <IMP_CLOUD_URL>}
url=${url%/}

fail() {
	echo "smoke: $*" >&2
	exit 1
}

status() { curl -s -o /dev/null -w '%{http_code}' --retry 5 --retry-all-errors --retry-delay 3 "$1"; }

page=$(curl -fsS --retry 5 --retry-all-errors --retry-delay 3 "$url/") || fail "$url/ did not answer"
echo "$page" | grep -qi "sign in" || fail "$url/ answered without the landing page"
[ "$(status "$url/api/auth/ok")" = 200 ] || fail "$url/api/auth/ok is not 200: sign-in is broken"
[ "$(status "$url/api/live/account")" = 401 ] || fail "$url/api/live/account is not 401 to someone signed out"
echo "smoke: $url is up"
