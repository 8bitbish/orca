# Sourced by the personal-build scripts. Puts the pnpm version package.json pins on PATH:
# pnpm's self-switch on this Mac leaves newer versions without their native binary, and
# npx installs them fully.

PERSONAL_BUILD_FORK=8bitbish/orca
# SHA-1 of Jake's free Personal Team cert, "Apple Development: jakesb1996@gmail.com (RW2P4952GD)",
# Team B6A3H43795. The Team ID keeps keychain access ("orca Safe Storage") across builds without a
# prompt. By hash: another "Apple Development:" identity is in the keychain. Every build must carry
# the same identity or the updater refuses it, so replacing it means one manual reinstall.
PERSONAL_BUILD_SIGNING_IDENTITY='A8871A7396236A77AD3788E5E2FAC717D0FD9C84'

# Xcode 27's strip corrupts Rust 1.94 proc-macro dylibs ("mis-aligned LINKEDIT string pool"), so
# the Rust helpers failed to build. Strip only the shipped binaries, not build-time proc-macros.
export CARGO_PROFILE_RELEASE_BUILD_OVERRIDE_STRIP=false

personal_build_has_signing_identity() {
  local identities
  # Capture first: under pipefail, grep -q exiting early fails the pipeline.
  identities=$(security find-identity -v -p codesigning)
  command grep -qF " $PERSONAL_BUILD_SIGNING_IDENTITY " <<<"$identities"
}

# SHA-1 of the leaf certificate that signed $1, uppercase.
personal_build_signer_sha1() {
  local dir sha=''
  dir=$(mktemp -d) || return 1
  codesign -d --extract-certificates="$dir/cert" "$1" 2>/dev/null &&
    sha=$(shasum -a 1 "$dir/cert0" | awk '{ print toupper($1) }')
  rm -rf "${dir:?}"
  echo "$sha"
}

# The requirement Squirrel checks a downloaded update against: the installed app's designated
# requirement, or the one this identity produces when no personal build is installed.
personal_build_update_requirement() {
  local installed=/Applications/Orca.app dr=''
  [ -d "$installed" ] && [ "$(personal_build_signer_sha1 "$installed")" = "$PERSONAL_BUILD_SIGNING_IDENTITY" ] &&
    dr=$(codesign -d -r- "$installed" 2>&1 | sed -n 's/^designated => //p')
  echo "${dr:-identifier \"com.stablyai.orca\" and anchor apple generic and certificate leaf[subject.CN] = \"Apple Development: jakesb1996@gmail.com (RW2P4952GD)\" and certificate 1[field.1.2.840.113635.100.6.2.1] /* exists */}"
}

# Unpack each zip the manifest $1 names and check it the way Squirrel will before installing it.
personal_build_check_update_zips() {
  local manifest=$1 requirement dir name ok=0
  requirement=$(personal_build_update_requirement)
  while read -r name; do
    [[ "$name" == *.zip ]] || continue
    dir=$(mktemp -d) || return 1
    if ! ditto -x -k "$(dirname "$manifest")/$name" "$dir" ||
      ! codesign --verify --deep --strict -R="$requirement" "$dir"/*.app; then
      echo "Update zip $name does not satisfy: $requirement"
      ok=1
    fi
    rm -rf "${dir:?}"
  done < <(awk '/^ *- url:/ { print $3 }' "$manifest")
  return "$ok"
}

# True when the updater of the Orca at $1 (default: the installed one) still reads upstream's feed
# (installs before v1.4.251-local): "Restart to update" there downloads upstream's Lovecast-signed
# build, which Squirrel refuses. Checks app-update.yml and the URL compiled into the app, which
# overrides it: v1.4.248-250 named the fork in the file and upstream in the code.
personal_build_installed_reads_upstream_feed() {
  local resources="${1:-/Applications/Orca.app}/Contents/Resources" owner
  if [ -f "$resources/app-update.yml" ]; then
    owner=$(awk '$1 == "owner:" { print $2; exit }' "$resources/app-update.yml")
    [ "$owner" = "${PERSONAL_BUILD_FORK%%/*}" ] || return 0
  fi
  # This script is packaged in app.asar too; the escaped dot keeps it from matching itself.
  [ -f "$resources/app.asar" ] &&
    LC_ALL=C command grep -qa 'github\.com/stablyai/orca/releases' "$resources/app.asar"
}

personal_build_use_pinned_pnpm() {
  local version bin
  version=$(node -p 'require("./package.json").packageManager.split("@")[1].split("+")[0]')
  bin=$(npx -y -p "pnpm@$version" -c 'command -v pnpm')
  export PATH="$(dirname "$bin"):$PATH"
}

# Newest stable (non-rc) upstream release tag.
personal_build_latest_upstream_tag() {
  git tag -l 'v*' | command grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1
}

# Tag of the newest build published to the fork, or empty.
personal_build_latest_published_tag() {
  gh release list --repo "$PERSONAL_BUILD_FORK" --limit 1 --json tagName --jq '.[0].tagName // ""'
}

personal_build_notify() {
  osascript -e "display notification \"$2\" with title \"$1\"" >/dev/null 2>&1 || true
}
