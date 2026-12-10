#!/usr/bin/env bash
# Merge the newest stable upstream Orca release into `personal`, verify it, build a signed
# Mac app, and publish it to the fork's releases so Orca's in-app updater offers it.
# Re-runnable: finished stages are skipped. Exit codes the automation agent acts on:
#   10 merge conflicts to resolve   11 verification failed   12 build failed   13 publish failed
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")/.."
source personal-build/build-environment.sh

log_dir="$HOME/Library/Logs/orca-personal-sync"
mkdir -p "$log_dir"
log="$log_dir/$(date +%Y-%m-%d_%H%M%S).log"
exec > >(tee -a "$log") 2>&1

lock=.git/personal-sync.lock
if ! mkdir "$lock" 2>/dev/null; then
  echo "Another sync is running (remove $lock if it is stale)."
  exit 1
fi
trap 'rmdir "$lock" 2>/dev/null || true' EXIT

stage() { printf '\n==> %s\n' "$*"; }
stop() {
  echo "STOPPED ($2): $1"
  echo "Log: $log"
  personal_build_notify "Orca personal build stopped" "$1"
  exit "$2"
}
unmerged() { git diff --name-only --diff-filter=U; }

stage "Preflight"
[ "$(git branch --show-current)" = personal ] || stop "Not on the personal branch." 1
personal_build_use_pinned_pnpm
# gh's active account can be switched by other tools mid-run (Companion's release.sh restores the
# work account, 10 Dec: the release then failed with 'workflow scope may be required'). Use the
# fork owner's own token for every gh call here.
if [ -z "${GH_TOKEN:-}" ]; then
  GH_TOKEN=$(gh auth token --user "${PERSONAL_BUILD_FORK%%/*}") ||
    stop "gh has no login for ${PERSONAL_BUILD_FORK%%/*}." 13
  export GH_TOKEN
fi
# Tags only: upstream has branches differing only in case, which this filesystem can't store.
git fetch -q --no-tags upstream '+refs/tags/v*:refs/tags/v*'
upstream_tag=$(personal_build_latest_upstream_tag)
echo "Newest stable upstream release: $upstream_tag"

stage "Merge"
if [ -f .git/MERGE_HEAD ]; then
  [ -z "$(unmerged)" ] || stop "Unresolved conflicts: $(unmerged | tr '\n' ' ')" 10
  if command grep -qE '^\+(<<<<<<<|>>>>>>>) ' <<<"$(git diff --cached)"; then
    stop "Conflict markers are still staged." 10
  fi
  git commit -q --no-edit
  echo "Committed the resolved merge."
elif ! git diff --quiet || ! git diff --cached --quiet; then
  stop "Working tree has uncommitted changes." 1
elif git merge-base --is-ancestor "$upstream_tag" HEAD; then
  echo "Already contains $upstream_tag."
else
  if ! git merge -q --no-ff -m "Merge upstream $upstream_tag into personal" "$upstream_tag"; then
    # rerere may have replayed every earlier resolution; only genuinely new conflicts stop here.
    [ -z "$(unmerged)" ] || stop "Merging $upstream_tag conflicts in: $(unmerged | tr '\n' ' ')" 10
    git commit -q --no-edit
    echo "Merged $upstream_tag using recorded resolutions."
  else
    echo "Merged $upstream_tag cleanly."
  fi
fi

published=$(personal_build_latest_published_tag) || stop "Could not read the fork's releases." 13
if [ -n "$published" ] && [[ "$(git rev-parse HEAD)" == "${published##*.}"* ]]; then
  echo "HEAD is already published as $published. Nothing to do."
  exit 0
fi

stage "Install dependencies"
# Both architectures: build:mac packages x64 and arm64.
pnpm install:release || stop "pnpm install:release failed." 11

stage "Verify"
# A merge (v1.4.248) once put upstream's updater back on hardcoded stablyai/orca URLs; the app
# then downloads upstream's Developer ID build, which Squirrel refuses to install.
if git grep -nE 'stablyai(\\)?/orca' -- src/main/updater ':!*.test.ts' ':!*.spec.ts' ':!src/main/updater/testing'; then
  stop "Updater code points at stablyai/orca instead of src/main/updater-release-repository.ts." 11
fi
pnpm typecheck || stop "Type check failed." 11
npx vitest run --config config/vitest.config.ts \
  src/renderer/src/components/native-chat src/shared/native-chat ||
  stop "Native chat tests failed." 11
# The server only serves eager + lazy RPC groups; a personal method missing from them answers
# method_not_found on the phone (1.4.287-1.4.304: every Companion proof image).
npx vitest run --config config/vitest.config.ts \
  src/main/runtime/rpc/methods/lazy-rpc-method-registry.test.ts \
  src/main/runtime/rpc/methods/lazy-personal-rpc-method-groups.test.ts ||
  stop "RPC method registry tests failed: a method is not reachable through the lazy groups." 11
# Upstream's updater tests pin its own release URLs; run them against that owner so they
# still catch behaviour changes, then restore the fork owner.
feed_constant=src/main/updater-release-repository.ts
sed -i '' "s/UPDATER_RELEASE_OWNER = '[^']*'/UPDATER_RELEASE_OWNER = 'stablyai'/" "$feed_constant"
updater_tests_status=0
npx vitest run --config config/vitest.config.ts src/main/updater src/main/updater. src/main/updater- ||
  updater_tests_status=$?
git checkout -q -- "$feed_constant"
[ "$updater_tests_status" -eq 0 ] || stop "Updater tests failed." 11

stage "Build"
personal_build_has_signing_identity ||
  stop "Signing identity $PERSONAL_BUILD_SIGNING_IDENTITY is missing or untrusted in the login Keychain." 12
rm -rf dist
CSC_NAME="$PERSONAL_BUILD_SIGNING_IDENTITY" pnpm build:mac || stop "pnpm build:mac failed." 12
manifest=dist/latest-mac.yml
[ -f "$manifest" ] || stop "Build produced no $manifest." 12
app=$(ls -d dist/mac-arm64/*.app | head -1)
[ "$(personal_build_signer_sha1 "$app")" = "$PERSONAL_BUILD_SIGNING_IDENTITY" ] ||
  stop "$app is not signed by $PERSONAL_BUILD_SIGNING_IDENTITY." 12
codesign --verify --deep --strict "$app" || stop "$app fails signature verification." 12
personal_build_check_update_zips "$manifest" ||
  stop "An update zip would fail Squirrel's signature check on the installed Orca." 12

stage "Publish"
version=$(awk '/^version:/ { print $2; exit }' "$manifest")
# The updater's readiness probe requires every asset the manifest names to be downloadable.
assets=("$manifest")
while read -r name; do
  assets+=("dist/$name" "dist/$name.blockmap")
done < <(awk '/^ *- url:/ { print $3 }' "$manifest")
for asset in "${assets[@]}"; do
  [ -f "$asset" ] || stop "Missing release asset $asset." 13
done
git push -q origin personal || stop "Pushing personal to the fork failed." 13
notes="Upstream $upstream_tag plus the personal commits:
$(git log --no-merges --format='- %s' "$upstream_tag"..HEAD)"
gh release create "v$version" "${assets[@]}" --repo "$PERSONAL_BUILD_FORK" \
  --target "$(git rev-parse HEAD)" --title "Orca $version (personal)" --notes "$notes" --latest ||
  stop "Creating release v$version failed." 13

echo "Published v$version. Orca will offer it on its next update check."
if personal_build_installed_reads_upstream_feed; then
  echo "WARNING: the installed Orca updates from upstream's feed and will fail the signature check."
  echo "Install once by hand: Option-click Orca menu > Check for Updates… and choose $PWD/$manifest."
  personal_build_notify "Orca personal build: install by hand" "Installed Orca reads upstream's feed. Option-click Check for Updates… and pick dist/latest-mac.yml."
else
  personal_build_notify "Orca personal build ready" "v$version (upstream $upstream_tag). Update from Orca to install."
fi
