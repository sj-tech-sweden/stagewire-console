#!/bin/bash
# Puts apps on the Releases page, for the Engine workflow: publish.sh <files>
# They go to the release `try`, and to a real release when this commit is one (release-please.yml).
# BUILT is the commit they were built from.
set -euo pipefail

commit_of() { gh api "repos/$GH_REPO/commits/$1" --jq .sha 2>/dev/null || true; }

# A build that took longer than a newer one stays away from `try`
now=$(commit_of try)
newer=
if [ -n "$now" ] && [ "$now" != "$BUILT" ]; then
  newer=$(gh api "repos/$GH_REPO/compare/$BUILT...$now" --jq 'select(.status == "ahead") | .status' || true)
fi
if [ "$newer" = ahead ]; then
  echo "try has a newer build"
elif [ "$now" = "$BUILT" ]; then
  gh release upload try "$@" --clobber
else
  gh release delete try --cleanup-tag --yes || true
  gh release create try --prerelease --target "$BUILT" --title "StageWire Console to try" --notes "Built from $BUILT. Not tried on real lights yet: try it on one fixture first. The Mac files come a while after the Windows file.

$(cat .github/release-notes/install.md)" "$@"
fi

# A real release says that it is only a preview until the first files are there, so no app tells people about it too early
if [ "$GITHUB_REF" = refs/heads/main ]; then
  for tag in $(gh api "repos/$GH_REPO/releases?per_page=10" --jq '.[].tag_name | select(. != "try")'); do
    if [ "$(commit_of "$tag")" = "$BUILT" ]; then
      gh release upload "$tag" "$@" --clobber
      if [ "$(gh release view "$tag" --json isPrerelease --jq .isPrerelease)" = true ]; then
        gh release edit "$tag" --prerelease=false --latest
      fi
    fi
  done
fi
