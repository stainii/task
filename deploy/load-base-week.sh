#!/bin/bash
# Loads the first base week, once (#105). Runs on the box, by hand.
#
#     deploy/load-base-week.sh <file>
#
# The file is the owner's data and never enters this repository. Its shape:
# task-back-end/base-week.example.json.
#
# The back-end stays up. The load only adds rows, in one transaction, and refuses when topics exist.

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

# deploy.sh's lock: a deploy could change the image or the schema halfway.
LOCK_FILE="/tmp/task-deploy.lock"

main() {
    [ $# -eq 1 ] || die "usage: $0 <file>"
    [ -f "$1" ] || die "no file at $1"
    require_env_file

    exec 9>"$LOCK_FILE"
    flock --nonblock 9 || die "a deploy is running"

    # The container runs as another user, so it gets a readable copy in a directory only we can enter.
    STAGING="$(mktemp -d)"
    trap 'rm -rf "$STAGING"' EXIT
    install -m 644 "$1" "$STAGING/base-week.json"

    "$DEPLOY_DIR/backup.sh" || die "the backup did not pass. Nothing was loaded."

    compose run --rm --no-deps \
        --volume "$STAGING/base-week.json:/base-week.json:ro" \
        --env SPRING_PROFILES_ACTIVE=base-week \
        --env TASK_BASEWEEK_FILE=/base-week.json \
        back-end
}

main "$@"
